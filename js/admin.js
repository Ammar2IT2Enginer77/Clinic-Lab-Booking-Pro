/* ==========================================================================
   Clinic & Lab Admin Dashboard: Supabase Auth, Walk-in, EOD Report & QR
   ========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
  const CFG = window.CLINIC_CONFIG || {};
  const currency = CFG.currency || "ريال";

  document.title = `لوحة إدارة العيادة | ${CFG.clinicName}`;
  document.getElementById("adminClinicTitle").textContent = `إدارة ${CFG.clinicName}`;

  const cloudBadge = document.getElementById("cloudStatusBadge");
  if (cloudBadge) {
    if (window.ClinicCloud && window.ClinicCloud.isCloudEnabled) {
      cloudBadge.textContent = "🟢 متصل بقاعدة البيانات السحابية (التحديثات تظهر للمراجعين فوراً)";
      cloudBadge.style.color = "var(--green)";
    } else {
      cloudBadge.textContent = "🟡 وضع التجربة المحلي (أضف مفاتيح Supabase في config.js للنشر السحابي)";
      cloudBadge.style.color = "var(--amber)";
    }
  }

  const loginSection = document.getElementById("loginSection");
  const adminDashboard = document.getElementById("adminDashboard");
  const loginBtn = document.getElementById("loginBtn");
  const logoutBtn = document.getElementById("logoutBtn");
  const emailInput = document.getElementById("adminEmailInput");
  const passInput = document.getElementById("adminPassInput");
  const loginErrorMsg = document.getElementById("loginErrorMsg");
  const isCloud = Boolean(window.ClinicCloud && window.ClinicCloud.isCloudEnabled);

  if (isCloud && emailInput) emailInput.style.display = "block";

  let doctors = [];
  let appointments = [];
  let labs = [];
  let settings = { ...(CFG.defaultSettings || { enforceHours: false, openTime: "08:00", closeTime: "21:00" }) };
  let activeDateFilter = new Date().toISOString().split("T")[0];

  async function loadAllData() {
    if (window.ClinicCloud) {
      doctors = await window.ClinicCloud.fetchDoctors();
      appointments = await window.ClinicCloud.fetchAppointments();
      labs = await window.ClinicCloud.fetchAllLabs();
      settings = await window.ClinicCloud.fetchSettings();
    }
    renderSettingsUI();
    renderAppointments();
    renderLabs();
    populateWalkinDoctors();
    renderDoctorsAdmin();
    generateQR();
  }

  function openDashboard() {
    loginSection.style.display = "none";
    adminDashboard.style.display = "block";
    logoutBtn.style.display = "inline-block";
    if (loginErrorMsg) loginErrorMsg.style.display = "none";
    passInput.value = "";
    loadAllData();
  }

  async function handleLogin() {
    if (loginErrorMsg) loginErrorMsg.style.display = "none";
    if (isCloud) {
      const email = emailInput ? emailInput.value.trim() : "";
      const password = passInput.value;
      if (!email || !password) {
        if (loginErrorMsg) {
          loginErrorMsg.textContent = "أدخل البريد الإلكتروني وكلمة المرور.";
          loginErrorMsg.style.display = "block";
        }
        return;
      }
      loginBtn.disabled = true;
      loginBtn.textContent = "جاري التحقق...";
      const res = await window.ClinicCloud.signIn(email, password);
      loginBtn.disabled = false;
      loginBtn.textContent = "دخول لوحة التحكم";

      if (res.ok) openDashboard();
      else if (loginErrorMsg) {
        loginErrorMsg.textContent = "خطأ في الدخول: " + res.error;
        loginErrorMsg.style.display = "block";
      }
    } else {
      if (passInput.value === (CFG.adminPassword || CFG.localDemoPass || "1234")) {
        openDashboard();
      } else if (loginErrorMsg) {
        loginErrorMsg.textContent = "رمز المرور غير صحيح!";
        loginErrorMsg.style.display = "block";
      } else {
        alert("رمز المرور غير صحيح!");
      }
    }
  }

  if (isCloud) {
    window.ClinicCloud.getSession().then(session => {
      if (session) openDashboard();
    });
  }

  loginBtn.addEventListener("click", handleLogin);
  passInput.addEventListener("keydown", (e) => { if (e.key === "Enter") handleLogin(); });
  logoutBtn.addEventListener("click", async () => {
    if (isCloud) await window.ClinicCloud.signOut();
    adminDashboard.style.display = "none";
    loginSection.style.display = "block";
    logoutBtn.style.display = "none";
  });

  const filterDateEl = document.getElementById("filterDateInput");
  if (filterDateEl) {
    filterDateEl.value = activeDateFilter;
    filterDateEl.addEventListener("change", () => {
      activeDateFilter = filterDateEl.value;
      renderAppointments();
    });
  }
  const showAllBtn = document.getElementById("showAllDatesBtn");
  if (showAllBtn) {
    showAllBtn.addEventListener("click", () => {
      activeDateFilter = "";
      if (filterDateEl) filterDateEl.value = "";
      renderAppointments();
    });
  }

  function populateWalkinDoctors() {
    const sel = document.getElementById("walkinDocSelect");
    if (!sel) return;
    sel.innerHTML = doctors.map(d =>
      `<option value="${d.id}">${d.name} (${Number(d.fee).toLocaleString()} ${currency})</option>`
    ).join("");
  }

  const walkinForm = document.getElementById("walkinForm");
  if (walkinForm) {
    walkinForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const docId = document.getElementById("walkinDocSelect").value;
      const doc = doctors.find(d => String(d.id) === String(docId));
      const patientName = document.getElementById("walkinNameInput").value.trim();
      const patientPhone = document.getElementById("walkinPhoneInput").value.trim() || "حضور مباشر";
      const status = document.getElementById("walkinStatusSelect").value;
      if (!doc || !patientName) return;

      const todayStr = new Date().toISOString().split("T")[0];
      const ticketNum = `#WK-${Math.floor(100 + Math.random() * 900)}`;
      const appt = {
        id: Date.now(),
        ticketNum,
        doctorName: doc.name,
        specialty: doc.specialty,
        patientName,
        patientPhone,
        visitDate: todayStr,
        period: "حضور مباشر (Walk-in)",
        fee: Number(doc.fee || 0),
        notes: "مسجل من الاستقبال مباشرة",
        status
      };
      appointments.unshift(appt);
      walkinForm.reset();
      renderAppointments();
      if (window.ClinicCloud) await window.ClinicCloud.saveAppointment(appt);
      alert(`✓ تم تسجيل الحضور المباشر (${ticketNum}) للمراجع ${patientName}.`);
    });
  }

  function renderSettingsUI() {
    const chk = document.getElementById("enforceHoursCheck");
    const op = document.getElementById("openTimeInput");
    const cl = document.getElementById("closeTimeInput");
    if (chk) chk.checked = Boolean(settings.enforceHours);
    if (op) op.value = settings.openTime || "08:00";
    if (cl) cl.value = settings.closeTime || "21:00";
  }

  const saveHoursBtn = document.getElementById("saveHoursBtn");
  if (saveHoursBtn) {
    saveHoursBtn.addEventListener("click", async () => {
      settings = {
        enforceHours: document.getElementById("enforceHoursCheck").checked,
        openTime: document.getElementById("openTimeInput").value || "08:00",
        closeTime: document.getElementById("closeTimeInput").value || "21:00"
      };
      if (window.ClinicCloud) {
        const res = await window.ClinicCloud.saveSettings(settings);
        if (!res.ok) { alert("تعذر الحفظ السحابي: " + res.error); return; }
      }
      alert("✓ تم حفظ ساعات استقبال الطلبات بنجاح.");
    });
  }

  // 1. المواعيد
  function getApptFee(a) {
    if (a.fee && Number(a.fee) > 0) return Number(a.fee);
    const matched = doctors.find(d => d.name === a.doctorName);
    return matched ? Number(matched.fee || 0) : 0;
  }

  function renderAppointments() {
    const el = document.getElementById("adminApptsList");
    const visible = activeDateFilter
      ? appointments.filter(a => a.visitDate === activeDateFilter)
      : appointments;

    const doneList = visible.filter(a => a.status === "تم الكشف");
    const totalRevenue = doneList.reduce((s, a) => s + getApptFee(a), 0);

    document.getElementById("kpiTotalAppts").textContent = visible.length;
    document.getElementById("kpiWaitingAppts").textContent = visible.filter(a => a.status === "بانتظار الدخول").length;
    document.getElementById("kpiDoneAppts").textContent = doneList.length;
    document.getElementById("kpiRevenueAppts").textContent = `${totalRevenue.toLocaleString()} ${currency}`;

    if (!visible.length) {
      el.innerHTML = `<p style="color:var(--muted); font-size:13px;">لا توجد مواعيد مسجلة ${activeDateFilter ? "لهذا التاريخ" : "بعد"}.</p>`;
      return;
    }

    el.innerHTML = visible.map(a => {
      const cleanPhone = (a.patientPhone || "").replace(/[^0-9]/g, "");
      const waConfirmMsg = `مرحباً ${a.patientName}، تم تأكيد موعدك (${a.ticketNum}) مع ${a.doctorName} بتاريخ ${a.visitDate} (${a.period}) في ${CFG.clinicName}.`;
      return `
        <div class="admin-row">
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <div>
              <strong style="color:var(--primary-dark);">${a.ticketNum} • ${a.patientName}</strong>
              <span style="color:var(--muted); font-size:13px;">(${a.patientPhone})</span>
              <div style="font-size:13px; color:var(--teal); font-weight:700;">${a.doctorName} — ${a.visitDate} (${a.period})</div>
              ${a.notes ? `<small style="color:var(--muted);">ملاحظات: ${a.notes}</small>` : ""}
            </div>
            <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
              ${cleanPhone ? `<a href="https://api.whatsapp.com/send?phone=${cleanPhone.startsWith("967") ? cleanPhone : "967" + cleanPhone}&text=${encodeURIComponent(waConfirmMsg)}" target="_blank" class="btn-wa-sm">📲 تذكير واتساب</a>` : ""}
              <select class="form-input" style="width:auto; margin:0; padding:6px 10px; font-size:12.5px;" onchange="changeApptStatus(${a.id}, this.value)">
                <option value="بانتظار الدخول" ${a.status === "بانتظار الدخول" ? "selected" : ""}>🟡 بانتظار الدخول</option>
                <option value="في العيادة" ${a.status === "في العيادة" ? "selected" : ""}>🔵 في العيادة</option>
                <option value="تم الكشف" ${a.status === "تم الكشف" ? "selected" : ""}>🟢 تم الكشف</option>
                <option value="ملغي" ${a.status === "ملغي" ? "selected" : ""}>🔴 ملغي</option>
              </select>
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  window.changeApptStatus = async function (id, status) {
    const target = appointments.find(a => a.id === id);
    if (target) target.status = status;
    renderAppointments();
    if (window.ClinicCloud) await window.ClinicCloud.updateAppointmentStatus(id, status);
  };

  document.getElementById("refreshApptsBtn").addEventListener("click", async () => {
    if (window.ClinicCloud) {
      appointments = await window.ClinicCloud.fetchAppointments();
      renderAppointments();
    }
  });

  const printDayBtn = document.getElementById("printDayReportBtn");
  if (printDayBtn) {
    printDayBtn.addEventListener("click", () => {
      const visible = activeDateFilter
        ? appointments.filter(a => a.visitDate === activeDateFilter)
        : appointments;
      const doneList = visible.filter(a => a.status === "تم الكشف");
      const totalRevenue = doneList.reduce((s, a) => s + getApptFee(a), 0);
      const reportTitle = activeDateFilter ? `تقرير وجرد يوم ${activeDateFilter}` : "تقرير جميع المواعيد";

      const rowsHtml = visible.map((a, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${a.ticketNum}</td>
          <td>${a.patientName}</td>
          <td>${a.doctorName}</td>
          <td>${a.visitDate}</td>
          <td>${a.status}</td>
          <td>${getApptFee(a).toLocaleString()} ${currency}</td>
        </tr>
      `).join("");

      const win = window.open("", "_blank");
      if (!win) { alert("يرجى السماح بالنوافذ المنبثقة لطباعة التقرير."); return; }
      win.document.write(`
        <!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8">
        <title>${reportTitle} — ${CFG.clinicName}</title>
        <style>
          body { font-family: Tahoma, Arial, sans-serif; padding: 24px; color: #0f172a; }
          h2 { margin-bottom: 4px; } p { color: #475569; margin-bottom: 16px; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: right; font-size: 13px; }
          th { background: #f1f5f9; }
          .summary { margin-top: 18px; padding: 12px; background: #f8fafc; border: 1px solid #cbd5e1; font-weight: bold; }
        </style></head><body>
          <h2>${CFG.clinicName}</h2>
          <p>${reportTitle}</p>
          <table>
            <thead><tr><th>#</th><th>التذكرة</th><th>المراجع</th><th>الطبيب</th><th>التاريخ</th><th>الحالة</th><th>الكشفية</th></tr></thead>
            <tbody>${rowsHtml || "<tr><td colspan='7'>لا توجد مواعيد</td></tr>"}</tbody>
          </table>
          <div class="summary">
            إجمالي المواعيد: ${visible.length} | تم الكشف: ${doneList.length} | إجمالي دخل الكشفيات (تم الكشف): ${totalRevenue.toLocaleString()} ${currency}
          </div>
          <script>window.onload = function(){ window.print(); };</script>
        </body></html>
      `);
      win.document.close();
    });
  }

  // 2. نتائج المختبر
  function renderLabs() {
    const el = document.getElementById("adminLabsList");
    el.innerHTML = labs.map(l => `
      <div class="admin-row" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div>
          <strong style="color:var(--primary-dark);">${l.code}</strong>
          <span style="font-weight:700;">(${l.patientInitials})</span> — ${l.testType}
          <small style="display:block; color:var(--muted);">${l.note}</small>
        </div>
        <span class="status-pill ${l.status.includes("جاهز") ? "on" : "off"}">${l.status}</span>
      </div>
    `).join("");
  }

  document.getElementById("labForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = document.getElementById("labCodeNew").value.trim().toUpperCase();
    const lab = {
      code,
      patientInitials: document.getElementById("labInitialsNew").value.trim(),
      testType: document.getElementById("labTypeNew").value.trim(),
      status: document.getElementById("labStatusNew").value,
      note: document.getElementById("labNoteNew").value.trim()
    };
    const idx = labs.findIndex(x => x.code.toUpperCase() === code);
    if (idx !== -1) labs[idx] = lab;
    else labs.unshift(lab);

    e.target.reset();
    renderLabs();
    if (window.ClinicCloud) await window.ClinicCloud.upsertLabResult(lab, labs);
    alert(`✓ تم حفظ حالة التحليل ${code}`);
  });

  // 3. الأطباء، الفترات، والإجازات
  function renderDoctorsAdmin() {
    const el = document.getElementById("adminDoctorsList");
    el.innerHTML = doctors.map(d => {
      const avail = d.availableToday !== false;
      const shiftSummary = [d.shift1 ? `صباحية: ${d.shift1}` : "", d.shift2 ? `مسائية: ${d.shift2}` : ""].filter(Boolean).join(" | ");
      return `
        <div class="admin-row">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px;">
            <div>
              <strong>${d.name}</strong>
              <small style="display:block; color:var(--teal);">${d.specialty} • ${Number(d.fee).toLocaleString()} ${currency}</small>
              <small style="display:block; color:var(--muted);">${d.workDays || ""} ${shiftSummary ? `(${shiftSummary})` : ""}</small>
              <small style="color:var(--muted);">الحد اليومي: <input type="number" min="0" value="${Number(d.dailyLimit ?? 15)}" style="width:60px; padding:2px 6px; border:1px solid var(--border); border-radius:6px; font-family:inherit;" onchange="updateDocLimit(${d.id}, this.value)"> (0 = مفتوح)</small>
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="status-pill ${avail ? "on" : "off"}" style="border:none; cursor:pointer;" onclick="toggleDocAvail(${d.id})">
                ${avail ? "✅ متاح اليوم" : "⛔ غائب اليوم"}
              </button>
              <button type="button" class="btn-del-sm" onclick="deleteDoc(${d.id})">🗑️ حذف</button>
            </div>
          </div>

          <div style="margin-top:8px; padding-top:8px; border-top:1px dashed var(--border); display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
            <small style="color:var(--muted); font-weight:700;">إجازة من:</small>
            <input type="date" id="leaveStart_${d.id}" value="${d.leaveStart || ""}" style="padding:4px 6px; border:1px solid var(--border); border-radius:6px; font-family:inherit; font-size:12px;">
            <small style="color:var(--muted); font-weight:700;">إلى:</small>
            <input type="date" id="leaveEnd_${d.id}" value="${d.leaveEnd || ""}" style="padding:4px 6px; border:1px solid var(--border); border-radius:6px; font-family:inherit; font-size:12px;">
            <button type="button" class="btn-primary" style="padding:4px 10px; font-size:12px;" onclick="saveDocLeave(${d.id})">حفظ الإجازة</button>
            ${(d.leaveStart && d.leaveEnd) ? `<button type="button" class="btn-del-sm" onclick="clearDocLeave(${d.id})">إلغاء الإجازة</button>` : ""}
          </div>
        </div>
      `;
    }).join("");
  }

  function showAffectedPatients(doc, start, end) {
    const box = document.getElementById("affectedPatientsBox");
    if (!box) return;
    const affected = appointments.filter(a =>
      a.doctorName === doc.name &&
      a.status !== "ملغي" &&
      a.status !== "تم الكشف" &&
      a.visitDate >= start &&
      a.visitDate <= end
    );
    if (!affected.length) {
      box.style.display = "block";
      box.innerHTML = `<strong style="color:var(--green);">✓ تم حفظ إجازة ${doc.name} (${start} إلى ${end}) — لا توجد حجوزات متأثرة مسجلة خلال هذه الأيام.</strong>`;
      return;
    }
    box.style.display = "block";
    box.innerHTML = `
      <strong style="color:var(--red); display:block; margin-bottom:8px;">⚠️ تنبيه: يوجد (${affected.length}) مراجع لديهم حجوزات خلال إجازة ${doc.name}:</strong>
      ${affected.map(a => {
        const cleanPhone = (a.patientPhone || "").replace(/[^0-9]/g, "");
        const msg = `مرحباً ${a.patientName}، نعتذر لك، ${doc.name} سيكون في إجازة بتاريخ ${a.visitDate}؛ يرجى التواصل معنا لتأجيل موعدك (${a.ticketNum}) أو تحويله لطبيب آخر في ${CFG.clinicName}.`;
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; padding:6px 0; border-top:1px dashed rgba(220,38,38,0.2);">
            <span style="font-size:13px;"><strong>${a.patientName}</strong> — ${a.visitDate} (${a.ticketNum})</span>
            ${cleanPhone ? `<a href="https://api.whatsapp.com/send?phone=${cleanPhone.startsWith("967") ? cleanPhone : "967" + cleanPhone}&text=${encodeURIComponent(msg)}" target="_blank" class="btn-wa-sm">📲 إشعار اعتذار وتأجيل</a>` : ""}
          </div>
        `;
      }).join("")}
    `;
  }

  window.saveDocLeave = async function (id) {
    const d = doctors.find(x => x.id === id);
    if (!d) return;
    const start = document.getElementById(`leaveStart_${id}`).value;
    const end = document.getElementById(`leaveEnd_${id}`).value;
    if (!start || !end || end < start) {
      alert("حدد تاريخ بداية ونهاية الإجازة بشكل صحيح.");
      return;
    }
    d.leaveStart = start;
    d.leaveEnd = end;
    renderDoctorsAdmin();
    if (window.ClinicCloud) await window.ClinicCloud.upsertDoctor(d, doctors);
    showAffectedPatients(d, start, end);
  };

  window.clearDocLeave = async function (id) {
    const d = doctors.find(x => x.id === id);
    if (!d) return;
    d.leaveStart = "";
    d.leaveEnd = "";
    renderDoctorsAdmin();
    const box = document.getElementById("affectedPatientsBox");
    if (box) box.style.display = "none";
    if (window.ClinicCloud) await window.ClinicCloud.upsertDoctor(d, doctors);
  };

  window.updateDocLimit = async function (id, newLimit) {
    const d = doctors.find(x => x.id === id);
    if (!d) return;
    d.dailyLimit = Math.max(0, Number(newLimit || 0));
    if (window.ClinicCloud) await window.ClinicCloud.upsertDoctor(d, doctors);
  };

  window.toggleDocAvail = async function (id) {
    const d = doctors.find(x => x.id === id);
    if (!d) return;
    d.availableToday = d.availableToday === false ? true : false;
    renderDoctorsAdmin();
    if (window.ClinicCloud) await window.ClinicCloud.upsertDoctor(d, doctors);
  };

  window.deleteDoc = async function (id) {
    if (!confirm("حذف هذا الطبيب؟")) return;
    doctors = doctors.filter(x => x.id !== id);
    renderDoctorsAdmin();
    if (window.ClinicCloud) await window.ClinicCloud.deleteDoctor(id, doctors);
  };

  document.getElementById("doctorForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const doc = {
      id: Date.now(),
      name: document.getElementById("docNameNew").value.trim(),
      specialty: document.getElementById("docSpecNew").value.trim(),
      workDays: document.getElementById("docDaysNew").value.trim(),
      shift1: document.getElementById("docShift1New").value.trim(),
      shift2: document.getElementById("docShift2New").value.trim(),
      fee: Number(document.getElementById("docFeeNew").value),
      slotMinutes: Number(document.getElementById("docSlotMinsNew").value || 0),
      dailyLimit: Number(document.getElementById("docLimitNew").value || 15),
      availableToday: true,
      leaveStart: "",
      leaveEnd: ""
    };
    doctors.push(doc);
    e.target.reset();
    renderDoctorsAdmin();
    if (window.ClinicCloud) await window.ClinicCloud.upsertDoctor(doc, doctors);
  });

  // 4. QR
  const qrUrlInput = document.getElementById("qrBaseUrl");
  qrUrlInput.value = window.location.href.replace(/\/[^\/]*(\?.*)?$/, "/index.html");
  function generateQR() {
    const box = document.getElementById("qrPreviewBox");
    document.getElementById("qrCardTitle").textContent = CFG.clinicName;
    box.innerHTML = "";
    if (typeof QRCode !== "undefined") {
      new QRCode(box, { text: qrUrlInput.value.trim() || "https://example.com", width: 155, height: 155, colorDark: "#0f172a", colorLight: "#ffffff" });
    }
  }
  document.getElementById("generateQrBtn").addEventListener("click", generateQR);
  document.getElementById("printQrBtn").addEventListener("click", () => window.print());
});