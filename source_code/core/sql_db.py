"""
Relational SQLite layer for structured academic data:
branches, students, subjects, grades, exam_questions, and exam_attempts.
"""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from core.advanced_python import GRADE_POINTS, SubjectGrade


class SQLAcademicDB:
    """Thread-safe SQLite repository with WAL mode and foreign-key enforcement."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()
        self._seed_if_empty()

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self.connection() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS branches (
                    code TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    short_idea TEXT NOT NULL,
                    core_focus TEXT NOT NULL,
                    avg_package_lpa TEXT NOT NULL,
                    growth_index INTEGER NOT NULL
                );

                CREATE TABLE IF NOT EXISTS students (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    roll_number TEXT UNIQUE NOT NULL,
                    full_name TEXT NOT NULL,
                    email TEXT NOT NULL,
                    branch_code TEXT NOT NULL REFERENCES branches(code),
                    current_semester INTEGER NOT NULL CHECK(current_semester BETWEEN 1 AND 8),
                    target_track TEXT NOT NULL DEFAULT 'Product Engineering',
                    created_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS subjects (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    code TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL,
                    branch_code TEXT NOT NULL REFERENCES branches(code),
                    semester INTEGER NOT NULL CHECK(semester BETWEEN 1 AND 8),
                    credits REAL NOT NULL CHECK(credits > 0)
                );

                CREATE TABLE IF NOT EXISTS grades (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
                    subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
                    grade TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE(student_id, subject_id)
                );

                CREATE TABLE IF NOT EXISTS exam_questions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    topic TEXT NOT NULL,
                    difficulty TEXT NOT NULL,
                    question TEXT NOT NULL,
                    option_a TEXT NOT NULL,
                    option_b TEXT NOT NULL,
                    option_c TEXT NOT NULL,
                    option_d TEXT NOT NULL,
                    correct_option TEXT NOT NULL CHECK(correct_option IN ('A','B','C','D')),
                    explanation TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS exam_attempts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
                    topic TEXT NOT NULL,
                    total_questions INTEGER NOT NULL,
                    correct_answers INTEGER NOT NULL,
                    score_percent REAL NOT NULL,
                    duration_seconds INTEGER NOT NULL,
                    submitted_at TEXT NOT NULL
                );
                """
            )

    def _seed_if_empty(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self.connection() as conn:
            branch_count = conn.execute("SELECT COUNT(*) FROM branches").fetchone()[0]
            if branch_count == 0:
                conn.executemany(
                    """
                    INSERT INTO branches (code, name, short_idea, core_focus, avg_package_lpa, growth_index)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    [
                        ("CSE", "Computer Science & Engineering", "Architecting software, distributed systems, algorithms, and intelligent products.", "DSA, OS, DBMS, Distributed Systems, Full-Stack & AI", "8 - 28 LPA", 96),
                        ("AIDS", "AI & Data Science", "Turning raw multimodal data into predictive models, GenAI agents, and analytics.", "ML, Deep Learning, Statistics, MLOps, NLP", "9 - 30 LPA", 98),
                        ("ECE", "Electronics & Communication", "Bridging silicon hardware, VLSI chip design, embedded IoT, and 5G/6G networks.", "VLSI, Embedded C, Digital Signal Processing, RF", "6 - 22 LPA", 91),
                        ("EEE", "Electrical & Electronics", "Powering EVs, smart grids, power electronics, and industrial control systems.", "Control Systems, Power Electronics, EV Drives", "5.5 - 18 LPA", 86),
                        ("MECH", "Mechanical & Robotics", "Designing precision machines, CAD/FEA, autonomous robotics, and thermal systems.", "CAD/CAM, Robotics, Thermodynamics, Mechatronics", "5 - 16 LPA", 84),
                        ("CIVIL", "Civil & Smart Infrastructure", "Engineering sustainable cities, structural BIM models, and green transport.", "Structural Analysis, BIM, Geotech, Urban Tech", "4.5 - 14 LPA", 80),
                    ],
                )

            student_count = conn.execute("SELECT COUNT(*) FROM students").fetchone()[0]
            if student_count == 0:
                conn.executemany(
                    """
                    INSERT INTO students (roll_number, full_name, email, branch_code, current_semester, target_track, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    [
                        ("DTI24CS001", "Aarav Sharma", "aarav.sharma@dti.edu", "CSE", 5, "FAANG & Distributed Systems", now),
                        ("DTI24AI014", "Ananya Nair", "ananya.nair@dti.edu", "AIDS", 4, "Applied GenAI & MLOps", now),
                        ("DTI24EC022", "Rohan Kulkarni", "rohan.k@dti.edu", "ECE", 6, "VLSI & Embedded Firmware", now),
                        ("A866109525019", "Vaibhava Krishna S K", "vaibhava.k@aset.amity.edu", "AIDS", 3, "Data Analytics & AI Systems", now),
                    ],
                )

            subj_count = conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0]
            if subj_count == 0:
                conn.executemany(
                    """
                    INSERT INTO subjects (code, name, branch_code, semester, credits)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    [
                        ("CS101", "Advanced Python & Problem Solving", "CSE", 1, 4.0),
                        ("MA101", "Discrete Mathematics & Linear Algebra", "CSE", 1, 4.0),
                        ("CS201", "Data Structures & Algorithms", "CSE", 2, 4.0),
                        ("CS204", "Object-Oriented Systems in Java", "CSE", 2, 3.0),
                        ("CS301", "Database Management Systems (SQL & NoSQL)", "CSE", 3, 4.0),
                        ("CS305", "Operating Systems & Concurrency", "CSE", 3, 4.0),
                        ("CS401", "Computer Networks & Cloud Architecture", "CSE", 4, 3.0),
                        ("CS501", "Full-Stack Web Engineering", "CSE", 5, 4.0),
                        ("AI201", "Statistical Foundations for Data Science", "AIDS", 2, 4.0),
                        ("AI301", "Machine Learning & Neural Networks", "AIDS", 3, 4.0),
                        ("AI401", "Generative AI & Vector Databases", "AIDS", 4, 4.0),
                        ("EC301", "Digital VLSI Design", "ECE", 3, 4.0),
                        ("EC401", "Embedded Systems & RTOS", "ECE", 4, 4.0),
                        ("CSE1035", "Fundamentals of Artificial Intelligence and Machine Learning", "AIDS", 3, 3.0),
                        ("CSE1041", "Programming in C and C++", "CSE", 1, 4.0),
                        ("CSE2001", "Data Structures and Algorithms (Fall 2026-27)", "CSE", 2, 4.0),
                        ("CSE2007", "Relational Database Management System", "CSE", 3, 3.0),
                        ("ECE1001", "Fundamentals of Electrical and Electronics Engineering", "ECE", 1, 4.0),
                        ("MAT1013", "Statistics and Probability", "AIDS", 1, 3.0),
                        ("PHY1004", "Engineering Physics", "CSE", 1, 3.0),
                    ],
                )

            grade_count = conn.execute("SELECT COUNT(*) FROM grades").fetchone()[0]
            if grade_count == 0:
                aarav_id = conn.execute("SELECT id FROM students WHERE roll_number='DTI24CS001'").fetchone()[0]
                ananya_id = conn.execute("SELECT id FROM students WHERE roll_number='DTI24AI014'").fetchone()[0]
                rohan_id = conn.execute("SELECT id FROM students WHERE roll_number='DTI24EC022'").fetchone()[0]
                vaibhava_id = conn.execute("SELECT id FROM students WHERE roll_number='A866109525019'").fetchone()[0]

                subj_map = {r["code"]: r["id"] for r in conn.execute("SELECT id, code FROM subjects")}
                seed_grades = [
                    (aarav_id, subj_map["CS101"], "O", now),
                    (aarav_id, subj_map["MA101"], "A+", now),
                    (aarav_id, subj_map["CS201"], "O", now),
                    (aarav_id, subj_map["CS204"], "A+", now),
                    (aarav_id, subj_map["CS301"], "O", now),
                    (aarav_id, subj_map["CS305"], "A", now),
                    (aarav_id, subj_map["CS401"], "A+", now),
                    (ananya_id, subj_map["AI201"], "O", now),
                    (ananya_id, subj_map["AI301"], "A+", now),
                    (ananya_id, subj_map["AI401"], "O", now),
                    (rohan_id, subj_map["EC301"], "A+", now),
                    (rohan_id, subj_map["EC401"], "A", now),
                    (vaibhava_id, subj_map["CSE1041"], "A+", now),
                    (vaibhava_id, subj_map["ECE1001"], "A+", now),
                    (vaibhava_id, subj_map["MAT1013"], "A+", now),
                    (vaibhava_id, subj_map["PHY1004"], "A", now),
                    (vaibhava_id, subj_map["CSE2001"], "A+", now),
                    (vaibhava_id, subj_map["CSE1035"], "O", now),
                    (vaibhava_id, subj_map["CSE2007"], "A", now),
                ]
                conn.executemany(
                    "INSERT INTO grades (student_id, subject_id, grade, updated_at) VALUES (?, ?, ?, ?)",
                    seed_grades,
                )

            q_count = conn.execute("SELECT COUNT(*) FROM exam_questions").fetchone()[0]
            if q_count == 0:
                conn.executemany(
                    """
                    INSERT INTO exam_questions
                    (topic, difficulty, question, option_a, option_b, option_c, option_d, correct_option, explanation)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    [
                        ("DSA & Algorithms", "Medium", "What is the worst-case time complexity of looking up a key in a balanced Binary Search Tree (AVL/Red-Black)?", "O(1)", "O(log n)", "O(n)", "O(n log n)", "B", "Self-balancing BSTs keep height O(log n), guaranteeing O(log n) search."),
                        ("DSA & Algorithms", "Easy", "Which data structure uses LIFO (Last-In, First-Out) ordering?", "Queue", "Min-Heap", "Stack", "Hash Table", "C", "A Stack pushes and pops from the top element in LIFO order."),
                        ("Advanced Python", "Medium", "In Python dataclasses, what does setting slots=True achieve?", "Prevents inheritance", "Eliminates per-instance __dict__ to reduce memory and speed up attribute access", "Automatically persists objects to SQLite", "Runs methods in parallel threads", "B", "slots=True generates __slots__, avoiding dynamic __dict__ overhead per instance."),
                        ("Advanced Python", "Hard", "Why does a Python decorator typically use @functools.wraps(fn)?", "To compile the function to C", "To preserve the wrapped function's __name__, __doc__, and metadata", "To cache return values indefinitely", "To bypass the GIL", "B", "functools.wraps copies metadata such as __name__ and __doc__ onto the wrapper function."),
                        ("Advanced Java", "Medium", "Which Java 17+ feature defines a concise immutable data carrier with auto-generated equals, hashCode, and toString?", "sealed interface", "record", "CompletableFuture", "Optional", "B", "Java records provide compact immutable data classes with canonical constructors and accessors."),
                        ("Advanced Java", "Medium", "Which Java utility enables non-blocking asynchronous composition of tasks?", "StringBuilder", "CompletableFuture", "ArrayList", "Scanner", "B", "CompletableFuture supports async chaining via thenApply, thenCompose, and allOf."),
                        ("SQL & Databases", "Easy", "Which SQL constraint guarantees that every value in a column matches a primary key in a parent table?", "UNIQUE", "CHECK", "FOREIGN KEY", "DEFAULT", "C", "FOREIGN KEY enforces referential integrity across related tables."),
                        ("SQL & Databases", "Medium", "Which database type is optimized for flexible, nested schema-less JSON/BSON documents?", "Relational SQL", "Document NoSQL (e.g., MongoDB)", "Time-series ledger", "Fixed-width CSV", "B", "Document databases like MongoDB store heterogeneous nested documents natively."),
                        ("Web & System Design", "Medium", "Which HTTP status code indicates a resource was successfully created on a REST API?", "200 OK", "201 Created", "204 No Content", "400 Bad Request", "B", "201 Created confirms that a POST request resulted in a newly created resource."),
                        ("Web & System Design", "Hard", "Why is database connection pooling or WAL mode used in concurrent web servers?", "To encrypt CSS files", "To allow concurrent reads and reduce lock/connection overhead", "To disable transactions", "To convert SQL into HTML", "B", "WAL mode in SQLite allows concurrent readers alongside a writer, improving throughput."),
                    ],
                )

    def health_check(self) -> dict[str, Any]:
        with self.connection() as conn:
            students = conn.execute("SELECT COUNT(*) FROM students").fetchone()[0]
            subjects = conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0]
            grades = conn.execute("SELECT COUNT(*) FROM grades").fetchone()[0]
            questions = conn.execute("SELECT COUNT(*) FROM exam_questions").fetchone()[0]
            attempts = conn.execute("SELECT COUNT(*) FROM exam_attempts").fetchone()[0]
        return {
            "engine": "SQLite",
            "version": sqlite3.sqlite_version,
            "path": str(self.db_path),
            "counts": {
                "students": students,
                "subjects": subjects,
                "grades": grades,
                "exam_questions": questions,
                "exam_attempts": attempts,
            },
        }

    # --- Queries & Mutations ---
    def list_branches(self) -> list[dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute("SELECT * FROM branches ORDER BY growth_index DESC").fetchall()
            return [dict(r) for r in rows]

    def list_students(self) -> list[dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute(
                """
                SELECT s.*, b.name AS branch_name
                FROM students s
                JOIN branches b ON b.code = s.branch_code
                ORDER BY s.id ASC
                """
            ).fetchall()
            return [dict(r) for r in rows]

    def get_student(self, student_id: int) -> dict[str, Any] | None:
        with self.connection() as conn:
            row = conn.execute(
                """
                SELECT s.*, b.name AS branch_name
                FROM students s
                JOIN branches b ON b.code = s.branch_code
                WHERE s.id = ?
                """,
                (student_id,),
            ).fetchone()
            return dict(row) if row else None

    def create_student(
        self, roll_number: str, full_name: str, email: str, branch_code: str, current_semester: int, target_track: str
    ) -> dict[str, Any]:
        now = datetime.now(timezone.utc).isoformat()
        with self.connection() as conn:
            cur = conn.execute(
                """
                INSERT INTO students (roll_number, full_name, email, branch_code, current_semester, target_track, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (roll_number.strip().upper(), full_name.strip(), email.strip(), branch_code.strip().upper(), int(current_semester), target_track.strip(), now),
            )
            new_id = cur.lastrowid
        return self.get_student(int(new_id))  # type: ignore[return-value]

    def list_subjects(self, branch_code: str | None = None) -> list[dict[str, Any]]:
        with self.connection() as conn:
            if branch_code:
                rows = conn.execute(
                    "SELECT * FROM subjects WHERE branch_code = ? ORDER BY semester, code",
                    (branch_code.upper(),),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM subjects ORDER BY branch_code, semester, code").fetchall()
            return [dict(r) for r in rows]

    def get_student_grade_records(self, student_id: int) -> list[SubjectGrade]:
        with self.connection() as conn:
            rows = conn.execute(
                """
                SELECT sub.code AS subject_code, sub.name AS subject_name,
                       sub.semester, sub.credits, g.grade
                FROM grades g
                JOIN subjects sub ON sub.id = g.subject_id
                WHERE g.student_id = ?
                ORDER BY sub.semester ASC, sub.code ASC
                """,
                (student_id,),
            ).fetchall()
            return [
                SubjectGrade(
                    subject_code=r["subject_code"],
                    subject_name=r["subject_name"],
                    semester=int(r["semester"]),
                    credits=float(r["credits"]),
                    grade=str(r["grade"]),
                )
                for r in rows
            ]

    def upsert_subject_and_grade(
        self,
        student_id: int,
        subject_code: str,
        subject_name: str,
        branch_code: str,
        semester: int,
        credits: float,
        grade: str,
    ) -> None:
        grade_clean = grade.strip().upper()
        if grade_clean not in GRADE_POINTS:
            raise ValueError(f"Invalid grade '{grade}'. Allowed: {', '.join(GRADE_POINTS.keys())}")
        now = datetime.now(timezone.utc).isoformat()
        code_clean = subject_code.strip().upper()
        with self.connection() as conn:
            existing = conn.execute("SELECT id FROM subjects WHERE code = ?", (code_clean,)).fetchone()
            if existing:
                subject_id = existing["id"]
                conn.execute(
                    "UPDATE subjects SET name = ?, semester = ?, credits = ? WHERE id = ?",
                    (subject_name.strip(), int(semester), float(credits), subject_id),
                )
            else:
                cur = conn.execute(
                    """
                    INSERT INTO subjects (code, name, branch_code, semester, credits)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (code_clean, subject_name.strip(), branch_code.strip().upper(), int(semester), float(credits)),
                )
                subject_id = cur.lastrowid

            conn.execute(
                """
                INSERT INTO grades (student_id, subject_id, grade, updated_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT(student_id, subject_id)
                DO UPDATE SET grade = excluded.grade, updated_at = excluded.updated_at
                """,
                (student_id, subject_id, grade_clean, now),
            )

    def delete_student_grade(self, student_id: int, subject_code: str) -> bool:
        with self.connection() as conn:
            cur = conn.execute(
                """
                DELETE FROM grades
                WHERE student_id = ?
                  AND subject_id = (SELECT id FROM subjects WHERE code = ?)
                """,
                (student_id, subject_code.strip().upper()),
            )
            return cur.rowcount > 0

    def list_exam_questions(self, topic: str | None = None, limit: int = 8) -> list[dict[str, Any]]:
        with self.connection() as conn:
            if topic and topic != "All":
                rows = conn.execute(
                    "SELECT * FROM exam_questions WHERE topic = ? ORDER BY RANDOM() LIMIT ?",
                    (topic, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM exam_questions ORDER BY RANDOM() LIMIT ?",
                    (limit,),
                ).fetchall()
            return [dict(r) for r in rows]

    def grade_and_save_exam(
        self,
        student_id: int | None,
        topic: str,
        answers: dict[str, str],
        duration_seconds: int,
    ) -> dict[str, Any]:
        if not answers:
            raise ValueError("No answers submitted.")
        q_ids = [int(k) for k in answers.keys()]
        placeholders = ",".join("?" for _ in q_ids)
        with self.connection() as conn:
            rows = conn.execute(
                f"SELECT * FROM exam_questions WHERE id IN ({placeholders})",
                q_ids,
            ).fetchall()
            review = []
            correct_count = 0
            for r in rows:
                chosen = str(answers.get(str(r["id"]), "")).upper()
                is_correct = chosen == r["correct_option"]
                if is_correct:
                    correct_count += 1
                review.append(
                    {
                        "id": r["id"],
                        "question": r["question"],
                        "chosen": chosen,
                        "correct": r["correct_option"],
                        "is_correct": is_correct,
                        "explanation": r["explanation"],
                    }
                )
            total = len(rows)
            pct = round((correct_count / total) * 100.0, 2) if total > 0 else 0.0
            now = datetime.now(timezone.utc).isoformat()
            conn.execute(
                """
                INSERT INTO exam_attempts
                (student_id, topic, total_questions, correct_answers, score_percent, duration_seconds, submitted_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (student_id, topic, total, correct_count, pct, int(duration_seconds), now),
            )
        return {
            "topic": topic,
            "total_questions": total,
            "correct_answers": correct_count,
            "score_percent": pct,
            "duration_seconds": duration_seconds,
            "review": review,
        }

    def list_exam_attempts(self, limit: int = 10) -> list[dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute(
                """
                SELECT a.*, COALESCE(s.full_name, 'Guest Candidate') AS student_name
                FROM exam_attempts a
                LEFT JOIN students s ON s.id = a.student_id
                ORDER BY a.id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [dict(r) for r in rows]
