/* ==========================================================================
   Cloud Layer: Supabase Sync for Doctors, Shifts, Leaves, Settings & Lab
   ========================================================================== */

(function () {
  const CFG = window.CLINIC_CONFIG || {};
  const cleanUrl = (CFG.supabaseUrl || "").trim().replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  const cleanKey = (CFG.supabaseAnonKey || "").trim();
  const hasCloud = Boolean(cleanUrl && cleanKey && typeof window.supabase !== "undefined");
  const sb = hasCloud ? window.supabase.createClient(cleanUrl, cleanKey) : null;

  const KEYS = CFG.storageKeys || {
    doctors: "clinic_doctors_v4",
    appointments: "clinic_appointments_v4",
    labs: "clinic_lab_results_v4",
    settings: "clinic_settings_v4"
  };

  function readLocal(key, fallback) {
    try {
      const val = localStorage.getItem(key);
      return val ? JSON.parse(val) : fallback;
    } catch {
      return fallback;
    }
  }
  function writeLocal(key, data) {
    localStorage.setItem(key, JSON.stringify(data));
  }

  window.ClinicCloud = {
    isCloudEnabled: hasCloud,
     async getSession() {
      if (!sb) return null;
      const { data } = await sb.auth.getSession();
      return data ? data.session : null;
    },

    async signIn(email, password) {
      if (!sb) return { ok: false, error: "Supabase غير مربوط." };
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) return { ok: false, error: error.message };
      return { ok: true, user: data.user };
    },

    async signOut() {
      if (!sb) return;
      await sb.auth.signOut();
    }, 
    // 0. إعدادات ساعات استقبال الطلبات
    async fetchSettings() {
      const fallback = { ...(CFG.defaultSettings || { enforceHours: false, openTime: "08:00", closeTime: "21:00" }) };
      if (!sb) return readLocal(KEYS.settings, fallback);
      try {
        const { data, error } = await sb.from("clinic_settings").select("*").eq("id", 1).limit(1);
        if (error) throw error;
        if (!data || !data.length) return readLocal(KEYS.settings, fallback);
        const s = data[0];
        return {
          enforceHours: Boolean(s.enforce_hours),
          openTime: s.open_time || "08:00",
          closeTime: s.close_time || "21:00"
        };
      } catch {
        return readLocal(KEYS.settings, fallback);
      }
    },

    async saveSettings(settings) {
      writeLocal(KEYS.settings, settings);
      if (!sb) return { ok: true, mode: "local" };
      try {
        const { error } = await sb.from("clinic_settings").upsert({
          id: 1,
          enforce_hours: Boolean(settings.enforceHours),
          open_time: settings.openTime,
          close_time: settings.closeTime
        });
        if (error) throw error;
        return { ok: true, mode: "cloud" };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    // 1. الأطباء
    async fetchDoctors() {
      const fallback = [...(CFG.defaultDoctors || [])];
      if (!sb) return readLocal(KEYS.doctors, fallback);
      try {
        const { data, error } = await sb.from("doctors").select("*").order("id", { ascending: true });
        if (error) throw error;
        if (!data || !data.length) return readLocal(KEYS.doctors, fallback);
        return data.map(d => ({
          id: d.id,
          name: d.name,
          specialty: d.specialty,
          workDays: d.work_days || "السبت – الخميس",
          shift1: d.shift_1 || "",
          shift2: d.shift_2 || "",
          slotMinutes: Number(d.slot_minutes ?? 0),
          fee: Number(d.fee || 0),
          dailyLimit: Number(d.daily_limit ?? 15),
          availableToday: d.available_today !== false,
          leaveStart: d.leave_start || "",
          leaveEnd: d.leave_end || ""
        }));
      } catch (err) {
        console.warn("fetchDoctors fallback:", err.message);
        return readLocal(KEYS.doctors, fallback);
      }
    },

    async upsertDoctor(doc, allDocs) {
      writeLocal(KEYS.doctors, allDocs);
      if (!sb) return { ok: true, mode: "local" };
      try {
        const { error } = await sb.from("doctors").upsert({
          id: doc.id,
          name: doc.name,
          specialty: doc.specialty,
          work_days: doc.workDays || "",
          shift_1: doc.shift1 || "",
          shift_2: doc.shift2 || "",
          slot_minutes: Number(doc.slotMinutes ?? 0),
          fee: doc.fee,
          daily_limit: Number(doc.dailyLimit ?? 15),
          available_today: doc.availableToday !== false,
          leave_start: doc.leaveStart || "",
          leave_end: doc.leaveEnd || ""
        });
        if (error) throw error;
        return { ok: true, mode: "cloud" };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    async deleteDoctor(id, remaining) {
      writeLocal(KEYS.doctors, remaining);
      if (!sb) return { ok: true, mode: "local" };
      try {
        const { error } = await sb.from("doctors").delete().eq("id", id);
        if (error) throw error;
        return { ok: true, mode: "cloud" };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    // 2. المواعيد
    async saveAppointment(appt) {
      const list = readLocal(KEYS.appointments, []);
      list.unshift(appt);
      writeLocal(KEYS.appointments, list.slice(0, 150));
      if (!sb) return { ok: true, mode: "local" };
      try {
        const { error } = await sb.from("appointments").insert({
          id: appt.id,
          ticket_num: appt.ticketNum,
          doctor_name: appt.doctorName,
          specialty: appt.specialty,
          patient_name: appt.patientName,
          patient_phone: appt.patientPhone,
          visit_date: appt.visitDate,
          period: appt.period,
          fee: Number(appt.fee || 0),
          notes: appt.notes || "",
          status: appt.status || "بانتظار الدخول"
        });
        if (error) throw error;
        return { ok: true, mode: "cloud" };
      } catch (err) {
        console.warn("saveAppointment fallback:", err.message);
        return { ok: false, error: err.message };
      }
    },

    async fetchAppointments() {
      if (!sb) return readLocal(KEYS.appointments, []);
      try {
        const { data, error } = await sb.from("appointments").select("*").order("created_at", { ascending: false }).limit(120);
        if (error) throw error;
        return (data || []).map(a => ({
          id: a.id,
          ticketNum: a.ticket_num,
          doctorName: a.doctor_name,
          specialty: a.specialty || "",
          patientName: a.patient_name,
          patientPhone: a.patient_phone || "",
          visitDate: a.visit_date,
          period: a.period || "",
          fee: Number(a.fee || 0),
          notes: a.notes || "",
          status: a.status || "بانتظار الدخول",
          createdAt: a.created_at
        }));
      } catch (err) {
        console.warn("fetchAppointments fallback:", err.message);
        return readLocal(KEYS.appointments, []);
      }
    },

    async updateAppointmentStatus(id, status) {
      const list = readLocal(KEYS.appointments, []);
      const target = list.find(a => a.id === id);
      if (target) {
        target.status = status;
        writeLocal(KEYS.appointments, list);
      }
      if (!sb) return { ok: true, mode: "local" };
      try {
        const { error } = await sb.from("appointments").update({ status }).eq("id", id);
        if (error) throw error;
        return { ok: true, mode: "cloud" };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },

    async countDoctorAppointments(doctorName, visitDate) {
      if (!doctorName || !visitDate) return 0;
      if (!sb) {
        const list = readLocal(KEYS.appointments, []);
        return list.filter(a => a.doctorName === doctorName && a.visitDate === visitDate && a.status !== "ملغي").length;
      }
      try {
        const { count, error } = await sb
          .from("appointments")
          .select("*", { count: "exact", head: true })
          .eq("doctor_name", doctorName)
          .eq("visit_date", visitDate)
          .neq("status", "ملغي");
        if (error) throw error;
        return Number(count || 0);
      } catch {
        const list = readLocal(KEYS.appointments, []);
        return list.filter(a => a.doctorName === doctorName && a.visitDate === visitDate && a.status !== "ملغي").length;
      }
    },


    async fetchBookedSlots(doctorName, visitDate) {
      if (!doctorName || !visitDate) return [];
      if (!sb) {
        const list = readLocal(KEYS.appointments, []);
        return list
          .filter(a => a.doctorName === doctorName && a.visitDate === visitDate && a.status !== "ملغي")
          .map(a => a.period);
      }
      try {
        const { data, error } = await sb
          .from("appointments")
          .select("period")
          .eq("doctor_name", doctorName)
          .eq("visit_date", visitDate)
          .neq("status", "ملغي");
        if (error) throw error;
        return (data || []).map(r => r.period);
      } catch {
        const list = readLocal(KEYS.appointments, []);
        return list
          .filter(a => a.doctorName === doctorName && a.visitDate === visitDate && a.status !== "ملغي")
          .map(a => a.period);
      }
    },

    // 3. نتائج المختبر
    async lookupLabResult(code) {
      const cleanCode = (code || "").trim().toUpperCase();
      if (!cleanCode) return null;
      if (!sb) {
        const list = readLocal(KEYS.labs, [...(CFG.defaultLabs || [])]);
        return list.find(l => l.code.toUpperCase() === cleanCode) || null;
      }
      try {
        const { data, error } = await sb.from("lab_results").select("*").ilike("code", cleanCode).limit(1);
        if (error) throw error;
        if (!data || !data.length) return null;
        const r = data[0];
        return {
          code: r.code,
          patientInitials: r.patient_initials || "",
          testType: r.test_type || "",
          status: r.status || "قيد التحليل",
          note: r.note || ""
        };
      } catch {
        const list = readLocal(KEYS.labs, [...(CFG.defaultLabs || [])]);
        return list.find(l => l.code.toUpperCase() === cleanCode) || null;
      }
    },

    async fetchAllLabs() {
      const fallback = [...(CFG.defaultLabs || [])];
      if (!sb) return readLocal(KEYS.labs, fallback);
      try {
        const { data, error } = await sb.from("lab_results").select("*").order("updated_at", { ascending: false }).limit(80);
        if (error) throw error;
        if (!data || !data.length) return readLocal(KEYS.labs, fallback);
        return data.map(r => ({
          code: r.code,
          patientInitials: r.patient_initials || "",
          testType: r.test_type || "",
          status: r.status || "قيد التحليل",
          note: r.note || ""
        }));
      } catch {
        return readLocal(KEYS.labs, fallback);
      }
    },

    async upsertLabResult(lab, allLabs) {
      writeLocal(KEYS.labs, allLabs);
      if (!sb) return { ok: true, mode: "local" };
      try {
        const { error } = await sb.from("lab_results").upsert({
          code: lab.code.toUpperCase(),
          patient_initials: lab.patientInitials,
          test_type: lab.testType,
          status: lab.status,
          note: lab.note || "",
          updated_at: new Date().toISOString()
        });
        if (error) throw error;
        return { ok: true, mode: "cloud" };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }
  };
})();
