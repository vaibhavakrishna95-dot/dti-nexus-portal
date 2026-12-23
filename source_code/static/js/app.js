/**
 * DTI Nexus Frontend Controller
 * Connects all sections to Flask + SQLite + Document Store + Java/Python analytics,
 * plus interactive CGPA converter, company eligibility checker, and interest branch finder.
 */
(() => {
  const state = {
    data: null,
    activeStudentId: null,
    activeStudentCgpa: 0,
    newsFilter: "ALL",
    examQuestions: [],
    examTimerId: null,
    examSeconds: 0,
    marksTab: "report-view",
    coursesTab: "registered-view",
    catalogMode: "unique",
    calcComponents: [],
    activeCourseId: null,
  };

  const MODULE_CARDS = [
    { id: "sec-courses", title: "Courses", desc: "Registered semester courses and 115-course catalog" },
    { id: "sec-marks", title: "Marks", desc: "Consolidated marks reports, component calculator, and SEM1 cohort" },
    { id: "sec-cgpa", title: "CGPA & Grade Statement", desc: "10-student semester grade statements, downloads, and grade ledger" },
    { id: "sec-companies", title: "Companies & Pay", desc: "CGPA & backlog eligibility check plus fresher salary tiers" },
    { id: "sec-exam", title: "IA & Mock Exams", desc: "Timed technical MCQs with instant review and attempt history" },
    { id: "sec-branch-select", title: "Branch Finder", desc: "Interest-based branch match and alternatives to regular B.E." },
    { id: "sec-branch-idea", title: "Branches & Bio Fields", desc: "Core subjects, everyday tools, and biology-background engineering" },
    { id: "sec-roadmap", title: "4-Yr Roadmap", desc: "Semester-by-semester plan and CSE interview must-revise topics" },
    { id: "sec-learning", title: "Free Learning", desc: "NPTEL, freeCodeCamp, CS50, LeetCode, and top YouTube channels" },
    { id: "sec-certifications", title: "Certificates", desc: "Semester 1–8 certificate plan and personal progress tracker" },
    { id: "sec-hackathon", title: "Hackathons", desc: "SIH, Devfolio, Unstop, and 24-hour MVP pitch blueprints" },
    { id: "sec-projects", title: "Projects", desc: "Beginner to capstone project log with stack and outcomes" },
    { id: "sec-interviews", title: "Interviews", desc: "Round-by-round placement guide and one-page resume checklist" },
    { id: "sec-higher", title: "Higher Studies", desc: "GATE, MS abroad, MBA, PhD, plus fixes for low CGPA or gaps" },
    { id: "sec-news", title: "News & Events", desc: "Campus alerts, exam notices, and official portal links" },
    { id: "sec-future", title: "Future Scope", desc: "Long-term demand across AI, Cloud, VLSI, Security, and Robotics" },
  ];

  const INTEREST_MAP = {
    coding: {
      best: "CSE, IT, AI & Data Science, Cyber Security",
      note: "Most jobs and highest pay, high competition.",
      alt: "BCA/MCA, B.Sc Computer Science, diploma then lateral entry",
    },
    electronics: {
      best: "ECE, Electronics & Instrumentation, VLSI / Embedded",
      note: "Balances hardware circuits, firmware, and software options.",
      alt: "B.Sc Electronics, Diploma in ECE + lateral entry",
    },
    machines: {
      best: "Mechanical, Mechatronics, Automobile, Aerospace",
      note: "Solid core manufacturing, CAD/FEA, and EV/robotics pathways.",
      alt: "Diploma in Mechanical/Tool & Die, CAD/CAM specialist tracks",
    },
    buildings: {
      best: "Civil Engineering, Structural, Smart Infrastructure",
      note: "Strong PSU/government exam scope (GATE, SSC-JE) and BIM roles.",
      alt: "B.Arch, Diploma in Civil + AutoCAD/Revit BIM certification",
    },
    biology: {
      best: "Biotechnology, Biomedical Engineering, Bioinformatics",
      note: "Pharma R&D, medical devices, genomics, and healthcare data.",
      alt: "B.Sc Biotech/Microbiology + M.Sc, B.Pharm",
    },
    chemistry: {
      best: "Chemical Engineering, Materials Science, Polymer Tech",
      note: "Process industries, batteries/semiconductors, energy and pharma.",
      alt: "B.Sc Chemistry / Industrial Chemistry + M.Sc",
    },
    maths: {
      best: "AI & Data Science, Mathematics & Computing, CSE",
      note: "Ideal for ML, quantitative analytics, cryptography, and research.",
      alt: "B.Sc Statistics / Mathematics + M.Sc Data Science",
    },
  };

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(message) {
    const box = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  async function api(url, options = {}) {
    const resp = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    if (resp.status === 401) {
      window.location.href = "/login";
      throw new Error("Authentication required");
    }
    const json = await resp.json();
    if (!resp.ok || json.ok === false) {
      throw new Error(json.error || `Request failed (${resp.status})`);
    }
    return json;
  }

  function switchSection(sectionId) {
    document.querySelectorAll(".panel-section").forEach((s) => s.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    const target = document.getElementById(sectionId);
    const nav = document.querySelector(`.nav-btn[data-section="${sectionId}"]`);
    if (target) target.classList.add("active");
    if (nav) {
      nav.classList.add("active");
      nav.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function init() {
    bindNavigation();
    bindForms();
    bindVideoTools();
    try {
      const res = await api("/api/bootstrap");
      state.data = res.data;
      if (state.data.students.length > 0) {
        state.activeStudentId = state.data.students[0].id;
      }
      renderAll();
      if (state.activeStudentId) {
        await loadStudentCgpa(state.activeStudentId);
      }
      await runBranchWizard();
    } catch (err) {
      toast(`Failed to load portal data: ${err.message}`);
    }
  }

  function bindNavigation() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.dataset.section));
    });
    document.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => switchSection(btn.dataset.jump));
    });
  }

  function renderAll() {
    renderTelemetry();
    renderOverview();
    renderCoursesModule();
    renderMarksPortal();
    initGradeStatementModule();
    renderFlashNews();
    renderFutureScope();
    renderBranchIdeas();
    renderRoadmap();
    renderLearningApps();
    renderStudentSelectors();
    renderExamAttempts();
    renderHackathons();
    renderProjects();
    renderCertifications();
    renderCompanies();
    renderInterviewLevels();
    renderHigherStudies();
  }

  function renderTelemetry() {
    const sys = state.data.system;
    document.getElementById("sql-pill").textContent = `SQLite ${sys.sql.version} (${sys.sql.counts.students} students)`;
    document.getElementById("doc-pill").textContent = `DocStore: ${sys.docstore.total_documents} docs`;
    document.getElementById("java-pill").textContent = sys.java.java_service_online
      ? "Java 21 Online"
      : "Python + Java Ready";
  }

  function renderOverview() {
    const d = state.data;
    document.getElementById("overview-metrics").innerHTML = `
      <div class="metric-box"><div class="metric-val">${d.system.sql.counts.students}</div><div class="metric-lbl">Registered Students</div></div>
      <div class="metric-box"><div class="metric-val">${d.system.sql.counts.subjects}</div><div class="metric-lbl">Tracked Subjects</div></div>
      <div class="metric-box"><div class="metric-val">${d.system.sql.counts.exam_questions}</div><div class="metric-lbl">Mock Exam MCQs</div></div>
      <div class="metric-box"><div class="metric-val">${d.system.docstore.total_documents}</div><div class="metric-lbl">Saved Guides &amp; Notes</div></div>
    `;

    const grid = document.getElementById("overview-module-grid");
    grid.innerHTML = MODULE_CARDS.map(
      (m) => `
      <div class="surface-card interactive" data-jump-card="${m.id}">
        <h3>${esc(m.title)}</h3>
        <p class="muted">${esc(m.desc)}</p>
      </div>`
    ).join("");

    grid.querySelectorAll("[data-jump-card]").forEach((card) => {
      card.addEventListener("click", () => switchSection(card.dataset.jumpCard));
    });
  }

  // --- Video Interactive Tools ---
  function bindVideoTools() {
    // 1. CGPA -> Percentage converter
    const cgpaIn = document.getElementById("pct-cgpa-input");
    const formulaSel = document.getElementById("pct-formula-select");
    const convertBtn = document.getElementById("convert-pct-btn");
    const pctOut = document.getElementById("pct-result");

    function updatePct() {
      const c = Math.max(0, Math.min(10, parseFloat(cgpaIn.value) || 0));
      const mode = formulaSel.value;
      let pct = 0;
      if (mode === "9.5") pct = c * 9.5;
      else if (mode === "vtu") pct = Math.max(0, (c - 0.75) * 10);
      else if (mode === "10") pct = c * 10;
      else if (mode === "mumbai") pct = c > 0 ? 7.1 * c + 11 : 0;
      pct = Math.min(100, Math.max(0, pct));
      pctOut.textContent = `${pct.toFixed(2)}%`;
    }

    if (convertBtn && cgpaIn && formulaSel) {
      convertBtn.addEventListener("click", updatePct);
      cgpaIn.addEventListener("input", updatePct);
      formulaSel.addEventListener("change", updatePct);
    }

    // 2. Company eligibility checker
    const eligBtn = document.getElementById("check-elig-btn");
    if (eligBtn) {
      eligBtn.addEventListener("click", evaluateEligibility);
    }

    // 3. Quick Interest Branch Finder
    const interestSel = document.getElementById("quick-interest-select");
    const interestOut = document.getElementById("quick-interest-result");
    if (interestSel && interestOut) {
      interestSel.addEventListener("change", () => {
        const key = interestSel.value;
        const info = INTEREST_MAP[key];
        if (!info) {
          interestOut.innerHTML = "";
          return;
        }
        interestOut.innerHTML = `
          <div class="branch-fit-box">
            <p><strong>Best-fit branches:</strong> ${esc(info.best)}</p>
            <p class="muted mt-8">${esc(info.note)}</p>
            <p class="form-hint mt-8"><strong>Alternatives:</strong> ${esc(info.alt)}</p>
          </div>`;
      });
    }

    // 4. Relative vs Absolute Grade Explorer in CGPA module
    ["rel-exp-score", "rel-exp-mean", "rel-exp-std"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", updateRelativeExplorer);
    });
    updateRelativeExplorer();
  }

  function updateRelativeExplorer() {
    const sEl = document.getElementById("rel-exp-score");
    const mEl = document.getElementById("rel-exp-mean");
    const sdEl = document.getElementById("rel-exp-std");
    const out = document.getElementById("rel-exp-output");
    if (!sEl || !mEl || !sdEl || !out) return;

    const score = Math.max(0, Math.min(100, parseFloat(sEl.value) || 0));
    const mean = parseFloat(mEl.value) || 72;
    const std = Math.max(1, parseFloat(sdEl.value) || 10);
    const z = (score - mean) / std;

    const absBand = [
      [90, "O", 10],
      [80, "A+", 9],
      [70, "A", 8],
      [60, "B+", 7],
      [55, "B", 6],
      [50, "C", 5],
      [40, "P", 4],
      [0, "F", 0],
    ].find(([t]) => score >= t);

    let relGrade = "P";
    let relPts = 4;
    if (score < 40) { relGrade = "F"; relPts = 0; }
    else if (z >= 1.5) { relGrade = "O"; relPts = 10; }
    else if (z >= 0.8) { relGrade = "A+"; relPts = 9; }
    else if (z >= 0.2) { relGrade = "A"; relPts = 8; }
    else if (z >= -0.4) { relGrade = "B+"; relPts = 7; }
    else if (z >= -1.0) { relGrade = "B"; relPts = 6; }
    else if (z >= -1.5) { relGrade = "C"; relPts = 5; }

    out.innerHTML = `
      <div class="rel-compare-box">
        <div class="rel-compare-card">
          <div class="muted">Absolute Grade</div>
          <div style="font-size:1.15rem; font-weight:700; margin-top:2px;">${absBand[1]} <span class="mono-accent">(${absBand[2]} pts)</span></div>
          <div class="form-hint">Fixed 10-point score band</div>
        </div>
        <div class="rel-compare-card">
          <div class="muted">Relative Grade (z = ${z >= 0 ? "+" : ""}${z.toFixed(2)})</div>
          <div style="font-size:1.15rem; font-weight:700; margin-top:2px;">${relGrade} <span class="mono-accent">(${relPts} pts)</span></div>
          <div class="form-hint">&mu;=${mean.toFixed(1)}, &sigma;=${std.toFixed(1)}</div>
        </div>
      </div>`;
  }

  function renderCoursesModule() {
    const mp = state.data.marks_portal;
    const cat = state.data.course_catalog;
    if (!mp || !cat) return;

    const prof = mp.student_profile;
    const profEl = document.getElementById("portal-student-profile");
    if (profEl && prof) {
      profEl.innerHTML = `
        <div><span class="muted">Enrollment #</span><strong class="mono-accent">${esc(prof.enrollment_no)}</strong></div>
        <div><span class="muted">Student Name</span><strong>${esc(prof.name)}</strong></div>
        <div><span class="muted">School</span><strong>${esc(prof.school)}</strong></div>
        <div><span class="muted">Program</span><strong>${esc(prof.program)}</strong></div>
        <div><span class="muted">Year Admitted</span><strong class="mono-num">${esc(prof.year_admitted)}</strong></div>
      `;
    }

    document.querySelectorAll("[data-courses-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchCoursesTab(btn.dataset.coursesTab));
    });

    const semSel = document.getElementById("portal-semester-select");
    const semKeys = Object.keys(mp.semesters || {});
    if (semSel && semKeys.length > 0) {
      semSel.innerHTML = semKeys.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("");
      semSel.addEventListener("change", () => renderRegisteredCourses(semSel.value));
      renderRegisteredCourses(semSel.value);
    }

    initCourseCatalog();
  }

  function switchCoursesTab(tabId) {
    state.coursesTab = tabId;
    document.querySelectorAll("[data-courses-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.coursesTab === tabId);
    });
    document.querySelectorAll(".courses-tab-pane").forEach((p) => {
      const match = p.id === `courses-tab-${tabId}`;
      p.classList.toggle("hidden", !match);
      p.classList.toggle("active", match);
    });
  }

  // --- 7C. Marks Module (Separate) ---
  function renderMarksPortal() {
    const mp = state.data.marks_portal;
    if (!mp) return;

    document.querySelectorAll("[data-marks-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchMarksTab(btn.dataset.marksTab));
    });

    const allCourses = Object.entries(mp.semesters || {}).flatMap(([sem, list]) =>
      list.map((c) => ({ ...c, _sem: sem }))
    );
    const picker = document.getElementById("marks-course-picker");
    if (picker && allCourses.length > 0) {
      picker.innerHTML = allCourses
        .map((c) => `<option value="${esc(c.id)}">${esc(c._sem)} &middot; ${esc(c.code)} (${esc(c.slot)}) &mdash; ${esc(c.title)}</option>`)
        .join("");
      picker.addEventListener("change", () => {
        const chosen = allCourses.find((item) => item.id === picker.value);
        if (chosen) openConsolidatedReport(chosen, false);
      });
      const defaultCourse = allCourses.find((c) => c.id === "cse1035-theory") || allCourses[0];
      picker.value = defaultCourse.id;
      openConsolidatedReport(defaultCourse, false);
    }

    initMarksCalculator();
    renderSem1Benchmark();
  }

  function switchMarksTab(tabId) {
    state.marksTab = tabId;
    document.querySelectorAll("[data-marks-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.marksTab === tabId);
    });
    document.querySelectorAll(".marks-tab-pane").forEach((p) => {
      const match = p.id === `marks-tab-${tabId}`;
      p.classList.toggle("hidden", !match);
      p.classList.toggle("active", match);
    });
  }

  function renderRegisteredCourses(semesterName) {
    const mp = state.data.marks_portal;
    const list = (mp.semesters || {})[semesterName] || [];
    const panel = document.getElementById("registered-courses-panel");
    if (!panel) return;

    panel.innerHTML = `
      <div class="toolbar-row" style="margin-bottom:10px;">
        <h4>${esc(semesterName)}</h4>
        <span class="chip">${list.length} Courses</span>
      </div>
      <div class="reg-course-list">
        ${list
          .map(
            (c) => `
          <div class="reg-course-row">
            <div>
              <div><strong class="mono-accent">${esc(c.code)}</strong> &mdash; <strong>${esc(c.title)}</strong></div>
              <div class="reg-course-meta">${esc(c.slot)} | ${esc(c.room)} | ${esc(c.faculty)} &middot; <span class="chip">${esc(c.course_type)}</span> <span class="chip chip-blue">${esc(c.grading_type)}</span></div>
            </div>
            <div style="display:flex; gap:8px; align-items:center;">
              <button type="button" class="btn-primary btn-sm" data-view-course="${esc(c.id)}">View Marks</button>
            </div>
          </div>`
          )
          .join("")}
      </div>`;

    panel.querySelectorAll("[data-view-course]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const course = list.find((item) => item.id === btn.dataset.viewCourse);
        if (course) openConsolidatedReport(course, true);
      });
    });
  }

  function openConsolidatedReport(course, jumpToMarks = true) {
    const panel = document.getElementById("consolidated-report-panel");
    const picker = document.getElementById("marks-course-picker");
    if (!panel) return;

    if (picker) picker.value = course.id;
    const rep = course.report;
    if (jumpToMarks) {
      switchSection("sec-marks");
      switchMarksTab("report-view");
    }

    panel.innerHTML = `
      <div class="toolbar-row mb-12">
        <h3>Consolidated Marks &amp; Grade Report</h3>
        <button type="button" class="btn-primary btn-sm" id="edit-in-calc-btn">Open in Calculator</button>
      </div>

      <div class="report-banner-header">
        <p style="font-size:0.84rem;">
          <strong>Course:</strong> ${esc(course.code)} &mdash; ${esc(course.title)} |
          <strong>Slot:</strong> ${esc(course.slot)} |
          <strong>Faculty:</strong> ${esc(course.faculty)} |
          <strong>Type:</strong> ${esc(course.course_type)} |
          <strong>Grading Type:</strong> ${esc(course.grading_type)}
        </p>
      </div>

      <div class="table-wrap mb-16">
        <table class="data-table">
          <thead>
            <tr>
              <th>Component</th>
              <th>Actual</th>
              <th>Converted</th>
              <th>Weightage / Max</th>
            </tr>
          </thead>
          <tbody>
            ${rep.components
              .map(
                (comp) => `
              <tr>
                <td><strong>${esc(comp.name)}</strong></td>
                <td class="mono-num">${comp.actual}</td>
                <td class="mono-accent">${Number(comp.converted).toFixed(2)}</td>
                <td class="mono-num">${comp.weightage}</td>
              </tr>`
              )
              .join("")}
            <tr class="grand-total-row">
              <td>GRAND TOTAL</td>
              <td>&mdash;</td>
              <td class="mono-num" style="font-size:1.05rem;">${Number(rep.grand_total).toFixed(2)}</td>
              <td class="mono-num">100</td>
            </tr>
            <tr class="grade-summary-row">
              <td>GRADE</td>
              <td colspan="3">
                <span class="chip chip-blue">${rep.is_partial ? "[—]" : `${esc(rep.active_grade)} (${rep.active_grade_point})`}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <h4 style="margin-bottom:8px;">${esc(course.code)} &mdash; ${esc(course.title)} (${esc(course.slot)})</h4>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Component</th>
              <th>Marks Obtained</th>
              <th>Max Marks</th>
              <th>Percentage</th>
            </tr>
          </thead>
          <tbody>
            ${rep.components
              .map(
                (comp) => `
              <tr>
                <td>${esc(comp.name)}</td>
                <td class="mono-num">${Number(comp.actual).toFixed(2)}</td>
                <td class="mono-num">${comp.max_marks}</td>
                <td class="mono-accent">${Number(comp.percentage).toFixed(1)}%</td>
              </tr>`
              )
              .join("")}
            <tr class="grand-total-row">
              <td>Total</td>
              <td class="mono-num">${Number(rep.actual_total).toFixed(2)}</td>
              <td class="mono-num">${rep.max_total}</td>
              <td class="mono-accent">${Number(rep.overall_raw_percentage).toFixed(1)}%</td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    document.getElementById("edit-in-calc-btn").addEventListener("click", () => {
      loadComponentsIntoCalculator(course.components, course.grading_type, course.credits, course.scheme);
      switchMarksTab("calculator-view");
    });
  }

  function initMarksCalculator() {
    const mp = state.data.marks_portal;
    const schemeSel = document.getElementById("calc-scheme-select");
    const addBtn = document.getElementById("add-comp-row-btn");
    const runBtn = document.getElementById("run-marks-calc-btn");
    const videoBtn = document.getElementById("load-video-example-btn");
    const gradingSel = document.getElementById("calc-grading-type");
    if (!mp || !schemeSel) return;

    const schemes = mp.schemes || {};
    schemeSel.innerHTML = Object.entries(schemes)
      .map(([k, v]) => `<option value="${esc(k)}">${esc(v.label)}</option>`)
      .join("");

    schemeSel.addEventListener("change", () => {
      const preset = schemes[schemeSel.value];
      if (preset) {
        state.calcComponents = preset.components.map((c) => ({ ...c }));
        renderCalcComponentRows();
        runMarksCalculation();
      }
    });

    if (addBtn) {
      addBtn.addEventListener("click", () => {
        state.calcComponents.push({ name: `Component ${state.calcComponents.length + 1}`, actual: 40, max_marks: 50, weightage: 20 });
        renderCalcComponentRows();
      });
    }

    if (runBtn) runBtn.addEventListener("click", runMarksCalculation);
    if (gradingSel) gradingSel.addEventListener("change", runMarksCalculation);

    if (videoBtn) {
      videoBtn.addEventListener("click", () => {
        loadComponentsIntoCalculator([{ name: "CA1", actual: 45, max_marks: 50, weightage: 20 }], "Relative", 3, "ug_integrated");
        toast("Loaded video example: CSE1035 CA1 (45/50 -> 18.00/20).");
      });
    }

    const firstScheme = schemes.ug_integrated;
    if (firstScheme) {
      state.calcComponents = firstScheme.components.map((c) => ({ ...c }));
      renderCalcComponentRows();
      runMarksCalculation();
    }
  }

  function loadComponentsIntoCalculator(components, gradingType = "Relative", credits = 3, schemeKey = "") {
    const schemeSel = document.getElementById("calc-scheme-select");
    const gradingSel = document.getElementById("calc-grading-type");
    const creditsIn = document.getElementById("calc-credits-input");
    if (schemeSel && schemeKey && state.data.marks_portal.schemes[schemeKey]) {
      schemeSel.value = schemeKey;
    }
    if (gradingSel) gradingSel.value = gradingType;
    if (creditsIn) creditsIn.value = credits;
    state.calcComponents = components.map((c) => ({ ...c }));
    renderCalcComponentRows();
    runMarksCalculation();
  }

  function renderCalcComponentRows() {
    const tbody = document.getElementById("calc-components-tbody");
    if (!tbody) return;
    tbody.innerHTML = state.calcComponents
      .map((c, idx) => {
        const conv = c.max_marks > 0 ? ((c.actual / c.max_marks) * c.weightage).toFixed(2) : "0.00";
        return `
        <tr>
          <td><input type="text" data-c-idx="${idx}" data-c-field="name" value="${esc(c.name)}" /></td>
          <td><input type="number" step="0.5" min="0" data-c-idx="${idx}" data-c-field="actual" value="${c.actual}" /></td>
          <td><input type="number" step="1" min="1" data-c-idx="${idx}" data-c-field="max_marks" value="${c.max_marks}" /></td>
          <td><input type="number" step="0.5" min="0" data-c-idx="${idx}" data-c-field="weightage" value="${c.weightage}" /></td>
          <td class="mono-accent" id="calc-row-conv-${idx}">${conv}</td>
          <td><button type="button" class="btn-danger-sm" data-c-del="${idx}">Remove</button></td>
        </tr>`;
      })
      .join("");

    tbody.querySelectorAll("input[data-c-idx]").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = Number(inp.dataset.cIdx);
        const field = inp.dataset.cField;
        state.calcComponents[idx][field] = field === "name" ? inp.value : parseFloat(inp.value) || 0;
        const c = state.calcComponents[idx];
        const cell = document.getElementById(`calc-row-conv-${idx}`);
        if (cell) {
          cell.textContent = c.max_marks > 0 ? ((c.actual / c.max_marks) * c.weightage).toFixed(2) : "0.00";
        }
      });
    });

    tbody.querySelectorAll("[data-c-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (state.calcComponents.length <= 1) {
          toast("Keep at least one component.");
          return;
        }
        state.calcComponents.splice(Number(btn.dataset.cDel), 1);
        renderCalcComponentRows();
        runMarksCalculation();
      });
    });
  }

  async function runMarksCalculation() {
    const out = document.getElementById("calc-live-result-body");
    if (!out) return;
    const gradingType = document.getElementById("calc-grading-type")?.value || "Relative";
    const classMean = parseFloat(document.getElementById("calc-mean-input")?.value) || 75;
    const classStd = parseFloat(document.getElementById("calc-std-input")?.value) || 10;
    const credits = parseFloat(document.getElementById("calc-credits-input")?.value) || 3;

    try {
      const res = await api("/api/marks/calculate", {
        method: "POST",
        body: JSON.stringify({
          components: state.calcComponents,
          grading_type: gradingType,
          class_mean: classMean,
          class_std: classStd,
          credits,
        }),
      });
      const r = res.report;
      out.innerHTML = `
        <div class="cgpa-kpi-row">
          <div class="metric-box"><div class="metric-val">${Number(r.grand_total).toFixed(2)}</div><div class="metric-lbl">Grand Total (/100)</div></div>
          <div class="metric-box"><div class="metric-val">${esc(r.active_grade)}</div><div class="metric-lbl">Active (${esc(r.grading_type)})</div></div>
          <div class="metric-box"><div class="metric-val">${esc(r.absolute.grade)}</div><div class="metric-lbl">Absolute (${r.absolute.grade_point})</div></div>
          <div class="metric-box"><div class="metric-val">${esc(r.relative.grade)}</div><div class="metric-lbl">Relative (z=${r.relative.z_score >= 0 ? "+" : ""}${r.relative.z_score})</div></div>
        </div>`;
    } catch (err) {
      out.innerHTML = `<p class="muted" style="color:var(--danger);">${esc(err.message)}</p>`;
    }
  }

  function initCourseCatalog() {
    const cat = state.data.course_catalog;
    if (!cat) return;

    const catSel = document.getElementById("catalog-category-select");
    const dsSel = document.getElementById("catalog-dataset-select");
    const searchIn = document.getElementById("catalog-search-input");

    if (catSel) {
      catSel.innerHTML = `<option value="ALL">All Categories</option>` + (cat.categories || []).map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
      catSel.addEventListener("change", fetchAndRenderCatalog);
    }
    if (dsSel) {
      dsSel.innerHTML = `<option value="ALL">All Datasets</option>` + (cat.datasets || []).map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join("");
      dsSel.addEventListener("change", fetchAndRenderCatalog);
    }
    if (searchIn) {
      searchIn.addEventListener("input", fetchAndRenderCatalog);
    }

    document.querySelectorAll("[data-catalog-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.catalogMode = btn.dataset.catalogMode;
        document.querySelectorAll("[data-catalog-mode]").forEach((b) => b.classList.toggle("active", b === btn));
        renderCatalogTable(state.data.course_catalog);
      });
    });

    renderCatalogTable(cat);
  }

  async function fetchAndRenderCatalog() {
    const q = document.getElementById("catalog-search-input")?.value || "";
    const category = document.getElementById("catalog-category-select")?.value || "ALL";
    const dataset = document.getElementById("catalog-dataset-select")?.value || "ALL";
    const url = `/api/courses?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&dataset=${encodeURIComponent(dataset)}&limit=250`;
    try {
      const res = await api(url);
      state.data.course_catalog = res;
      renderCatalogTable(res);
    } catch (err) {
      toast(`Catalog filter error: ${err.message}`);
    }
  }

  function renderCatalogTable(cat) {
    const wrap = document.getElementById("catalog-table-wrap");
    const stats = document.getElementById("catalog-stats-line");
    if (!wrap || !cat) return;

    if (stats) {
      stats.textContent = `Showing ${state.catalogMode === "unique" ? `${cat.courses.length} of ${cat.matched_unique} unique courses` : `${cat.offerings.length} of ${cat.matched_offerings} faculty/slot offerings`} (Total dataset: ${cat.total_unique} unique courses, ${cat.total_offerings} offerings).`;
    }

    if (state.catalogMode === "unique") {
      wrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr><th>Code</th><th>Course Title</th><th>Category</th><th>L-P-C</th><th>Sample Faculty</th><th>Sample Slots</th><th>Actions</th></tr>
          </thead>
          <tbody>
            ${cat.courses
              .map(
                (c) => `
              <tr>
                <td class="mono-accent">${esc(c.code)}</td>
                <td><strong>${esc(c.title)}</strong></td>
                <td><span class="chip">${esc(c.category)}</span></td>
                <td class="mono-num">${c.l}-${c.p}-${c.c}</td>
                <td>${esc(c.sample_faculty)}</td>
                <td class="mono-num">${esc(c.sample_slots)}</td>
                <td style="white-space:nowrap;">
                  <button type="button" class="btn-ghost btn-sm" data-cat-calc="${esc(c.code)}" data-cat-credits="${c.c || 3}" data-cat-p="${c.p || 0}" data-cat-l="${c.l || 0}">Marks Calc</button>
                  <button type="button" class="btn-secondary btn-sm" data-cat-ledger="${esc(c.code)}" data-cat-title="${esc(c.title)}" data-cat-credits="${c.c || 3}">+ Ledger</button>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } else {
      wrap.innerHTML = `
        <table class="data-table">
          <thead>
            <tr><th>Code</th><th>Course Title</th><th>Category</th><th>L-P-C</th><th>Theory Faculty (Slot)</th><th>Lab Faculty (Slot)</th><th>Source</th></tr>
          </thead>
          <tbody>
            ${cat.offerings
              .map(
                (o) => `
              <tr>
                <td class="mono-accent">${esc(o.code)}</td>
                <td>${esc(o.title)}</td>
                <td><span class="chip">${esc(o.category)}</span></td>
                <td class="mono-num">${o.l}-${o.p}-${o.c}</td>
                <td>${esc(o.theory_faculty)} <span class="mono-accent">(${esc(o.theory_slot)})</span></td>
                <td>${esc(o.lab_faculty)} <span class="mono-accent">(${esc(o.lab_slot)})</span></td>
                <td><span class="chip chip-blue">${esc(o.dataset)}</span></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    }

    wrap.querySelectorAll("[data-cat-calc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const l = Number(btn.dataset.catL);
        const p = Number(btn.dataset.catP);
        const credits = Number(btn.dataset.catCredits) || 3;
        const schemeKey = l === 0 && p > 0 ? "ug_lab" : p === 0 ? "ug_theory" : "ug_integrated";
        const preset = state.data.marks_portal.schemes[schemeKey];
        loadComponentsIntoCalculator(preset.components, "Relative", credits, schemeKey);
        switchSection("sec-marks");
        switchMarksTab("calculator-view");
        toast(`Loaded ${btn.dataset.catCalc}.`);
      });
    });

    wrap.querySelectorAll("[data-cat-ledger]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const form = document.getElementById("add-grade-form");
        if (form) {
          form.subject_code.value = btn.dataset.catLedger;
          form.subject_name.value = btn.dataset.catTitle;
          form.credits.value = btn.dataset.catCredits;
        }
        switchSection("sec-cgpa");
        toast(`Prefilled ${btn.dataset.catLedger} in Grade Ledger.`);
      });
    });
  }

  function renderSem1Benchmark() {
    const sem1 = state.data.marks_portal?.sem1_benchmark;
    const kpiEl = document.getElementById("sem1-avg-kpis");
    const tblEl = document.getElementById("sem1-cohort-table-wrap");
    if (!sem1 || !kpiEl || !tblEl) return;

    const avgs = sem1.class_averages || {};
    kpiEl.innerHTML = `
      <div class="metric-box"><div class="metric-val">${avgs.CSE}</div><div class="metric-lbl">CSE Class Avg</div></div>
      <div class="metric-box"><div class="metric-val">${avgs.PHY}</div><div class="metric-lbl">PHY Class Avg</div></div>
      <div class="metric-box"><div class="metric-val">${avgs.CSE_CA1_CA2_AVG_PCT}%</div><div class="metric-lbl">CSE CA1+CA2 Avg</div></div>
      <div class="metric-box"><div class="metric-val">${(sem1.cohort || []).length}</div><div class="metric-lbl">Students</div></div>
    `;

    tblEl.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Student</th>
            <th>CSE (CA1/CA2/FAT &rarr; 150)</th>
            <th>CSE /100 (180-pt)</th>
            <th>PHY (150 &rarr; 100)</th>
            <th>MAT (150)</th>
            <th>EC (150)</th>
            <th>Total /600</th>
            <th>SGPA</th>
          </tr>
        </thead>
        <tbody>
          ${(sem1.cohort || [])
            .map(
              (s) => `
            <tr>
              <td class="mono-num">${s.sl_no}</td>
              <td><strong>${esc(s.name)}</strong></td>
              <td class="mono-num">${s.cse.ca1}/${s.cse.ca2}/${s.cse.fat} &rarr; <strong>${s.cse.total_150}</strong> <span class="chip chip-blue">${esc(s.cse.grade)}</span></td>
              <td class="mono-accent">${s.cse_converted?.rounded_100 ?? "-"} (${s.cse_converted?.pct_100 ?? "-"}%)</td>
              <td class="mono-num">${s.phy.total_150} &rarr; <strong>${s.phy_converted?.rounded_100 ?? "-"}</strong> <span class="chip">${esc(s.phy.grade)}</span></td>
              <td class="mono-num">${s.mat.total_150} <span class="chip">${esc(s.mat.grade)}</span></td>
              <td class="mono-num">${s.ec.total_150} <span class="chip">${esc(s.ec.grade)}</span></td>
              <td class="mono-num"><strong>${s.grand_total_600}</strong></td>
              <td class="mono-accent">${s.sgpa ?? "-"}</td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>`;
  }

  // --- 8A. Semester Grade Statement (10 Students, Photo Layout + Download) ---
  function initGradeStatementModule() {
    const statements = state.data.marks_portal?.student_statements || [];
    const stuSel = document.getElementById("stmt-student-select");
    const semSel = document.getElementById("stmt-semester-select");
    const printBtn = document.getElementById("print-sem-stmt-btn");
    if (!stuSel || !semSel || statements.length === 0) return;

    stuSel.innerHTML = statements
      .map((s, idx) => `<option value="${esc(s.enrolment_no)}">${idx + 1}. ${esc(s.name)} (${esc(s.enrolment_no)})</option>`)
      .join("");

    const renderSelected = () => renderGradeStatementSheet(stuSel.value, semSel.value);
    stuSel.addEventListener("change", renderSelected);
    semSel.addEventListener("change", renderSelected);
    if (printBtn) {
      printBtn.addEventListener("click", () => {
        const url = `/api/statements/download?enrolment_no=${encodeURIComponent(stuSel.value)}&sem=${encodeURIComponent(semSel.value)}`;
        fetch(url)
          .then((r) => r.text())
          .then((html) => {
            const win = window.open("", "_blank");
            if (win) {
              win.document.write(html);
              win.document.close();
              setTimeout(() => win.print(), 250);
            }
          });
      });
    }

    renderSelected();
  }

  function renderGradeStatementSheet(enrolmentNo, semKey) {
    const statements = state.data.marks_portal?.student_statements || [];
    const student = statements.find((s) => s.enrolment_no === enrolmentNo) || statements[0];
    const sheetEl = document.getElementById("grade-statement-sheet");
    const dlBtn = document.getElementById("download-sem-stmt-btn");
    if (!student || !sheetEl) return;

    const sem = (student.semesters || []).find((sm) => sm.sem_key === semKey) || student.semesters[0];
    if (!sem) return;

    if (dlBtn) {
      dlBtn.href = `/api/statements/download?enrolment_no=${encodeURIComponent(student.enrolment_no)}&sem=${encodeURIComponent(sem.sem_key)}`;
      dlBtn.setAttribute("download", `${student.enrolment_no}_${sem.sem_key}_Grade_Statement.html`);
    }

    sheetEl.innerHTML = `
      <div class="stmt-paper">
        <div class="stmt-serial">Sl. No.: ${esc(student.sl_no)}</div>
        <div class="stmt-univ-header">
          <svg width="40" height="40" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M32 4L56 14V32C56 46 45 55 32 60C19 55 8 46 8 32V14L32 4Z" fill="#0F2557" stroke="#D97706" stroke-width="3"/>
            <path d="M32 15L47 22L32 29L17 22L32 15Z" fill="#FBBF24"/>
            <path d="M22 27V37C22 41 26.5 44 32 44C37.5 44 42 41 42 37V27" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>
          </svg>
          <div>
            <div class="stmt-univ-title">${esc(student.university)}</div>
            <div class="stmt-univ-sub">${esc(student.school)} &middot; ${esc(student.address)}</div>
          </div>
        </div>

        <div class="stmt-doc-title">SEMESTER GRADE STATEMENT</div>

        <table class="stmt-meta-table">
          <tr><td>Name of the Candidate</td><td>:</td><td><strong>${esc(student.name)}</strong></td></tr>
          <tr><td>Student Enrolment Number</td><td>:</td><td><strong>${esc(student.enrolment_no)}</strong></td></tr>
          <tr><td>School / Institute</td><td>:</td><td>${esc(student.school)}</td></tr>
          <tr><td>Program</td><td>:</td><td><strong>${esc(student.program)}</strong></td></tr>
          <tr><td>Semester</td><td>:</td><td><strong>${esc(sem.semester_label)}</strong> &nbsp;&nbsp; Results Declared : <strong>${esc(sem.results_declared)}</strong></td></tr>
        </table>

        <table class="stmt-grades-table">
          <thead>
            <tr>
              <th>Course Code</th>
              <th>Course Title</th>
              <th>Course Type</th>
              <th>Course Credits</th>
              <th>Course Grade</th>
            </tr>
          </thead>
          <tbody>
            ${sem.courses
              .map(
                (c) => `
              <tr>
                <td class="stmt-center">${esc(c.code)}</td>
                <td>${esc(c.title)}</td>
                <td class="stmt-center">${esc(c.type)}</td>
                <td class="stmt-center">${c.credits}</td>
                <td class="stmt-center"><strong>${esc(c.grade)}</strong></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>

        <table class="stmt-summary-table">
          <tr>
            <td>
              <div class="stmt-sum-row"><span>Credits Registered :</span><strong>${sem.credits_registered}</strong></div>
              <div class="stmt-sum-row"><span>Credits Earned :</span><strong>${sem.credits_earned}</strong></div>
              <div class="stmt-sum-row"><span>SGPA :</span><strong>${Number(sem.sgpa).toFixed(2)}</strong></div>
            </td>
            <td>
              <div class="stmt-sum-row"><span>Total Credits Registered :</span><strong>${sem.total_credits_registered}</strong></div>
              <div class="stmt-sum-row"><span>Total Credits Earned :</span><strong>${sem.total_credits_earned}</strong></div>
              <div class="stmt-sum-row"><span>CGPA :</span><strong>${Number(sem.cgpa).toFixed(2)}</strong></div>
            </td>
          </tr>
        </table>

        <div class="stmt-footer">
          <div>
            <p><strong>Date: ${esc(sem.date)}</strong></p>
            <p style="margin-top:8px;"><strong>${esc(student.university)}</strong></p>
            <p>${esc(student.address)}</p>
          </div>
          <div class="stmt-sign">
            <div class="stmt-sign-line">Controller of Examinations</div>
          </div>
        </div>
      </div>
    `;
  }

  function evaluateEligibility() {
    const cgpaEl = document.getElementById("elig-cgpa-input");
    const backlogEl = document.getElementById("elig-backlog-select");
    const outEl = document.getElementById("elig-results");
    if (!cgpaEl || !backlogEl || !outEl) return;

    const cgpa = parseFloat(cgpaEl.value);
    const hasBacklog = backlogEl.value === "active";

    if (Number.isNaN(cgpa) || cgpa < 0 || cgpa > 10) {
      outEl.innerHTML = `<div class="elig-row no"><span class="elig-mark">!</span> Enter a valid CGPA between 0 and 10.</div>`;
      return;
    }

    const tiers = [
      { label: "Mass recruiters (TCS, Infosys, Wipro...)", min: 6.0 },
      { label: "Mid tier (Accenture, Capgemini, Zoho...)", min: 6.5 },
      { label: "Top tier (Amazon, Microsoft, Goldman...)", min: 7.5 },
    ];

    outEl.innerHTML = tiers
      .map((t) => {
        const pass = !hasBacklog && cgpa >= t.min;
        const reason = hasBacklog
          ? "blocked by active backlog"
          : cgpa >= t.min
            ? `min ${t.min}`
            : `needs ${t.min} CGPA (you have ${cgpa.toFixed(2)})`;
        return `
          <div class="elig-row ${pass ? "ok" : "no"}">
            <span class="elig-mark">${pass ? "✓" : "✗"}</span>
            <span><strong>${esc(t.label)}</strong> (${esc(reason)})</span>
          </div>`;
      })
      .join("");
  }

  // --- 1. Flash News ---
  function renderFlashNews() {
    const news = state.data.flash_news;
    const latest = news[news.length - 1];
    const tickerEl = document.getElementById("flash-ticker-track");
    if (latest) {
      tickerEl.textContent = `[${latest.tag}] ${latest.title} — ${latest.summary}`;
    }

    const tags = ["ALL", ...new Set(news.map((n) => n.tag))];
    const pillsEl = document.getElementById("news-filter-pills");
    pillsEl.innerHTML = tags
      .map((t) => `<button class="filter-pill ${state.newsFilter === t ? "active" : ""}" data-tag="${esc(t)}">${esc(t)}</button>`)
      .join("");
    pillsEl.querySelectorAll("button").forEach((b) => {
      b.addEventListener("click", () => {
        state.newsFilter = b.dataset.tag;
        renderFlashNews();
      });
    });

    const filtered = state.newsFilter === "ALL" ? news : news.filter((n) => n.tag === state.newsFilter);
    document.getElementById("news-list").innerHTML = filtered
      .slice()
      .reverse()
      .map(
        (n) => `
        <article class="surface-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-blue">${esc(n.tag)}</span>
            <span class="muted">${esc(n.date || "")}</span>
          </div>
          <h3>${esc(n.title)}</h3>
          <p class="muted">${esc(n.summary)}</p>
        </article>`
      )
      .join("");
  }

  // --- 2. Future Scope ---
  function renderFutureScope() {
    document.getElementById("future-scope-grid").innerHTML = state.data.future_scope
      .map(
        (item) => `
        <div class="surface-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-green">${esc(item.demand_growth)}</span>
            <span class="mono-muted">${esc(item.horizon)}</span>
          </div>
          <h3>${esc(item.domain)}</h3>
          <p class="muted">${esc(item.outlook)}</p>
          <div class="chip-row">${item.skills.map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div>
          <p class="form-hint mt-12"><strong>Key Roles:</strong> ${esc(item.roles.join(", "))}</p>
        </div>`
      )
      .join("");
  }

  // --- 3. Selecting Branch ---
  async function runBranchWizard() {
    const form = document.getElementById("branch-wizard-form");
    const payload = {
      coding: Number(form.coding.value),
      math: Number(form.math.value),
      hardware: Number(form.hardware.value),
      systems: Number(form.systems.value),
      design: Number(form.design.value),
    };
    const res = await api("/api/branch/recommend", { method: "POST", body: JSON.stringify(payload) });
    document.getElementById("branch-recommendations").innerHTML = res.recommendations
      .map(
        (r, i) => `
        <div style="padding:10px 0; border-bottom:1px solid var(--border);">
          <div class="toolbar-row" style="margin-bottom:2px;">
            <strong>#${i + 1} ${esc(r.code)} &mdash; ${esc(r.title)}</strong>
            <span class="mono-accent">${r.match_percent}%</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${r.match_percent}%"></div></div>
          <p class="form-hint" style="margin-top:6px;">${esc(r.ideal_for)}</p>
        </div>`
      )
      .join("");
  }

  // --- 4. Idea About Branch ---
  function renderBranchIdeas() {
    const sqlByCode = Object.fromEntries(state.data.branches.map((b) => [b.code, b]));
    document.getElementById("branch-idea-grid").innerHTML = state.data.branch_blueprints
      .map((bp) => {
        const sqlInfo = sqlByCode[bp.code] || {};
        return `
        <div class="surface-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-blue">${esc(bp.code)}</span>
            <span class="chip">${esc(sqlInfo.avg_package_lpa || "6-20 LPA")}</span>
          </div>
          <h3>${esc(bp.title)}</h3>
          <p class="muted">${esc(bp.ideal_for)}</p>
          <p class="form-hint" style="margin-top:8px;"><strong>Core Subjects:</strong> ${esc(bp.core_subjects.join(" · "))}</p>
          <div class="chip-row">${bp.tools.map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div>
        </div>`;
      })
      .join("");
  }

  // --- 5. 4-Year Roadmap ---
  function renderRoadmap() {
    document.getElementById("roadmap-timeline").innerHTML = state.data.roadmaps
      .map(
        (r) => `
        <div class="surface-card roadmap-step">
          <span class="chip chip-blue" style="margin-bottom:8px;display:inline-block;">${esc(r.semesters)}</span>
          <h3>${esc(r.title)}</h3>
          <p class="muted">${esc(r.focus)}</p>
          <ul class="roadmap-list">${r.milestones.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
          <span class="chip">Deliverable: ${esc(r.deliverable)}</span>
        </div>`
      )
      .join("");
  }

  // --- 6. Free Learning Apps ---
  function renderLearningApps() {
    document.getElementById("learning-apps-grid").innerHTML = state.data.learning_apps
      .map(
        (a) => `
        <div class="surface-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip">${esc(a.category)}</span>
            <span class="chip chip-green">${esc(a.cost)}</span>
          </div>
          <h3>${esc(a.name)}</h3>
          <p class="muted" style="margin-bottom:12px;">${esc(a.best_for)}</p>
          <a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer" class="btn-ghost btn-sm">Open site &rarr;</a>
        </div>`
      )
      .join("");
  }

  // --- 7 & 8 Student Selectors ---
  function renderStudentSelectors() {
    const opts = state.data.students
      .map((s) => `<option value="${s.id}">${esc(s.roll_number)} &mdash; ${esc(s.full_name)} (${esc(s.branch_code)})</option>`)
      .join("");
    const cgpaSel = document.getElementById("cgpa-student-select");
    const examSel = document.getElementById("exam-student-select");
    cgpaSel.innerHTML = opts;
    examSel.innerHTML = opts;
    if (state.activeStudentId) {
      cgpaSel.value = String(state.activeStudentId);
      examSel.value = String(state.activeStudentId);
    }

    const branchOpts = state.data.branches
      .map((b) => `<option value="${esc(b.code)}">${esc(b.code)} &mdash; ${esc(b.name)}</option>`)
      .join("");
    document.getElementById("new-student-branch").innerHTML = branchOpts;
  }

  // --- 7. Exam Conduction ---
  async function startExam() {
    const topic = document.getElementById("exam-topic").value;
    const res = await api(`/api/exam/questions?topic=${encodeURIComponent(topic)}&limit=6`);
    state.examQuestions = res.questions;
    if (state.examQuestions.length === 0) {
      toast("No questions found for this topic.");
      return;
    }

    if (state.examTimerId) clearInterval(state.examTimerId);
    state.examSeconds = 0;
    const timerEl = document.getElementById("exam-timer");
    state.examTimerId = setInterval(() => {
      state.examSeconds += 1;
      const mins = String(Math.floor(state.examSeconds / 60)).padStart(2, "0");
      const secs = String(state.examSeconds % 60).padStart(2, "0");
      timerEl.textContent = `${mins}:${secs}`;
    }, 1000);

    const stage = document.getElementById("exam-stage");
    stage.innerHTML =
      state.examQuestions
        .map(
          (q, idx) => `
          <div class="surface-card exam-question-card">
            <div class="toolbar-row" style="margin-bottom:6px;">
              <span class="chip chip-blue">${esc(q.topic)}</span>
              <span class="chip">${esc(q.difficulty)}</span>
            </div>
            <p><strong>Q${idx + 1}.</strong> ${esc(q.question)}</p>
            <div class="exam-options">
              ${Object.entries(q.options)
                .map(
                  ([key, val]) => `
                  <label class="exam-opt">
                    <input type="radio" name="q_${q.id}" value="${key}" />
                    <span><strong>${key}.</strong> ${esc(val)}</span>
                  </label>`
                )
                .join("")}
            </div>
          </div>`
        )
        .join("") +
      `<button id="submit-exam-btn" class="btn-primary">Submit &amp; Grade Exam</button>`;

    document.getElementById("submit-exam-btn").addEventListener("click", submitExam);
  }

  async function submitExam() {
    const answers = {};
    state.examQuestions.forEach((q) => {
      const checked = document.querySelector(`input[name="q_${q.id}"]:checked`);
      if (checked) answers[String(q.id)] = checked.value;
    });
    if (Object.keys(answers).length === 0) {
      toast("Select at least one answer before submitting.");
      return;
    }
    if (state.examTimerId) clearInterval(state.examTimerId);

    const studentId = Number(document.getElementById("exam-student-select").value) || null;
    const topic = document.getElementById("exam-topic").value;
    const res = await api("/api/exam/submit", {
      method: "POST",
      body: JSON.stringify({
        student_id: studentId,
        topic,
        answers,
        duration_seconds: state.examSeconds,
      }),
    });

    state.data.exam_attempts = res.recent_attempts;
    renderExamAttempts();

    const r = res.result;
    document.getElementById("exam-stage").innerHTML = `
      <div class="surface-card">
        <h3>Result: ${r.correct_answers} / ${r.total_questions} (${r.score_percent}%)</h3>
        <p class="muted" style="margin-bottom:12px;">Saved to attempt history &middot; Time: ${r.duration_seconds}s</p>
        <div class="cards-stack">
          ${r.review
            .map(
              (item, idx) => `
              <div style="padding:10px 12px; border-radius:8px; background:var(--bg-elevated); border:1px solid ${item.is_correct ? "rgba(63,185,80,0.45)" : "rgba(248,81,73,0.45)"};">
                <p><strong>Q${idx + 1}.</strong> ${esc(item.question)}</p>
                <p class="muted">Your Answer: <strong>${esc(item.chosen || "-")}</strong> &middot; Correct: <strong>${esc(item.correct)}</strong></p>
                <p class="form-hint mt-8">${esc(item.explanation)}</p>
              </div>`
            )
            .join("")}
        </div>
      </div>`;
    toast(`Exam graded: ${r.score_percent}%`);
  }

  function renderExamAttempts() {
    const rows = state.data.exam_attempts || [];
    const el = document.getElementById("exam-attempts-table");
    if (rows.length === 0) {
      el.innerHTML = `<p class="muted">No attempts recorded yet. Start a timed exam above.</p>`;
      return;
    }
    el.innerHTML = `
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Candidate</th><th>Topic</th><th>Score</th><th>Duration</th></tr></thead>
          <tbody>
            ${rows
              .map(
                (a) => `
                <tr>
                  <td>${esc(a.student_name)}</td>
                  <td>${esc(a.topic)}</td>
                  <td class="mono-accent">${a.correct_answers}/${a.total_questions} (${a.score_percent}%)</td>
                  <td class="mono-num">${a.duration_seconds}s</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;
  }

  // --- 8. CGPA Calculation & Grade Ledger ---
  async function loadStudentCgpa(studentId) {
    state.activeStudentId = Number(studentId);
    const res = await api(`/api/students/${studentId}/cgpa`);
    const rep = res.report;
    state.activeStudentCgpa = rep.cgpa;

    // Pre-fill company eligibility checker & percentage converter with active CGPA
    const eligInput = document.getElementById("elig-cgpa-input");
    if (eligInput && !eligInput.dataset.touched) {
      eligInput.value = rep.cgpa.toFixed(2);
      evaluateEligibility();
    }

    document.getElementById("cgpa-kpi-row").innerHTML = `
      <div class="metric-box"><div class="metric-val">${rep.cgpa.toFixed(2)}</div><div class="metric-lbl">Cumulative CGPA</div></div>
      <div class="metric-box"><div class="metric-val">${rep.total_credits}</div><div class="metric-lbl">Total Credits (${rep.subjects.length} Courses)</div></div>
      <div class="metric-box"><div class="metric-val" style="font-size:0.95rem; color:var(--text-primary);">${esc(rep.classification)}</div><div class="metric-lbl">Standing</div></div>
      <div class="metric-box"><div class="metric-val" style="font-size:0.9rem; color:var(--success);">${esc(rep.engine_used)}</div><div class="metric-lbl">Computed in ${rep.computed_at_ms} ms</div></div>
    `;

    const breakdown = rep.semester_breakdown || [];
    document.getElementById("semester-count-pill").textContent = `${breakdown.length} Semester${breakdown.length === 1 ? "" : "s"}`;

    document.getElementById("semester-sgpa-bars").innerHTML = breakdown
      .map(
        (b) => `
        <div class="sgpa-bar-row">
          <span>Sem ${b.semester}</span>
          <div class="bar-track" style="margin:0;"><div class="bar-fill" style="width:${(b.sgpa / 10) * 100}%"></div></div>
          <span class="mono-accent">SGPA ${Number(b.sgpa).toFixed(2)} &middot; CGPA ${Number(b.cumulative_cgpa).toFixed(2)}</span>
        </div>`
      )
      .join("");

    const blocksEl = document.getElementById("semester-blocks-grid");
    if (breakdown.length === 0) {
      blocksEl.innerHTML = `<div class="semester-block-card"><p class="muted">No courses recorded yet for this student. Add a course on the right to calculate semester SGPA and cumulative CGPA.</p></div>`;
    } else {
      blocksEl.innerHTML = breakdown
        .map(
          (b) => `
          <div class="semester-block-card">
            <div class="semester-block-header">
              <div class="semester-block-title">
                <h4>Semester ${b.semester}</h4>
                <span class="chip">${b.course_count} Course${b.course_count === 1 ? "" : "s"}</span>
                <span class="chip">${b.semester_credits} Credits</span>
              </div>
              <div class="semester-metric-pills">
                <span class="sem-stat-pill sgpa">SGPA: ${Number(b.sgpa).toFixed(2)}</span>
                <span class="sem-stat-pill cgpa">CGPA: ${Number(b.cumulative_cgpa).toFixed(2)}</span>
                <button type="button" class="btn-ghost btn-sm" data-prefill-sem="${b.semester}">+ Add Course</button>
              </div>
            </div>
            <div class="bar-track" style="margin-bottom:12px;">
              <div class="bar-fill" style="width:${(b.sgpa / 10) * 100}%"></div>
            </div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Course Name</th>
                    <th>Credits</th>
                    <th>Grade</th>
                    <th>Grade Pt</th>
                    <th>Earned Pts</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  ${b.courses
                    .map(
                      (c) => `
                      <tr>
                        <td class="mono-accent">${esc(c.subject_code)}</td>
                        <td>${esc(c.subject_name)}</td>
                        <td class="mono-num">${c.credits}</td>
                        <td><span class="chip chip-blue">${esc(c.grade)}</span></td>
                        <td class="mono-num">${Number(c.grade_point).toFixed(1)}</td>
                        <td class="mono-num">${c.earned_points}</td>
                        <td><button class="btn-danger-sm" data-del-subj="${esc(c.subject_code)}">Remove</button></td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
            <div class="semester-block-footer">
              <span>Sem ${b.semester} Totals: <strong>${b.semester_credits}</strong> Credits &middot; <strong>${b.semester_earned_points}</strong> Earned Points</span>
              <span>Cumulative through Sem ${b.semester}: <strong>${b.cumulative_credits}</strong> Credits &middot; CGPA <strong class="mono-accent">${Number(b.cumulative_cgpa).toFixed(2)}</strong></span>
            </div>
          </div>`
        )
        .join("");

      blocksEl.querySelectorAll("[data-del-subj]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          await api(`/api/students/${state.activeStudentId}/grades/${encodeURIComponent(btn.dataset.delSubj)}`, {
            method: "DELETE",
          });
          toast(`Removed ${btn.dataset.delSubj}.`);
          await loadStudentCgpa(state.activeStudentId);
        });
      });

      blocksEl.querySelectorAll("[data-prefill-sem]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const form = document.getElementById("add-grade-form");
          form.semester.value = btn.dataset.prefillSem;
          form.subject_code.focus();
          toast(`Form set for Semester ${btn.dataset.prefillSem}.`);
        });
      });
    }

    renderCompanies();
  }

  // --- 9. Hackathons ---
  function renderHackathons() {
    document.getElementById("hackathon-grid").innerHTML = state.data.hackathons
      .map(
        (h) => `
        <div class="surface-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-blue">${esc(h.theme)}</span>
            <span class="muted">${esc(h.difficulty)}</span>
          </div>
          <h3>${esc(h.title)}</h3>
          <p class="muted">${esc(h.mvp_scope)}</p>
          <p class="form-hint" style="margin-top:8px;"><strong>Judging Edge:</strong> ${esc(h.judging_edge)}</p>
          <div class="chip-row">${(h.stack || []).map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div>
        </div>`
      )
      .join("");
  }

  // --- 10. Projects ---
  function renderProjects() {
    document.getElementById("projects-list").innerHTML = state.data.projects
      .map(
        (p) => `
        <div class="surface-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip">${esc(p.level)}</span>
            <span class="chip chip-green">${esc(p.status)}</span>
          </div>
          <h3>${esc(p.name)}</h3>
          <div class="chip-row">${(p.stack || []).map((s) => `<span class="chip chip-blue">${esc(s)}</span>`).join("")}</div>
          <p class="form-hint" style="margin-top:8px;">Outcomes: ${esc((p.outcomes || []).join(" · "))}</p>
        </div>`
      )
      .join("");
  }

  // --- 11. Certifications ---
  function renderCertifications() {
    const grid = document.getElementById("certifications-grid");
    grid.innerHTML = state.data.certifications
      .map(
        (c) => `
        <div class="surface-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip">${esc(c.provider)} &middot; ${esc(c.tier)}</span>
            <span class="mono-muted">${c.hours} hrs</span>
          </div>
          <h3>${esc(c.name)}</h3>
          <p class="muted" style="margin-bottom:10px;">Cost: ${esc(c.cost)}</p>
          <button class="btn-${c.completed ? "secondary" : "ghost"} btn-sm" data-cert-name="${esc(c.name)}" data-cert-next="${!c.completed}">
            ${c.completed ? "✓ Completed (Undo)" : "Mark as Completed"}
          </button>
        </div>`
      )
      .join("");

    grid.querySelectorAll("[data-cert-name]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const res = await api("/api/certifications/toggle", {
          method: "POST",
          body: JSON.stringify({
            name: btn.dataset.certName,
            completed: btn.dataset.certNext === "true",
          }),
        });
        state.data.certifications = res.certifications;
        renderCertifications();
        toast("Certificate status updated.");
      });
    });
  }

  // --- 12. Companies (Skills) ---
  function renderCompanies() {
    const cgpa = state.activeStudentCgpa || 0;
    document.getElementById("companies-grid").innerHTML = state.data.companies
      .map((c) => {
        const eligible = cgpa >= c.min_cgpa;
        return `
        <div class="surface-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-blue">${esc(c.ctc_range)}</span>
            <span class="chip ${eligible ? "chip-green" : "chip-amber"}">${eligible ? `✓ Eligible (${cgpa.toFixed(2)} ≥ ${c.min_cgpa})` : `Min CGPA ${c.min_cgpa}`}</span>
          </div>
          <h3>${esc(c.tier)}</h3>
          <p class="muted">Examples: ${esc(c.examples.join(", "))}</p>
          <div class="chip-row">${c.must_have_skills.map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div>
        </div>`;
      })
      .join("");
  }

  // --- 13. Interview Levels ---
  function renderInterviewLevels() {
    document.getElementById("interviews-grid").innerHTML = state.data.interview_levels
      .map(
        (lvl) => `
        <div class="surface-card">
          <span class="chip chip-blue" style="margin-bottom:8px;display:inline-block;">${esc(lvl.format)}</span>
          <h3>${esc(lvl.name)}</h3>
          <ul class="roadmap-list">${lvl.focus.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
          <p class="form-hint"><strong>Tip:</strong> ${esc(lvl.pass_tip)}</p>
        </div>`
      )
      .join("");
  }

  // --- 14. Higher Studies ---
  function renderHigherStudies() {
    document.getElementById("higher-studies-grid").innerHTML = state.data.higher_studies
      .map(
        (h) => `
        <div class="surface-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-blue">${esc(h.exams)}</span>
            <span class="chip">${esc(h.target_score)}</span>
          </div>
          <h3>${esc(h.pathway)}</h3>
          <p class="muted" style="margin-bottom:8px;">${esc(h.benefits)}</p>
          <p class="form-hint"><strong>Timeline:</strong> ${esc(h.timeline)}</p>
        </div>`
      )
      .join("");
  }

  // --- Form Bindings ---
  function bindForms() {
    ["coding", "math", "hardware", "systems", "design"].forEach((k) => {
      const input = document.querySelector(`#branch-wizard-form input[name="${k}"]`);
      const badge = document.getElementById(`val-${k}`);
      input.addEventListener("input", () => {
        badge.textContent = input.value;
      });
    });

    const eligInput = document.getElementById("elig-cgpa-input");
    if (eligInput) {
      eligInput.addEventListener("input", () => {
        eligInput.dataset.touched = "true";
      });
    }

    document.getElementById("branch-wizard-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      await runBranchWizard();
      toast("Branch match updated.");
    });

    document.getElementById("news-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const res = await api("/api/news", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(fd)),
      });
      state.data.flash_news.push(res.item);
      e.target.reset();
      renderFlashNews();
      toast("Update published.");
    });

    document.getElementById("cgpa-student-select").addEventListener("change", (e) => {
      loadStudentCgpa(e.target.value);
    });

    document.getElementById("toggle-new-student-btn").addEventListener("click", () => {
      document.getElementById("new-student-form").classList.toggle("hidden");
    });

    document.getElementById("new-student-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        const res = await api("/api/students", {
          method: "POST",
          body: JSON.stringify(Object.fromEntries(fd)),
        });
        state.data.students.push(res.student);
        state.activeStudentId = res.student.id;
        renderStudentSelectors();
        await loadStudentCgpa(res.student.id);
        e.target.reset();
        e.target.classList.add("hidden");
        toast(`Registered ${res.student.full_name}.`);
      } catch (err) {
        toast(err.message);
      }
    });

    document.getElementById("add-grade-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api(`/api/students/${state.activeStudentId}/grades`, {
          method: "POST",
          body: JSON.stringify(Object.fromEntries(fd)),
        });
        e.target.reset();
        await loadStudentCgpa(state.activeStudentId);
        toast("Subject grade saved and CGPA updated.");
      } catch (err) {
        toast(err.message);
      }
    });

    document.getElementById("start-exam-btn").addEventListener("click", startExam);

    document.getElementById("hackathon-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const res = await api("/api/hackathons", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(fd)),
      });
      state.data.hackathons.push(res.item);
      e.target.reset();
      renderHackathons();
      toast("Hackathon idea saved.");
    });

    document.getElementById("project-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd);
      payload.stack = String(payload.stack || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api("/api/projects", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      state.data.projects.push(res.item);
      e.target.reset();
      renderProjects();
      toast("Project added.");
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
