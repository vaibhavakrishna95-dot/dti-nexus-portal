/**
 * DTI Nexus Frontend Application Controller (ES6+)
 * Connects all 14 DTI modules to the Flask + SQLite + Document Store + Java/Python backend.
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
    { id: "sec-news", num: "01", title: "Flash News", desc: "Live hackathon, career, exam & tech alerts" },
    { id: "sec-future", num: "02", title: "Future Scope", desc: "2026–2034 high-growth engineering domains" },
    { id: "sec-branch-select", num: "03", title: "Selecting Branch", desc: "Interactive 5-axis branch compatibility scorer" },
    { id: "sec-branch-idea", num: "04", title: "Idea About Branch", desc: "Deep-dive subjects, tools & salary benchmarks" },
    { id: "sec-roadmap", num: "05", title: "4-Year Roadmap", desc: "Sem 1–8 execution milestones & deliverables" },
    { id: "sec-learning", num: "06", title: "Free Learning App", desc: "Zero-cost verified platforms & skill trees" },
    { id: "sec-exam", num: "07", title: "Exam Conduction", desc: "Timed SQLite MCQ simulator with auto-grading" },
    { id: "sec-cgpa", num: "08", title: "CGPA Calculation", desc: "SQLite student/subject/grade ledger + SGPA bars" },
    { id: "sec-hackathon", num: "09", title: "Idea About Hackathon", desc: "24h MVP blueprints & pitch builder" },
    { id: "sec-projects", num: "10", title: "Project Building", desc: "Beginner to Capstone architecture tracker" },
    { id: "sec-certifications", num: "11", title: "Certification", desc: "Industry credential checklist & prep hours" },
    { id: "sec-companies", num: "12", title: "Companies (Skills)", desc: "Target company skill matrix & CGPA eligibility" },
    { id: "sec-interviews", num: "13", title: "Interview Levels", desc: "OA, DSA, System Design & Behavioral stages" },
    { id: "sec-higher", num: "14", title: "Higher Studies", desc: "GATE, MS Abroad, CAT/MBA & PhD pathways" },
  ];

  // --- Utilities ---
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
    if (nav) nav.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // --- Initialization ---
  async function init() {
    bindNavigation();
    bindForms();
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
      toast(`Failed to bootstrap portal: ${err.message}`);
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
    document.getElementById("sql-pill").textContent = `SQLite ${sys.sql.version} (${sys.sql.counts.students} Students)`;
    document.getElementById("doc-pill").textContent = `DocStore: ${sys.docstore.total_documents} Docs`;
    document.getElementById("java-pill").textContent = sys.java.java_service_online
      ? "Compute: Java 21 Online"
      : "Compute: Adv. Python + Java Ready";
  }

  function renderOverview() {
    const d = state.data;
    document.getElementById("overview-metrics").innerHTML = `
      <div class="metric-box"><div class="metric-val">${d.system.sql.counts.students}</div><div class="metric-lbl">SQLite Students</div></div>
      <div class="metric-box"><div class="metric-val">${d.system.sql.counts.subjects}</div><div class="metric-lbl">Tracked Subjects</div></div>
      <div class="metric-box"><div class="metric-val">${d.system.sql.counts.exam_questions}</div><div class="metric-lbl">Exam Bank MCQs</div></div>
      <div class="metric-box"><div class="metric-val">${d.system.docstore.total_documents}</div><div class="metric-lbl">DocStore Records</div></div>
    `;

    const grid = document.getElementById("overview-module-grid");
    grid.innerHTML = MODULE_CARDS.map(
      (m) => `
      <div class="glass-card interactive" data-jump-card="${m.id}">
        <span class="eyebrow">MODULE ${m.num}</span>
        <h3>${esc(m.title)}</h3>
        <p class="muted">${esc(m.desc)}</p>
      </div>`
    ).join("");

    grid.querySelectorAll("[data-jump-card]").forEach((card) => {
      card.addEventListener("click", () => switchSection(card.dataset.jumpCard));
    });
  }

  // --- 1. Flash News ---
  function renderFlashNews() {
    const news = state.data.flash_news;
    const ticker = news.map((n) => `[${n.tag}] ${n.title}`).join("   •   ");
    document.getElementById("flash-ticker-track").textContent = `${ticker}   •   ${ticker}`;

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
        <article class="glass-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-gold">${esc(n.tag)}</span>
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
        <div class="glass-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-emerald">${esc(item.demand_growth)}</span>
            <span class="mono-accent">${esc(item.horizon)}</span>
          </div>
          <h3>${esc(item.domain)}</h3>
          <p class="muted">${esc(item.outlook)}</p>
          <div class="chip-row">${item.skills.map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div>
          <p class="form-hint mt-20">Key Roles: ${esc(item.roles.join(", "))}</p>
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
        <div style="padding:10px 0; border-bottom:1px solid var(--border-subtle);">
          <div class="toolbar-row" style="margin-bottom:2px;">
            <strong>#${i + 1} ${esc(r.code)} — ${esc(r.title)}</strong>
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
        <div class="glass-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip">${esc(bp.code)}</span>
            <span class="chip chip-gold">${esc(sqlInfo.avg_package_lpa || "6-20 LPA")}</span>
          </div>
          <h3>${esc(bp.title)}</h3>
          <p class="muted">${esc(bp.ideal_for)}</p>
          <p class="form-hint" style="margin-top:8px;"><strong>Core Subjects:</strong> ${esc(bp.core_subjects.join(" • "))}</p>
          <div class="chip-row">${bp.tools.map((t) => `<span class="chip chip-emerald">${esc(t)}</span>`).join("")}</div>
        </div>`;
      })
      .join("");
  }

  // --- 5. 4-Year Roadmap ---
  function renderRoadmap() {
    document.getElementById("roadmap-timeline").innerHTML = state.data.roadmaps
      .map(
        (r) => `
        <div class="glass-card roadmap-step">
          <span class="eyebrow">${esc(r.semesters)}</span>
          <h3>${esc(r.title)}</h3>
          <p class="muted">${esc(r.focus)}</p>
          <ul class="roadmap-list">${r.milestones.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>
          <span class="chip chip-gold">Deliverable: ${esc(r.deliverable)}</span>
        </div>`
      )
      .join("");
  }

  // --- 6. Free Learning Apps ---
  function renderLearningApps() {
    document.getElementById("learning-apps-grid").innerHTML = state.data.learning_apps
      .map(
        (a) => `
        <div class="glass-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip">${esc(a.category)}</span>
            <span class="chip chip-emerald">${esc(a.cost)}</span>
          </div>
          <h3>${esc(a.name)}</h3>
          <p class="muted" style="margin-bottom:12px;">${esc(a.best_for)}</p>
          <a href="${esc(a.url)}" target="_blank" rel="noopener noreferrer" class="btn-ghost" style="display:inline-block;text-decoration:none;">Open Platform &rarr;</a>
        </div>`
      )
      .join("");
  }

  // --- 7 & 8 Student Selectors ---
  function renderStudentSelectors() {
    const opts = state.data.students
      .map((s) => `<option value="${s.id}">${esc(s.roll_number)} — ${esc(s.full_name)} (${esc(s.branch_code)})</option>`)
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
      .map((b) => `<option value="${esc(b.code)}">${esc(b.code)} — ${esc(b.name)}</option>`)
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
          <div class="glass-card exam-question-card">
            <div class="toolbar-row" style="margin-bottom:6px;">
              <span class="chip">${esc(q.topic)}</span>
              <span class="chip chip-gold">${esc(q.difficulty)}</span>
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
      `<button id="submit-exam-btn" class="btn-primary">Submit &amp; Auto-Grade Exam</button>`;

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
      <div class="glass-card" style="border-color: var(--accent-emerald);">
        <h3>Exam Result: ${r.correct_answers} / ${r.total_questions} (${r.score_percent}%)</h3>
        <p class="muted" style="margin-bottom:12px;">Saved to SQLite <code>exam_attempts</code> • Time: ${r.duration_seconds}s</p>
        <div class="cards-stack">
          ${r.review
            .map(
              (item, idx) => `
              <div style="padding:10px; border-radius:10px; background:rgba(7,11,22,0.75); border:1px solid ${item.is_correct ? "rgba(16,185,129,0.4)" : "rgba(251,113,133,0.4)"};">
                <p><strong>Q${idx + 1}.</strong> ${esc(item.question)}</p>
                <p class="muted">Your Answer: <strong>${esc(item.chosen || "-")}</strong> | Correct: <strong>${esc(item.correct)}</strong></p>
                <p class="form-hint">${esc(item.explanation)}</p>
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
                  <td>${a.duration_seconds}s</td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;
  }

  // --- 8. CGPA Calculation & SQLite Ledger ---
  async function loadStudentCgpa(studentId) {
    state.activeStudentId = Number(studentId);
    const res = await api(`/api/students/${studentId}/cgpa`);
    const rep = res.report;
    state.activeStudentCgpa = rep.cgpa;

    document.getElementById("cgpa-kpi-row").innerHTML = `
      <div class="metric-box"><div class="metric-val">${rep.cgpa.toFixed(2)}</div><div class="metric-lbl">Overall Cumulative CGPA</div></div>
      <div class="metric-box"><div class="metric-val">${rep.total_credits}</div><div class="metric-lbl">Total Credits (${rep.subjects.length} Courses)</div></div>
      <div class="metric-box"><div class="metric-val" style="font-size:0.95rem; color:var(--accent-gold);">${esc(rep.classification)}</div><div class="metric-lbl">Academic Standing</div></div>
      <div class="metric-box"><div class="metric-val" style="font-size:0.88rem; color:var(--accent-emerald);">${esc(rep.engine_used)}</div><div class="metric-lbl">Computed in ${rep.computed_at_ms} ms</div></div>
    `;

    const breakdown = rep.semester_breakdown || [];
    document.getElementById("semester-count-pill").textContent = `${breakdown.length} Semester${breakdown.length === 1 ? "" : "s"}`;

    document.getElementById("semester-sgpa-bars").innerHTML = breakdown
      .map(
        (b) => `
        <div class="sgpa-bar-row">
          <span>Sem ${b.semester}</span>
          <div class="bar-track" style="margin:0;"><div class="bar-fill" style="width:${(b.sgpa / 10) * 100}%"></div></div>
          <span class="mono-accent">SGPA ${Number(b.sgpa).toFixed(2)} | CGPA ${Number(b.cumulative_cgpa).toFixed(2)}</span>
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
                <span class="chip chip-emerald">${b.semester_credits} Credits</span>
              </div>
              <div class="semester-metric-pills">
                <span class="sem-stat-pill sgpa">SGPA: ${Number(b.sgpa).toFixed(2)}</span>
                <span class="sem-stat-pill cgpa">Cumulative CGPA: ${Number(b.cumulative_cgpa).toFixed(2)}</span>
                <button type="button" class="btn-ghost" style="padding:5px 10px;font-size:0.76rem;" data-prefill-sem="${b.semester}">+ Add Course</button>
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
                        <td>${c.credits}</td>
                        <td><span class="chip chip-gold">${esc(c.grade)}</span></td>
                        <td>${Number(c.grade_point).toFixed(1)}</td>
                        <td>${c.earned_points}</td>
                        <td><button class="btn-danger-sm" data-del-subj="${esc(c.subject_code)}">Remove</button></td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>
            <div class="semester-block-footer">
              <span>Sem ${b.semester} Totals: <strong>${b.semester_credits}</strong> Credits • <strong>${b.semester_earned_points}</strong> Earned Points</span>
              <span>Cumulative through Sem ${b.semester}: <strong>${b.cumulative_credits}</strong> Credits • CGPA <strong class="mono-accent">${Number(b.cumulative_cgpa).toFixed(2)}</strong></span>
            </div>
          </div>`
        )
        .join("");

      blocksEl.querySelectorAll("[data-del-subj]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          await api(`/api/students/${state.activeStudentId}/grades/${encodeURIComponent(btn.dataset.delSubj)}`, {
            method: "DELETE",
          });
          toast(`Removed ${btn.dataset.delSubj} from SQLite.`);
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
        <div class="glass-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-gold">${esc(h.theme)}</span>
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
        <div class="glass-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip">${esc(p.level)}</span>
            <span class="chip chip-emerald">${esc(p.status)}</span>
          </div>
          <h3>${esc(p.name)}</h3>
          <div class="chip-row">${(p.stack || []).map((s) => `<span class="chip chip-gold">${esc(s)}</span>`).join("")}</div>
          <p class="form-hint" style="margin-top:8px;">Outcomes: ${esc((p.outcomes || []).join(" • "))}</p>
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
        <div class="glass-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip">${esc(c.provider)} • ${esc(c.tier)}</span>
            <span class="mono-accent">${c.hours} hrs</span>
          </div>
          <h3>${esc(c.name)}</h3>
          <p class="muted" style="margin-bottom:10px;">Cost: ${esc(c.cost)}</p>
          <button class="btn-${c.completed ? "secondary" : "ghost"}" data-cert-name="${esc(c.name)}" data-cert-next="${!c.completed}">
            ${c.completed ? "Completed (Click to Undo)" : "Mark as Completed"}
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
        toast("Certification progress updated in Document Store.");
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
        <div class="glass-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip chip-gold">${esc(c.ctc_range)}</span>
            <span class="chip ${eligible ? "chip-emerald" : ""}">${eligible ? `Eligible (CGPA ${cgpa.toFixed(2)} >= ${c.min_cgpa})` : `Min CGPA ${c.min_cgpa}`}</span>
          </div>
          <h3>${esc(c.tier)}</h3>
          <p class="muted">Target Companies: ${esc(c.examples.join(", "))}</p>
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
        <div class="glass-card">
          <span class="eyebrow">${esc(lvl.format)}</span>
          <h3>${esc(lvl.name)}</h3>
          <ul class="roadmap-list">${lvl.focus.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
          <p class="form-hint"><strong>Pro Tip:</strong> ${esc(lvl.pass_tip)}</p>
        </div>`
      )
      .join("");
  }

  // --- 14. Higher Studies ---
  function renderHigherStudies() {
    document.getElementById("higher-studies-grid").innerHTML = state.data.higher_studies
      .map(
        (h) => `
        <div class="glass-card">
          <div class="toolbar-row" style="margin-bottom:6px;">
            <span class="chip">${esc(h.exams)}</span>
            <span class="chip chip-gold">${esc(h.target_score)}</span>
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
    // Sliders live display
    ["coding", "math", "hardware", "systems", "design"].forEach((k) => {
      const input = document.querySelector(`#branch-wizard-form input[name="${k}"]`);
      const badge = document.getElementById(`val-${k}`);
      input.addEventListener("input", () => {
        badge.textContent = input.value;
      });
    });

    document.getElementById("branch-wizard-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      await runBranchWizard();
      toast("Branch compatibility recalculated.");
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
      toast("Flash News posted to Document Store.");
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
        toast(`Registered ${res.student.full_name} in SQLite.`);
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
        toast("Subject & grade saved to SQLite; CGPA updated.");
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
      toast("Hackathon blueprint added.");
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
      toast("Project added to build queue.");
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
