"""
DTI Engineering & Career Intelligence Portal — Flask Server.
Combines:
  - Advanced Python (dataclasses, decorators, concurrent aggregation)
  - Advanced Java Analytics Bridge (DtiAnalyticsServer)
  - SQLite Relational Database (students, branches, subjects, grades, exams)
  - MongoDB-compatible Document Store (news, roadmaps, hackathons, companies, etc.)
"""

from __future__ import annotations

import hmac
import os
from pathlib import Path
from typing import Any

from flask import Flask, Response, jsonify, redirect, render_template, request, session, url_for

from core.advanced_python import (
    GRADE_POINTS,
    JavaEngineBridge,
    SubjectGrade,
    classify_cgpa,
    measure_latency,
    require_json_fields,
    run_concurrent_tasks,
)
from core.doc_store import MongoDocumentStore
from core.marks_engine import (
    calculate_course_marks,
    get_semesters_and_marks_payload,
    load_sem1_benchmark,
    query_courses,
)
from core.sql_db import SQLAcademicDB

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
AUTH_USERS: dict[str, tuple[str, str]] = {
    "vsk": ("vsk", os.environ.get("PORTAL_PASSWORD", "vsk")),
    "vaishnavi": ("Vaishnavi", os.environ.get("PORTAL_VAISHNAVI_PASSWORD", "vaishnavi@28")),
}
if os.environ.get("PORTAL_USERNAME") and os.environ.get("PORTAL_PASSWORD"):
    custom_user = os.environ["PORTAL_USERNAME"].strip()
    if custom_user:
        AUTH_USERS[custom_user.lower()] = (custom_user, os.environ["PORTAL_PASSWORD"])


