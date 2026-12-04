-- Clinic booking security baseline. Review and back up current policies before applying.
begin;
alter table public.clinic_settings enable row level security;
alter table public.doctors enable row level security;
alter table public.appointments enable row level security;
alter table public.lab_results enable row level security;
alter table public.clinic_settings force row level security;
alter table public.doctors force row level security;
alter table public.appointments force row level security;
alter table public.lab_results force row level security;

do $$ declare p record; begin
 for p in select schemaname,tablename,policyname from pg_policies where schemaname='public' and tablename in ('clinic_settings','doctors','appointments','lab_results') loop
  execute format('drop policy %I on %I.%I',p.policyname,p.schemaname,p.tablename);
 end loop;
end $$;
revoke all on public.clinic_settings,public.doctors,public.appointments,public.lab_results from anon,authenticated;
grant select on public.clinic_settings,public.doctors to anon,authenticated;
grant select,insert,update,delete on public.clinic_settings,public.doctors,public.appointments,public.lab_results to authenticated;
grant usage,select on all sequences in schema public to authenticated;
create policy doctors_public_read on public.doctors for select to anon,authenticated using (true);
create policy settings_public_read on public.clinic_settings for select to anon,authenticated using (true);
create or replace function public.is_clinic_admin() returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(auth.jwt()->'app_metadata'->>'role','')='clinic_admin';
$$;
create policy clinic_admin_settings on public.clinic_settings for all to authenticated using (public.is_clinic_admin()) with check (public.is_clinic_admin());
create policy clinic_admin_doctors on public.doctors for all to authenticated using (public.is_clinic_admin()) with check (public.is_clinic_admin());
create policy clinic_admin_appointments on public.appointments for all to authenticated using (public.is_clinic_admin()) with check (public.is_clinic_admin());
create policy clinic_admin_labs on public.lab_results for all to authenticated using (public.is_clinic_admin()) with check (public.is_clinic_admin());

-- Public response contains only aggregate/slot data, never patient columns.
create or replace function public.get_booked_slots(p_doctor_name text,p_visit_date text)
returns table(period text) language sql stable security definer set search_path='' as $$
 select a.period from public.appointments a where a.doctor_name=p_doctor_name and a.visit_date=p_visit_date and a.status <> 'ملغي' and a.period like '% - %';
$$;
revoke all on function public.get_booked_slots(text,text) from public;
grant execute on function public.get_booked_slots(text,text) to anon,authenticated;
create or replace function public.get_daily_booking_count(p_doctor_name text,p_visit_date text)
returns integer language sql stable security definer set search_path='' as $$
 select count(*)::integer from public.appointments a where a.doctor_name=p_doctor_name and a.visit_date=p_visit_date and a.status <> 'ملغي';
$$;
revoke all on function public.get_daily_booking_count(text,text) from public;
grant execute on function public.get_daily_booking_count(text,text) to anon,authenticated;

-- Private PIN hash used by Edge Function for lab result verification.
alter table public.lab_results add column if not exists lookup_pin_hash text;
-- For existing result rows, public lookup remains unavailable until staff set a new PIN hash.

-- Prevent concurrent duplicate timed-slot bookings. General queue periods are not unique.
create unique index if not exists appointments_one_timed_slot
on public.appointments(doctor_name,visit_date,period)
where status <> 'ملغي' and period like '% - %';

-- Called only by create-booking Edge Function with service_role; limits capacity under a transaction lock.
create or replace function public.book_public_appointment(
 p_doctor_id bigint,p_visit_date text,p_period text,p_patient_name text,p_patient_phone text,p_notes text default ''
) returns text language plpgsql security definer set search_path='' as $$
declare d public.doctors%rowtype; current_count integer; ticket text;
begin
 if coalesce(auth.role(),'') <> 'service_role' then raise exception 'not_authorized'; end if;
 if p_patient_name is null or length(trim(p_patient_name)) not between 2 and 120 then raise exception 'invalid_patient_name'; end if;
 if p_patient_phone is null or length(regexp_replace(p_patient_phone,'[^0-9]','','g')) not between 7 and 16 then raise exception 'invalid_phone'; end if;
 if p_period is null or length(p_period)>100 or p_notes is null or length(p_notes)>500 then raise exception 'invalid_input'; end if;
 if p_visit_date !~ '^\d{4}-\d{2}-\d{2}$' or p_visit_date::date < current_date or p_visit_date::date > current_date+90 then raise exception 'invalid_date'; end if;
 select * into d from public.doctors where id=p_doctor_id;
 if not found or not coalesce(d.available_today,true) then raise exception 'doctor_unavailable'; end if;
 if d.leave_start<>'' and d.leave_end<>'' and p_visit_date between d.leave_start and d.leave_end then raise exception 'doctor_on_leave'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_doctor_id::text||':'||p_visit_date,0));
 select count(*) into current_count from public.appointments where doctor_name=d.name and visit_date=p_visit_date and status<>'ملغي';
 if coalesce(d.daily_limit,0)>0 and current_count>=d.daily_limit then raise exception 'capacity_full'; end if;
 if p_period like '% - %' and exists(select 1 from public.appointments where doctor_name=d.name and visit_date=p_visit_date and period=p_period and status<>'ملغي') then raise exception 'slot_taken'; end if;
 ticket := 'CL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
 insert into public.appointments(id,ticket_num,doctor_name,specialty,patient_name,patient_phone,visit_date,period,fee,notes,status)
 values ((extract(epoch from clock_timestamp())*1000)::bigint,ticket,d.name,d.specialty,trim(p_patient_name),regexp_replace(p_patient_phone,'[^0-9+]','','g'),p_visit_date,p_period,coalesce(d.fee,0),trim(p_notes),'بانتظار الدخول');
 return ticket;
end; $$;
revoke all on function public.book_public_appointment(bigint,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.book_public_appointment(bigint,text,text,text,text,text) to service_role;
commit;
