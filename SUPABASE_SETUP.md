# دليل ربط قاعدة البيانات السحابية (Supabase) — الإصدار الرابع

## 1. أوامر الجداول في SQL Editor
```sql
create table if not exists clinic_settings (
  id integer primary key,
  enforce_hours boolean default false,
  open_time text default '08:00',
  close_time text default '21:00'
);

create table if not exists doctors (
  id bigint primary key,
  name text not null,
  specialty text not null,
  work_days text default 'السبت – الخميس',
  shift_1 text default '',
  shift_2 text default '',
  slot_minutes integer default 0,
  fee numeric default 0,
  daily_limit integer default 15,
  available_today boolean default true,
  leave_start text default '',
  leave_end text default ''
);

create table if not exists appointments (
  id bigint primary key,
  ticket_num text not null,
  doctor_name text not null,
  specialty text default '',
  patient_name text not null,
  patient_phone text default '',
  visit_date text not null,
  period text default '',
  fee numeric default 0,
  notes text default '',
  status text default 'بانتظار الدخول',
  created_at timestamptz default now()
);

create table if not exists lab_results (
  code text primary key,
  patient_initials text default '',
  test_type text default '',
  status text default 'قيد التحليل',
  note text default '',
  updated_at timestamptz default now()
);

alter table clinic_settings enable row level security;
alter table doctors enable row level security;
alter table appointments enable row level security;
alter table lab_results enable row level security;

create policy "Public access clinic_settings" on clinic_settings for all using (true) with check (true);
create policy "Public access doctors" on doctors for all using (true) with check (true);
create policy "Public access appointments" on appointments for all using (true) with check (true);
create policy "Public access lab_results" on lab_results for all using (true) with check (true);
```

## 2. تحديث الجداول إذا كنت قد أنشأتها في إصدار سابق
```sql
alter table doctors add column if not exists work_days text default 'السبت – الخميس';
alter table doctors add column if not exists shift_1 text default '';
alter table doctors add column if not exists shift_2 text default '';
alter table doctors add column if not exists leave_start text default '';
alter table doctors add column if not exists leave_end text default '';
alter table doctors add column if not exists daily_limit integer default 15;
alter table doctors add column if not exists slot_minutes integer default 0;
alter table appointments add column if not exists fee numeric default 0;
```
