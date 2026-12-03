/* ==========================================================================
   ملف الإعدادات المركزي — نظام العيادات والمختبرات (الإصدار الخامس)
   ========================================================================== */

window.CLINIC_CONFIG = {
  clinicName: "مركز الشفاء الطبي التخصصي",
  clinicEmoji: "🏥",
  subTitle: "عيادات تخصصية • مختبر تحاليل متكامل",
  heroTag: "✨ حجز سريع بدون انتظار • متابعة نتائج المختبر",
  heroTitle: "احجز موعدك الطبي في دقيقة وتابع نتيجة فحصك بسهولة",
  heroSubtitle: "اطّلع على أوقات دوام الأطباء، اختر الساعة أو الفترة المناسبة، واحصل على تذكرتك عبر واتساب.",
  whatsappNumber: "967772457941",
  currency: "ريال",
  developerCredit: "Ammar Mofleh",
  adminPassword: "1234", // سيتم استبداله بـ Supabase Auth عند الربط السحابي

  storageKeys: {
    doctors: "clinic_doctors_v5",
    appointments: "clinic_appointments_v5",
    labs: "clinic_lab_results_v5",
    settings: "clinic_settings_v5"
  },

  supabaseUrl: "https://ztkftfnpxcnprfowamze.supabase.co/rest/v1/",
  supabaseAnonKey: "sb_publishable_p5YHaz-O6OWzM_a5I-QHrg_q0fYd9kA",

  defaultSettings: {
    enforceHours: false,
    openTime: "08:00",
    closeTime: "21:00"
  },

  // slotMinutes: مدة الكشف بالدقائق (مثلاً 20 أو 30 لتقسيم المواعيد بالساعة، أو 0 لنظام الدور العام)
  defaultDoctors: [
    {
      id: 1,
      name: "د. عبدالله باوزير",
      specialty: "طب عام وباطنية",
      workDays: "السبت – الخميس",
      shift1: "09:00-13:00",
      shift2: "16:00-21:00",
      slotMinutes: 20,
      fee: 3000,
      dailyLimit: 15,
      availableToday: true,
      leaveStart: "",
      leaveEnd: ""
    },
    {
      id: 2,
      name: "د. سارة الكثيري",
      specialty: "أمراض النساء والولادة",
      workDays: "السبت – الأربعاء",
      shift1: "",
      shift2: "16:00-21:00",
      slotMinutes: 30,
      fee: 4000,
      dailyLimit: 15,
      availableToday: true,
      leaveStart: "",
      leaveEnd: ""
    },
    {
      id: 3,
      name: "د. محمد بن طالب",
      specialty: "طب وجراحة الأسنان",
      workDays: "السبت – الخميس",
      shift1: "09:30-13:30",
      shift2: "16:30-20:30",
      slotMinutes: 30,
      fee: 3500,
      dailyLimit: 12,
      availableToday: true,
      leaveStart: "",
      leaveEnd: ""
    },
    {
      id: 4,
      name: "د. فهد العامري",
      specialty: "طب الأطفال وحديثي الولادة",
      workDays: "السبت – الخميس",
      shift1: "",
      shift2: "17:00-22:00",
      slotMinutes: 0,
      fee: 3500,
      dailyLimit: 12,
      availableToday: false,
      leaveStart: "",
      leaveEnd: ""
    }
  ],

  defaultLabs: [
    {
      code: "LAB-101",
      patientInitials: "أ. م.",
      testType: "فحص دم شامل (CBC)",
      status: "جاهز للاستلام",
      note: "يرجى التوجه إلى شباك المختبر مع رقم الوصل للاستلام أو طلب الإرسال عبر واتساب."
    },
    {
      code: "LAB-102",
      patientInitials: "س. ع.",
      testType: "فحص وظائف الكلى والسكر",
      status: "قيد التحليل",
      note: "النتيجة قيد المراجعة وسيتم إشعاركم فور جاهزيتها."
    }
  ]
};
