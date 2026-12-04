/* Secure Supabase client wrapper. Public writes go through Edge Functions. */
(function () {
  const CFG = window.CLINIC_CONFIG || {};
  const url = (CFG.supabaseUrl || "").trim().replace(/\/+$/, "");
  const key = (CFG.supabaseAnonKey || "").trim();
  const ready = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) && key && !key.includes("YOUR_") && window.supabase;
  const sb = ready ? window.supabase.createClient(url, key) : null;
  const KEYS = CFG.storageKeys || {};
  const roleOk = user => user?.app_metadata?.role === "clinic_admin";
  async function requireAdmin() {
    if (!sb) throw new Error("Supabase غير مضبوط؛ راجع js/config.js.");
    const { data, error } = await sb.auth.getUser();
    if (error || !roleOk(data?.user)) throw new Error("يلزم تسجيل دخول موظف مخوّل.");
    return data.user;
  }
  function mapDoctor(d) {
    return { id:d.id, name:d.name, specialty:d.specialty, workDays:d.work_days||"السبت – الخميس", shift1:d.shift_1||"", shift2:d.shift_2||"", slotMinutes:Number(d.slot_minutes||0), fee:Number(d.fee||0), dailyLimit:Number(d.daily_limit??15), availableToday:d.available_today!==false, leaveStart:d.leave_start||"", leaveEnd:d.leave_end||"" };
  }
  const local = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)||"null") ?? fallback; } catch { return fallback; } };
  async function invoke(name, body) {
    if (!sb) throw new Error("الخدمة السحابية غير مهيأة.");
    const {data,error}=await sb.functions.invoke(name,{body});
    if(error) throw new Error(error.message||"تعذّر الاتصال بالخدمة.");
    if(data?.error) throw new Error(data.error);
    return data;
  }
  window.ClinicCloud = {
    isCloudEnabled: Boolean(sb),
    async getSession(){ if(!sb) return null; const {data}=await sb.auth.getSession(); return data?.session && roleOk(data.session.user) ? data.session : null; },
    async signIn(email,password){ if(!sb) return {ok:false,error:"Supabase غير مضبوط."}; const {data,error}=await sb.auth.signInWithPassword({email,password}); if(error) return {ok:false,error:error.message}; if(!roleOk(data.user)){ await sb.auth.signOut(); return {ok:false,error:"الحساب غير مخوّل كموظف إدارة."}; } return {ok:true,user:data.user}; },
    async signOut(){ if(sb) await sb.auth.signOut(); },
    async fetchSettings(){ if(!sb) return CFG.defaultSettings||{}; const {data,error}=await sb.from("clinic_settings").select("id,enforce_hours,open_time,close_time").eq("id",1).maybeSingle(); if(error) throw error; return data?{enforceHours:!!data.enforce_hours,openTime:data.open_time||"08:00",closeTime:data.close_time||"21:00"}:(CFG.defaultSettings||{}); },
    async saveSettings(s){ await requireAdmin(); const {error}=await sb.from("clinic_settings").upsert({id:1,enforce_hours:!!s.enforceHours,open_time:s.openTime,close_time:s.closeTime}); if(error) throw error; return {ok:true,mode:"cloud"}; },
    async fetchDoctors(){ if(!sb) return CFG.defaultDoctors||[]; const {data,error}=await sb.from("doctors").select("id,name,specialty,work_days,shift_1,shift_2,slot_minutes,fee,daily_limit,available_today,leave_start,leave_end").order("id"); if(error) throw error; return (data||[]).map(mapDoctor); },
    async upsertDoctor(doc){ await requireAdmin(); const row={id:doc.id,name:doc.name,specialty:doc.specialty,work_days:doc.workDays||"",shift_1:doc.shift1||"",shift_2:doc.shift2||"",slot_minutes:Number(doc.slotMinutes||0),fee:Number(doc.fee||0),daily_limit:Number(doc.dailyLimit??15),available_today:doc.availableToday!==false,leave_start:doc.leaveStart||"",leave_end:doc.leaveEnd||""}; const {error}=await sb.from("doctors").upsert(row); if(error) throw error; return {ok:true,mode:"cloud"}; },
    async deleteDoctor(id){ await requireAdmin(); const {error}=await sb.from("doctors").delete().eq("id",id); if(error) throw error; return {ok:true,mode:"cloud"}; },
    async saveAppointment(a){
      if(!sb) throw new Error("الحجز السحابي غير مضبوط.");
      const session=await this.getSession();
      const row={id:a.id||Date.now(),ticket_num:a.ticketNum||`CL-${crypto.randomUUID().slice(0,8).toUpperCase()}`,doctor_name:a.doctorName,specialty:a.specialty||"",patient_name:a.patientName,patient_phone:a.patientPhone||"",visit_date:a.visitDate,period:a.period||"",fee:Number(a.fee||0),notes:a.notes||"",status:a.status||"بانتظار الدخول"};
      if(session){ await requireAdmin(); const {error}=await sb.from("appointments").insert(row); if(error) throw error; return {ok:true,mode:"cloud",ticketNum:row.ticket_num}; }
      const data=await invoke("create-booking",{doctor_id:a.doctorId,visit_date:a.visitDate,period:a.period,patient_name:a.patientName,patient_phone:a.patientPhone,notes:a.notes||""});
      return {ok:true,mode:"cloud",ticketNum:data.ticket_num};
    },
    async fetchAppointments(){ await requireAdmin(); const {data,error}=await sb.from("appointments").select("id,ticket_num,doctor_name,specialty,patient_name,patient_phone,visit_date,period,fee,notes,status,created_at").order("created_at",{ascending:false}).limit(300); if(error) throw error; return (data||[]).map(a=>({id:a.id,ticketNum:a.ticket_num,doctorName:a.doctor_name,specialty:a.specialty||"",patientName:a.patient_name,patientPhone:a.patient_phone||"",visitDate:a.visit_date,period:a.period||"",fee:Number(a.fee||0),notes:a.notes||"",status:a.status||"بانتظار الدخول",createdAt:a.created_at})); },
    async updateAppointmentStatus(id,status){ await requireAdmin(); const {error}=await sb.from("appointments").update({status}).eq("id",id); if(error) throw error; return {ok:true,mode:"cloud"}; },
    async countDoctorAppointments(name,date){ if(!sb) return 0; const {data,error}=await sb.rpc("get_daily_booking_count",{p_doctor_name:name,p_visit_date:date}); if(error) throw error; return Number(data||0); },
    async fetchBookedSlots(name,date){ if(!sb) return []; const {data,error}=await sb.rpc("get_booked_slots",{p_doctor_name:name,p_visit_date:date}); if(error) throw error; return Array.isArray(data)?data.map(x=>typeof x==="string"?x:x.period):[]; },
    async lookupLabResult(code,pin){ return invoke("lab-lookup",{code,pin}); },
    async fetchAllLabs(){ await requireAdmin(); const {data,error}=await sb.from("lab_results").select("code,patient_initials,test_type,status,note,updated_at").order("updated_at",{ascending:false}).limit(200); if(error) throw error; return data||[]; },
    async upsertLabResult(lab){ await requireAdmin(); if(!lab.pin||lab.pin.length<8) throw new Error("رمز تحقق المختبر يجب أن يكون 8 أحرف/أرقام على الأقل."); const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(lab.pin)); const pin_hash=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join(""); const {error}=await sb.from("lab_results").upsert({code:lab.code.toUpperCase(),patient_initials:lab.patientInitials,test_type:lab.testType,status:lab.status,note:lab.note||"",lookup_pin_hash:pin_hash,updated_at:new Date().toISOString()}); if(error) throw error; return {ok:true,mode:"cloud"}; }
  };
})();
