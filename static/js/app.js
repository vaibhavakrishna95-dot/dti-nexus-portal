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
  };

  const MODULE_CARDS = [
    { id: "sec-cgpa", title: "CGPA & Grade Ledger", desc: "Semester SGPA/CGPA tracker, 10-point table, and percentage converter" },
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
