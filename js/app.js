/* ==========================================================================
   Patient Portal: Exact Time Slots, Shifts, Leaves, Hours & Booking
   ========================================================================== */

document.addEventListener("DOMContentLoaded", async () => {
  const CFG = window.CLINIC_CONFIG || {};
  const currency = CFG.currency || "ريال";

  let doctors = [];
  let settings = { ...(CFG.defaultSettings || { enforceHours: false, openTime: "08:00", closeTime: "21:00" }) };
  let selectedDoctor = null;
  let bookingBlockedReason = "";

  function getLocalTodayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function getCurrentTimeHHMM() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function formatTime12Ar(hhmm) {
    if (!hhmm || !hhmm.includes(":")) return hhmm;
    const [hStr, mStr] = hhmm.trim().split(":");
    let h = parseInt(hStr, 10);
    if (Number.isNaN(h)) return hhmm;
    const suffix = h >= 12 ? "م" : "ص";
    if (h === 0) h = 12;
    else if (h > 12) h -= 12;
    return `${h}:${mStr} ${suffix}`;
  }

  function formatShiftRangeAr(rangeStr) {
    if (!rangeStr) return "";
    if (!rangeStr.includes("-")) return rangeStr;
    const [start, end] = rangeStr.split("-").map(s => s.trim());
    return `${formatTime12Ar(start)} – ${formatTime12Ar(end)}`;
  }

  function toMinutes(hhmm) {
    const [h, m] = hhmm.trim().split(":").map(Number);
    return h * 60 + m;
  }

  function fromMinutes(totalMins) {
    const h = String(Math.floor(totalMins / 60)).padStart(2, "0");
    const m = String(totalMins % 60).padStart(2, "0");
    return `${h}:${m}`;
  }

  // فحص أيام عمل الطبيب تلقائياً (لمنع الحجز وإظهار الإجازة الأسبوعية)
  const AR_DAY_NAMES = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  const AR_DAY_MAP = {
    "احد": 0, "الأحد": 0, "الاحد": 0,
    "اثنين": 1, "الإثنين": 1, "الاثنين": 1,
    "ثلاثاء": 2, "الثلاثاء": 2,
    "اربعاء": 3, "الأربعاء": 3, "الاربعاء": 3,
    "خميس": 4, "الخميس": 4,
    "جمعة": 5, "الجمعة": 5, "جمعه": 5, "الجمعه": 5,
    "سبت": 6, "السبت": 6
  };

  function normalizeAr(str) {
    return String(str || "")
      .trim()
      .replace(/[أإآ]/g, "ا")
      .replace(/ة/g, "ه");
  }

  function parseArabicDay(token) {
    const clean = normalizeAr(token).replace(/^ال/, "");
    const keys = Object.keys(AR_DAY_MAP);
    for (const k of keys) {
      if (normalizeAr(k).replace(/^ال/, "") === clean) return AR_DAY_MAP[k];
    }
    return -1;
  }

  function getDayIndexFromDateStr(dateStr) {
    if (!dateStr || !dateStr.includes("-")) return -1;
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(y, m - 1, d).getDay();
  }

  function isDoctorWorkingDay(workDaysText, dateStr) {
    const dayIdx = getDayIndexFromDateStr(dateStr);
    if (dayIdx === -1) return true;
    const text = normalizeAr(workDaysText || "السبت - الخميس");
    if (!text || text.includes("يومي") || text.includes("كل الايام")) return true;

    // إذا كان النص على شكل نطاق مثل: السبت – الخميس أو السبت إلى الأربعاء
    const rangeMatch = text.match(/([^\s،,-–—]+)\s*(?:[-–—]|الي|الى)\s*([^\s،,-–—]+)/);
    if (rangeMatch) {
      const startDay = parseArabicDay(rangeMatch[1]);
      const endDay = parseArabicDay(rangeMatch[2]);
      if (startDay !== -1 && endDay !== -1) {
        if (startDay <= endDay) return dayIdx >= startDay && dayIdx <= endDay;
        return dayIdx >= startDay || dayIdx <= endDay; // التفاف مثل السبت (6) إلى الخميس (4)
      }
    }

    // إذا كان النص أياماً متفرقة مثل: السبت، الإثنين، الأربعاء
    const parts = text.split(/[،,\/]+/).map(p => parseArabicDay(p)).filter(i => i !== -1);
    if (parts.length) return parts.includes(dayIdx);

    return true;
  }

  function buildTimeSlotsForRange(rangeStr, stepMins) {
    if (!rangeStr || !rangeStr.includes("-") || !stepMins || stepMins <= 0) return [];
    const [startStr, endStr] = rangeStr.split("-").map(s => s.trim());
    const startM = toMinutes(startStr);
    const endM = toMinutes(endStr);
    if (Number.isNaN(startM) || Number.isNaN(endM) || endM <= startM) return [];
    const slots = [];
    for (let t = startM; t + stepMins <= endM; t += stepMins) {
      slots.push(formatTime12Ar(fromMinutes(t)));
    }
    return slots;
  }

  // دخول الإدارة السري: 3 نقرات على الشعار
  const brandTrigger = document.getElementById("brandLogoTrigger");
  if (brandTrigger) {
    let taps = 0;
    let timer = null;
    brandTrigger.addEventListener("click", () => {
      taps += 1;
      clearTimeout(timer);
      if (taps >= 3) {
        taps = 0;
        window.location.href = "admin.html";
        return;
      }
      timer = setTimeout(() => { taps = 0; }, 1400);
    });
  }

  function applyBrand() {
    document.title = `${CFG.clinicName} | حجز المواعيد والمختبر`;
    document.getElementById("brandEmoji").textContent = CFG.clinicEmoji || "🏥";
    document.getElementById("brandTitle").textContent = CFG.clinicName;
    document.getElementById("brandSub").textContent = CFG.subTitle;
    document.getElementById("heroTag").textContent = CFG.heroTag;
    document.getElementById("heroTitle").textContent = CFG.heroTitle;
    document.getElementById("heroSubtitle").textContent = CFG.heroSubtitle;
    document.getElementById("footerClinic").textContent = CFG.clinicName;
    document.getElementById("footerDev").textContent = CFG.developerCredit;

    const visitDateEl = document.getElementById("visitDateInput");
    if (visitDateEl) {
      const today = getLocalTodayStr();
      visitDateEl.min = today;
      visitDateEl.value = today;
    }

    const banner = document.getElementById("capacityStatusBanner");
    if (banner) banner.style.display = "none";
  }

  async function updateDoctorShiftOptions(doc, visitDate) {
    const periodSelect = document.getElementById("visitPeriodSelect");
    if (!periodSelect || !doc) return;

    const step = Number(doc.slotMinutes || 0);
    if (step > 0 && (String(doc.shift1).includes("-") || String(doc.shift2).includes("-"))) {
      const bookedSlots = (window.ClinicCloud && visitDate)
        ? await window.ClinicCloud.fetchBookedSlots(doc.name, visitDate)
        : [];

      const s1Slots = buildTimeSlotsForRange(doc.shift1, step);
      const s2Slots = buildTimeSlotsForRange(doc.shift2, step);
      const allOpts = [];

      if (s1Slots.length) {
        s1Slots.forEach(timeLabel => {
          const val = `الفترة الصباحية - ${timeLabel}`;
          const taken = bookedSlots.includes(val);
          allOpts.push(`<option value="${val}" ${taken ? "disabled" : ""}>صباحاً: ${timeLabel}${taken ? " (محجوز)" : ""}</option>`);
        });
      }
      if (s2Slots.length) {
        s2Slots.forEach(timeLabel => {
          const val = `الفترة المسائية - ${timeLabel}`;
          const taken = bookedSlots.includes(val);
          allOpts.push(`<option value="${val}" ${taken ? "disabled" : ""}>مساءً: ${timeLabel}${taken ? " (محجوز)" : ""}</option>`);
        });
      }

      if (allOpts.length) {
        periodSelect.innerHTML = allOpts.join("");
        const firstFree = Array.from(periodSelect.options).find(o => !o.disabled);
        if (firstFree) periodSelect.value = firstFree.value;
        return;
      }
    }

    // الوضع العام (حسب الدور في الفترة)
    const opts = [];
    if (doc.shift1 && doc.shift1.trim()) {
      const label1 = formatShiftRangeAr(doc.shift1);
      opts.push(`<option value="الفترة الصباحية (${label1})">الفترة الصباحية: ${label1}</option>`);
    }
    if (doc.shift2 && doc.shift2.trim()) {
      const label2 = formatShiftRangeAr(doc.shift2);
      opts.push(`<option value="الفترة المسائية (${label2})">الفترة المسائية: ${label2}</option>`);
    }
    if (!opts.length) {
      opts.push(`<option value="حسب دوام العيادة">حسب دوام العيادة</option>`);
    }
    periodSelect.innerHTML = opts.join("");
  }

  function renderDoctors() {
    const grid = document.getElementById("doctorsGrid");
    const selectEl = document.getElementById("doctorSelect");
    if (!grid || !selectEl) return;

    const todayStr = getLocalTodayStr();

    grid.innerHTML = doctors.map(doc => {
      const onLeaveToday = doc.leaveStart && doc.leaveEnd && todayStr >= doc.leaveStart && todayStr <= doc.leaveEnd;
      const isWorkingToday = isDoctorWorkingDay(doc.workDays, todayStr);
      const avail = doc.availableToday !== false && !onLeaveToday && isWorkingToday;

      let shiftsHtml = `<div>أيام العمل: ${doc.workDays || "السبت – الخميس"}</div>`;
      if (doc.shift1) shiftsHtml += `<div>• الفترة الصباحية: ${formatShiftRangeAr(doc.shift1)}</div>`;
      if (doc.shift2) shiftsHtml += `<div>• الفترة المسائية: ${formatShiftRangeAr(doc.shift2)}</div>`;
      if (Number(doc.slotMinutes || 0) > 0) {
        shiftsHtml += `<div style="color:var(--primary-dark); font-size:12px;">⏱️ الحجز بمواعيد محددة (كل ${doc.slotMinutes} دقيقة)</div>`;
      }
      if (doc.leaveStart && doc.leaveEnd) {
        shiftsHtml += `<div style="color:var(--red); font-weight:700; margin-top:4px;">إجازة مجدولة: ${doc.leaveStart} إلى ${doc.leaveEnd}</div>`;
      }

      return `
        <article class="doctor-card ${avail ? "" : "is-away"}">
          <div>
            <div class="doc-top">
              <div class="doc-avatar">👨‍⚕️</div>
              <span class="status-pill ${avail ? "on" : "off"}">
                ${onLeaveToday ? "● في إجازة" : (!isWorkingToday ? "● إجازة أسبوعية" : (avail ? "● متاح اليوم" : "● غير متواجد اليوم"))}
              </span>
            </div>
            <h4>${doc.name}</h4>
            <div class="doc-spec">${doc.specialty}</div>
            <div class="doc-meta">${shiftsHtml}</div>
          </div>
          <div class="doc-footer">
            <span class="doc-fee">الكشفية: ${Number(doc.fee).toLocaleString()} ${currency}</span>
            <button type="button" class="btn-primary doc-pick-btn" data-id="${doc.id}" ${doc.availableToday === false ? "disabled" : ""}>
              ${doc.availableToday === false ? "غير متاح" : "احجز موعداً"}
            </button>
          </div>
        </article>
      `;
    }).join("");

    const bookableDocs = doctors.filter(d => d.availableToday !== false);
    selectEl.innerHTML = bookableDocs.map(d =>
      `<option value="${d.id}">${d.name} — ${d.specialty} (${Number(d.fee).toLocaleString()} ${currency})</option>`
    ).join("");

    if (!selectedDoctor && bookableDocs.length) selectedDoctor = bookableDocs[0];

    grid.querySelectorAll(".doc-pick-btn").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id = Number(btn.dataset.id);
        selectedDoctor = doctors.find(d => d.id === id);
        if (selectedDoctor) {
          selectEl.value = String(selectedDoctor.id);
        }
        await refreshBookingAvailability();
        document.getElementById("bookingSection").scrollIntoView({ behavior: "smooth" });
      });
    });
  }

  function showBlockedBanner(banner, bookBtn, reasonText) {
    bookingBlockedReason = reasonText;
    banner.style.display = "block";
    banner.style.background = "rgba(220, 38, 38, 0.12)";
    banner.style.color = "var(--red)";
    banner.textContent = reasonText;
    if (bookBtn) bookBtn.disabled = true;
  }

  async function refreshBookingAvailability() {
    const banner = document.getElementById("capacityStatusBanner");
    const bookBtn = document.getElementById("bookApptBtn");
    const selectEl = document.getElementById("doctorSelect");
    const visitDate = document.getElementById("visitDateInput").value;
    if (!banner || !selectEl) return;

    const doc = doctors.find(d => String(d.id) === String(selectEl.value));
    if (doc) await updateDoctorShiftOptions(doc, visitDate);

    const todayStr = getLocalTodayStr();

    if (settings.enforceHours) {
      const nowTime = getCurrentTimeHHMM();
      if (nowTime < settings.openTime || nowTime > settings.closeTime) {
        showBlockedBanner(
          banner,
          bookBtn,
          `⛔ انتهى دوام استقبال الطلبات الآن. نستقبل الحجوزات يومياً من ${formatTime12Ar(settings.openTime)} إلى ${formatTime12Ar(settings.closeTime)}.`
        );
        return;
      }
    }

    if (!visitDate || visitDate < todayStr) {
      showBlockedBanner(banner, bookBtn, "⛔ لا يمكن الحجز في تاريخ منتهٍ؛ يرجى اختيار تاريخ اليوم أو تاريخ قادم.");
      return;
    }

    if (!doc) {
      showBlockedBanner(banner, bookBtn, "يرجى اختيار طبيب متاح.");
      return;
    }

    if (doc.leaveStart && doc.leaveEnd && visitDate >= doc.leaveStart && visitDate <= doc.leaveEnd) {
      showBlockedBanner(
        banner,
        bookBtn,
        `⛔ نعتذر، ${doc.name} في إجازة من ${doc.leaveStart} إلى ${doc.leaveEnd} — يرجى اختيار تاريخ بعد عودته.`
      );
      return;
    }

    if (!isDoctorWorkingDay(doc.workDays, visitDate)) {
      const dayName = AR_DAY_NAMES[getDayIndexFromDateStr(visitDate)] || "";
      showBlockedBanner(
        banner,
        bookBtn,
        `⛔ نعتذر، يوم ${dayName} ليس ضمن أيام عمل ${doc.name} (${doc.workDays || "السبت – الخميس"}) — يرجى اختيار يوم آخر.`
      );
      return;
    }

    // فحص إذا كانت كل الساعات محجوزة
    const periodSelect = document.getElementById("visitPeriodSelect");
    if (Number(doc.slotMinutes || 0) > 0 && periodSelect) {
      const hasFreeSlot = Array.from(periodSelect.options).some(o => !o.disabled);
      if (!hasFreeSlot) {
        showBlockedBanner(banner, bookBtn, `⛔ جميع الساعات محجوزة عند ${doc.name} ليوم ${visitDate} — يرجى اختيار تاريخ آخر.`);
        return;
      }
    }

    const limit = Number(doc.dailyLimit ?? 15);
    if (limit > 0 && window.ClinicCloud) {
      const used = await window.ClinicCloud.countDoctorAppointments(doc.name, visitDate);
      if (used >= limit) {
        showBlockedBanner(
          banner,
          bookBtn,
          `⛔ اكتمل الحجز عند ${doc.name} ليوم ${visitDate} (الحجوزات ممتلئة بالكامل) — يرجى اختيار تاريخ آخر أو طبيب آخر.`
        );
        return;
      }
    }

    bookingBlockedReason = "";
    banner.style.display = "none";
    if (bookBtn) bookBtn.disabled = false;
  }

  // استعلام نتيجة المختبر
  const labSearchBtn = document.getElementById("labSearchBtn");
  const labCodeInput = document.getElementById("labCodeInput");
  const labPinInput = document.getElementById("labPinInput");
  const labResultBox = document.getElementById("labResultBox");

  async function handleLabLookup() {
    const code = labCodeInput.value.trim();
    const pin = labPinInput?.value.trim() || "";
    if (!code || pin.length < 8) { alert("أدخل رقم الوصل ورمز التحقق المرسل إليك."); return; }
    labResultBox.style.display = "block";
    labResultBox.textContent = "جاري التحقق...";
    try {
      const res = await window.ClinicCloud.lookupLabResult(code, pin);
      if (!res?.found) { labResultBox.textContent = "تعذّر التحقق من بيانات الوصل. راجع المختبر إذا احتجت المساعدة."; return; }
      const isReady = String(res.status||"").includes("جاهز");
      labResultBox.innerHTML = `<strong>حالة نتيجة التحليل</strong><span class="status-pill ${isReady ? "on" : "off"}">${isReady ? "جاهز للاستلام" : "قيد المتابعة"}</span>`;
      labPinInput.value = "";
    } catch (e) { labResultBox.textContent = "تعذّر الاتصال بخدمة النتائج. حاول لاحقًا أو تواصل مع المختبر."; }
  }

  if (labSearchBtn) labSearchBtn.addEventListener("click", handleLabLookup);
  if (labCodeInput) labCodeInput.addEventListener("keydown", (e) => { if (e.key === "Enter") handleLabLookup(); });

  // تأكيد الحجز
  document.getElementById("bookApptBtn").addEventListener("click", async () => {
    await refreshBookingAvailability();
    if (bookingBlockedReason) { alert(bookingBlockedReason); return; }

    const selectEl = document.getElementById("doctorSelect");
    const periodSelect = document.getElementById("visitPeriodSelect");
    const chosenOpt = periodSelect.options[periodSelect.selectedIndex];
    if (chosenOpt && chosenOpt.disabled) {
      alert("هذا الموعد محجوز بالفعل؛ اختر ساعة أخرى متاحة.");
      return;
    }

    const doc = doctors.find(d => String(d.id) === String(selectEl.value));
    const patientName = document.getElementById("patientNameInput").value.trim();
    const patientPhone = document.getElementById("patientPhoneInput").value.trim();
    const visitDate = document.getElementById("visitDateInput").value;
    const period = periodSelect.value;
    const notes = document.getElementById("apptNotesInput").value.trim();

    if (!patientName || !patientPhone) { alert("يرجى تعبئة الاسم ورقم الجوال."); return; }

    let ticketNum = "";
    try {
      const saved = await window.ClinicCloud.saveAppointment({
        doctorId: doc.id,
        doctorName: doc.name,
        specialty: doc.specialty,
        patientName,
        patientPhone,
        visitDate,
        period,
        fee: Number(doc.fee || 0),
        notes,
        status: "بانتظار الدخول"
      });
      ticketNum = saved.ticketNum || "تم التسجيل";
    } catch (e) { alert("لم يتم تأكيد الحجز: " + (e.message || "تعذر الاتصال")); return; }

    await refreshBookingAvailability();
    const ticketBox = document.getElementById("ticketPreviewBox");
    ticketBox.style.display = "block";
    ticketBox.textContent = `✓ تم تسجيل موعدك برقم تذكرة: ${ticketNum} عند ${doc.name} بتاريخ ${visitDate} (${period}). سيُفتح واتساب لإرسال التفاصيل.`;

    let msg = `*طلب حجز موعد (${ticketNum}) — ${CFG.clinicName}*
`;
    msg += `━━━━━━━━━━━━━━━━━━━━
`;
    msg += `*• الطبيب:* ${doc.name} (${doc.specialty})
`;
    msg += `*• الكشفية:* ${Number(doc.fee || 0).toLocaleString()} ${currency}
`;
    msg += `*• المراجع:* ${patientName}
`;
    msg += `*• الجوال:* ${patientPhone}
`;
    msg += `*• التاريخ:* ${visitDate}
`;
    msg += `*• الموعد / الفترة:* ${period}
`;
    if (notes) msg += `*• ملاحظات:* ${notes}
`;
    msg += `━━━━━━━━━━━━━━━━━━━━
`;
    msg += `_يرجى اعتماد الموعد في الاستقبال._`;

    window.open(`https://api.whatsapp.com/send?phone=${CFG.whatsappNumber}&text=${encodeURIComponent(msg)}`, "_blank");
  });

  applyBrand();
  if (window.ClinicCloud) {
    doctors = await window.ClinicCloud.fetchDoctors();
    settings = await window.ClinicCloud.fetchSettings();
  }
  renderDoctors();

  const docSel = document.getElementById("doctorSelect");
  const dateInp = document.getElementById("visitDateInput");
  if (docSel) docSel.addEventListener("change", refreshBookingAvailability);
  if (dateInp) dateInp.addEventListener("change", refreshBookingAvailability);
  await refreshBookingAvailability();
});