def create_app(data_dir: Path | None = None) -> Flask:
    app = Flask(__name__, template_folder=str(BASE_DIR / "templates"), static_folder=str(BASE_DIR / "static"))
    app.secret_key = os.environ.get("SECRET_KEY", "dti-nexus-portal-secret-vsk-2026")
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
    target_data = data_dir or DATA_DIR

    sql_db = SQLAcademicDB(target_data / "dti_academic.db")
    doc_store = MongoDocumentStore(target_data / "docstore")
    java_bridge = JavaEngineBridge(BASE_DIR / "java_engine")

    app.config["SQL_DB"] = sql_db
    app.config["DOC_STORE"] = doc_store
    app.config["JAVA_BRIDGE"] = java_bridge

    @app.before_request
    def require_login() -> Any:
        if request.path.startswith("/static/") or request.path in ("/login", "/logout", "/api/health"):
            return None
        if session.get("logged_in"):
            return None
        if request.path.startswith("/api/"):
            return jsonify({"ok": False, "error": "Authentication required"}), 401
        return redirect(url_for("login", next=request.path))

    @app.route("/login", methods=["GET", "POST"])
    def login() -> Any:
        if request.method == "GET":
            if session.get("logged_in"):
                return redirect(url_for("index"))
            return render_template("login.html", error=None, username="")

        payload = request.get_json(silent=True) if request.is_json else request.form
        username = str((payload or {}).get("username", "")).strip()
        password = str((payload or {}).get("password", ""))

        user_entry = AUTH_USERS.get(username.lower())
        expected_name, expected_pass = user_entry if user_entry else ("", "")
        valid_user = bool(user_entry)
        valid_pass = hmac.compare_digest(password, expected_pass) if valid_user else hmac.compare_digest(password, "__invalid__")
        if valid_user and valid_pass:
            session["logged_in"] = True
            session["username"] = expected_name
            next_url = str((payload or {}).get("next") or request.args.get("next") or "/")
            if not next_url.startswith("/") or next_url.startswith("//"):
                next_url = "/"
            if request.is_json:
                return jsonify({"ok": True, "redirect": next_url})
            return redirect(next_url)

        err = "Invalid username or password."
        if request.is_json:
            return jsonify({"ok": False, "error": err}), 401
        return render_template("login.html", error=err, username=username), 401

    @app.route("/logout", methods=["GET", "POST"])
    def logout() -> Any:
        session.clear()
        if request.is_json:
            return jsonify({"ok": True, "redirect": url_for("login")})
        return redirect(url_for("login"))

    @app.get("/")
    def index() -> str:
        return render_template("index.html", username=session.get("username", "User"))

    @app.get("/api/health")
    @measure_latency
    def health() -> Any:
        telemetry = run_concurrent_tasks(
            {
                "sql": sql_db.health_check,
                "docstore": doc_store.health_check,
                "java": java_bridge.status,
            }
        )
        return jsonify({"ok": True, "server": "Flask + Python 3.14", **telemetry})

    @app.get("/api/bootstrap")
    @measure_latency
    def bootstrap() -> Any:
        """Concurrently fetch all 14 DTI modules for initial dashboard render."""
        data = run_concurrent_tasks(
            {
                "branches": sql_db.list_branches,
                "students": sql_db.list_students,
                "subjects": sql_db.list_subjects,
                "exam_attempts": lambda: sql_db.list_exam_attempts(10),
                "flash_news": lambda: doc_store.collection("flash_news").find(),
                "future_scope": lambda: doc_store.collection("future_scope").find(),
                "branch_blueprints": lambda: doc_store.collection("branch_blueprints").find(),
                "roadmaps": lambda: doc_store.collection("roadmaps").find(),
                "learning_apps": lambda: doc_store.collection("learning_apps").find(),
                "hackathons": lambda: doc_store.collection("hackathons").find(),
                "projects": lambda: doc_store.collection("projects").find(),
                "certifications": lambda: doc_store.collection("certifications").find(),
                "companies": lambda: doc_store.collection("companies").find(),
                "interview_levels": lambda: doc_store.collection("interview_levels").find(),
                "higher_studies": lambda: doc_store.collection("higher_studies").find(),
                "marks_portal": get_semesters_and_marks_payload,
                "course_catalog": lambda: query_courses(limit=150),
                "system": lambda: {
                    "sql": sql_db.health_check(),
                    "docstore": doc_store.health_check(),
                    "java": java_bridge.status(),
                    "grade_scale": GRADE_POINTS,
                },
            }
        )
        return jsonify({"ok": True, "data": data})

    # --- Flash News (Document Store) ---
    @app.post("/api/news")
    @require_json_fields("tag", "title", "summary")
    def add_news() -> Any:
        payload = request.get_json()
        doc = doc_store.collection("flash_news").insert_one(
            {
                "tag": str(payload["tag"]).upper()[:18],
                "title": str(payload["title"]).strip(),
                "summary": str(payload["summary"]).strip(),
                "date": str(payload.get("date", "2026-12-17")),
                "priority": str(payload.get("priority", "high")),
            }
        )
        return jsonify({"ok": True, "item": doc}), 201

    # --- Branch Selector Scorer (Python + Document Store) ---
    @app.post("/api/branch/recommend")
    @require_json_fields("coding", "math", "hardware", "systems", "design")
    def recommend_branch() -> Any:
        prefs = request.get_json()
        blueprints = doc_store.collection("branch_blueprints").find()
        scored = []
        for bp in blueprints:
            w = bp.get("weights", {})
            raw_score = sum(float(prefs.get(k, 3)) * float(w.get(k, 3)) for k in ("coding", "math", "hardware", "systems", "design"))
            max_possible = sum(5.0 * float(w.get(k, 3)) for k in ("coding", "math", "hardware", "systems", "design"))
            match_pct = round((raw_score / max_possible) * 100.0, 1) if max_possible > 0 else 0.0
            scored.append({"code": bp["code"], "title": bp["title"], "match_percent": match_pct, "ideal_for": bp["ideal_for"]})
        scored.sort(key=lambda x: x["match_percent"], reverse=True)
        return jsonify({"ok": True, "recommendations": scored})

    # --- Students & SQL CGPA Engine ---
    @app.post("/api/students")
    @require_json_fields("roll_number", "full_name", "email", "branch_code", "current_semester")
    def create_student() -> Any:
        p = request.get_json()
        try:
            student = sql_db.create_student(
                roll_number=p["roll_number"],
                full_name=p["full_name"],
                email=p["email"],
                branch_code=p["branch_code"],
                current_semester=int(p["current_semester"]),
                target_track=p.get("target_track", "Product Engineering"),
            )
            return jsonify({"ok": True, "student": student}), 201
        except Exception as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/students/<int:student_id>/cgpa")
    def student_cgpa(student_id: int) -> Any:
        student = sql_db.get_student(student_id)
        if not student:
            return jsonify({"ok": False, "error": "Student not found"}), 404
        records = sql_db.get_student_grade_records(student_id)
        report = java_bridge.compute_cgpa_via_java_or_python(
            student_id=student_id,
            student_name=student["full_name"],
            branch_code=student["branch_code"],
            records=records,
        )
        return jsonify({"ok": True, "student": student, "report": report.to_dict()})

    @app.post("/api/students/<int:student_id>/grades")
    @require_json_fields("subject_code", "subject_name", "semester", "credits", "grade")
    def upsert_grade(student_id: int) -> Any:
        student = sql_db.get_student(student_id)
        if not student:
            return jsonify({"ok": False, "error": "Student not found"}), 404
        p = request.get_json()
        try:
            sql_db.upsert_subject_and_grade(
                student_id=student_id,
                subject_code=p["subject_code"],
                subject_name=p["subject_name"],
                branch_code=p.get("branch_code", student["branch_code"]),
                semester=int(p["semester"]),
                credits=float(p["credits"]),
                grade=p["grade"],
            )
            records = sql_db.get_student_grade_records(student_id)
            report = java_bridge.compute_cgpa_via_java_or_python(
                student_id=student_id,
                student_name=student["full_name"],
                branch_code=student["branch_code"],
                records=records,
            )
            return jsonify({"ok": True, "report": report.to_dict()})
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.delete("/api/students/<int:student_id>/grades/<subject_code>")
    def delete_grade(student_id: int, subject_code: str) -> Any:
        student = sql_db.get_student(student_id)
        if not student:
            return jsonify({"ok": False, "error": "Student not found"}), 404
        deleted = sql_db.delete_student_grade(student_id, subject_code)
        records = sql_db.get_student_grade_records(student_id)
        report = java_bridge.compute_cgpa_via_java_or_python(
            student_id=student_id,
            student_name=student["full_name"],
            branch_code=student["branch_code"],
            records=records,
        )
        return jsonify({"ok": True, "deleted": deleted, "report": report.to_dict()})

    @app.post("/api/cgpa/simulate")
    @require_json_fields("subjects")
    def simulate_cgpa() -> Any:
        items = [
            SubjectGrade(
                subject_code=str(s.get("subject_code", f"SUB{idx+1}")),
                subject_name=str(s.get("subject_name", f"Subject {idx+1}")),
                semester=int(s.get("semester", 1)),
                credits=float(s.get("credits", 3.0)),
                grade=str(s.get("grade", "A")),
            )
            for idx, s in enumerate(request.get_json()["subjects"])
        ]
        report = java_bridge.compute_cgpa_via_java_or_python(0, "Simulation", "ALL", items)
        return jsonify({"ok": True, "report": report.to_dict(), "classification": classify_cgpa(report.cgpa)})

    # --- Course Catalog & Marks Calculation Engine ---
    @app.get("/api/courses")
    def list_courses_catalog() -> Any:
        q = request.args.get("q", "")
        category = request.args.get("category", "ALL")
        dataset = request.args.get("dataset", "ALL")
        limit = min(600, max(10, int(request.args.get("limit", 200))))
        return jsonify({"ok": True, **query_courses(query=q, category=category, dataset=dataset, limit=limit)})

    @app.get("/api/marks/semesters")
    def marks_semesters() -> Any:
        return jsonify({"ok": True, **get_semesters_and_marks_payload()})

    @app.post("/api/marks/calculate")
    @require_json_fields("components")
    def calculate_marks_route() -> Any:
        p = request.get_json()
        try:
            report = calculate_course_marks(
                raw_components=list(p["components"]),
                grading_type=str(p.get("grading_type", "Relative")),
                class_mean=float(p.get("class_mean", 75.0)),
                class_std=float(p.get("class_std", 10.0)),
                credits=float(p.get("credits", 3.0)),
            )
            return jsonify({"ok": True, "report": report})
        except (TypeError, ValueError) as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    @app.get("/api/statements")
    def list_statements() -> Any:
        sem1 = load_sem1_benchmark()
        return jsonify({"ok": True, "statements": sem1.get("student_statements", [])})

    @app.get("/api/statements/download")
    def download_statement() -> Any:
        enrol = request.args.get("enrolment_no", "A866109525019").strip().upper()
        sem_key = request.args.get("sem", "SEM2").strip().upper()
        sem1 = load_sem1_benchmark()
        statements = sem1.get("student_statements", [])
        student = next((s for s in statements if s["enrolment_no"].upper() == enrol), statements[0] if statements else None)
        if not student:
            return jsonify({"ok": False, "error": "Student statement not found"}), 404
        sem = next((sm for sm in student["semesters"] if sm["sem_key"].upper() == sem_key), student["semesters"][-1])
        html_doc = render_template("statement_download.html", student=student, sem=sem)
        filename = f"{student['enrolment_no']}_{sem['sem_key']}_Grade_Statement.html"
        return Response(
            html_doc,
            mimetype="text/html",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )

    # --- Exam Conduction (SQLite) ---
    @app.get("/api/exam/questions")
    def get_exam_questions() -> Any:
        topic = request.args.get("topic", "All")
        limit = min(20, max(1, int(request.args.get("limit", 6))))
        raw = sql_db.list_exam_questions(topic=topic, limit=limit)
        safe_questions = [
            {
                "id": q["id"],
                "topic": q["topic"],
                "difficulty": q["difficulty"],
                "question": q["question"],
                "options": {
                    "A": q["option_a"],
                    "B": q["option_b"],
                    "C": q["option_c"],
                    "D": q["option_d"],
                },
            }
            for q in raw
        ]
        return jsonify({"ok": True, "questions": safe_questions})

    @app.post("/api/exam/submit")
    @require_json_fields("answers")
    def submit_exam() -> Any:
        p = request.get_json()
        try:
            result = sql_db.grade_and_save_exam(
                student_id=p.get("student_id"),
                topic=str(p.get("topic", "Mixed Technical")),
                answers=p["answers"],
                duration_seconds=int(p.get("duration_seconds", 0)),
            )
            return jsonify({"ok": True, "result": result, "recent_attempts": sql_db.list_exam_attempts(10)})
        except ValueError as exc:
            return jsonify({"ok": False, "error": str(exc)}), 400

    # --- Hackathon Idea & Project Tracker & Certifications (Document Store) ---
    @app.post("/api/hackathons")
    @require_json_fields("title", "theme", "mvp_scope")
    def add_hackathon() -> Any:
        p = request.get_json()
        doc = doc_store.collection("hackathons").insert_one(
            {
                "title": str(p["title"]).strip(),
                "theme": str(p["theme"]).strip(),
                "difficulty": str(p.get("difficulty", "Intermediate")),
                "stack": p.get("stack", ["Python Flask", "SQLite", "JavaScript"]),
                "mvp_scope": str(p["mvp_scope"]).strip(),
                "judging_edge": str(p.get("judging_edge", "Working end-to-end prototype with clean UX.")),
            }
        )
        return jsonify({"ok": True, "item": doc}), 201

    @app.post("/api/projects")
    @require_json_fields("name", "level")
    def add_project() -> Any:
        p = request.get_json()
        doc = doc_store.collection("projects").insert_one(
            {
                "name": str(p["name"]).strip(),
                "level": str(p["level"]).strip(),
                "stack": p.get("stack", ["Python", "SQLite", "CSS/JS"]),
                "outcomes": p.get("outcomes", ["Production architecture", "Automated tests"]),
                "status": str(p.get("status", "In Progress")),
            }
        )
        return jsonify({"ok": True, "item": doc}), 201

    @app.post("/api/certifications/toggle")
    @require_json_fields("name", "completed")
    def toggle_certification() -> Any:
        p = request.get_json()
        updated = doc_store.collection("certifications").update_one(
            {"name": p["name"]},
            {"$set": {"completed": bool(p["completed"])}},
        )
        return jsonify({"ok": updated, "certifications": doc_store.collection("certifications").find()})

    return app


app = create_app()

if __name__ == "__main__":
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "5050"))
    app.run(host=host, port=port, debug=False)
