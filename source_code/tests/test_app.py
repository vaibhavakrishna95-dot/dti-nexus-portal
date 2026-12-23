"""Automated integration tests for DTI Nexus Flask, SQLite, and Document Store."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from app import create_app


class DtiPortalTestCase(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.app = create_app(data_dir=Path(self.tmp.name))
        self.client = self.app.test_client()

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def _login(self, username: str = "vsk", password: str = "vsk"):
        return self.client.post("/login", data={"username": username, "password": password})

    def test_login_protection_and_auth_flow(self) -> None:
        unauth_home = self.client.get("/")
        self.assertEqual(unauth_home.status_code, 302)
        self.assertIn("/login", unauth_home.headers["Location"])

        unauth_api = self.client.get("/api/bootstrap")
        self.assertEqual(unauth_api.status_code, 401)

        login_page = self.client.get("/login")
        self.assertEqual(login_page.status_code, 200)
        self.assertIn(b"Sign In", login_page.data)

        bad = self._login("vsk", "wrong")
        self.assertEqual(bad.status_code, 401)
        self.assertIn(b"Invalid username or password", bad.data)

        ok = self._login("vsk", "vsk")
        self.assertEqual(ok.status_code, 302)

        home = self.client.get("/")
        self.assertEqual(home.status_code, 200)
        self.assertIn(b"DTI Nexus", home.data)
        # Verify redesigned UI tools and clean theme (no neural-grid canvas)
        self.assertNotIn(b"tech-bg-canvas", home.data)
        self.assertIn(b"pct-cgpa-input", home.data)
        self.assertIn(b"elig-cgpa-input", home.data)
        self.assertIn(b"quick-interest-select", home.data)

        out = self.client.get("/logout")
        self.assertEqual(out.status_code, 302)
        self.assertEqual(self.client.get("/").status_code, 302)

        bad_vaishnavi = self._login("Vaishnavi", "wrongpass")
        self.assertEqual(bad_vaishnavi.status_code, 401)

        ok_vaishnavi = self._login("Vaishnavi", "vaishnavi@28")
        self.assertEqual(ok_vaishnavi.status_code, 302)

        home_vaishnavi = self.client.get("/")
        self.assertEqual(home_vaishnavi.status_code, 200)
        self.assertIn(b"User: Vaishnavi", home_vaishnavi.data)

    def test_index_and_health(self) -> None:
        self._login()
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        self.assertIn(b"DTI Nexus", res.data)

        health = self.client.get("/api/health").get_json()
        self.assertTrue(health["ok"])
        self.assertEqual(health["sql"]["engine"], "SQLite")
        self.assertGreaterEqual(health["docstore"]["total_documents"], 30)

    def test_bootstrap_contains_all_modules(self) -> None:
        self._login()
        boot = self.client.get("/api/bootstrap").get_json()
        self.assertTrue(boot["ok"])
        data = boot["data"]
        for key in (
            "branches",
            "students",
            "flash_news",
            "future_scope",
            "branch_blueprints",
            "roadmaps",
            "learning_apps",
            "hackathons",
            "projects",
            "certifications",
            "companies",
            "interview_levels",
            "higher_studies",
        ):
            self.assertIn(key, data)
            self.assertGreater(len(data[key]), 0)

    def test_student_cgpa_crud(self) -> None:
        self._login()
        created = self.client.post(
            "/api/students",
            json={
                "roll_number": "DTI26CS777",
                "full_name": "Priya Verma",
                "email": "priya@dti.edu",
                "branch_code": "CSE",
                "current_semester": 3,
            },
        ).get_json()
        self.assertTrue(created["ok"])
        sid = created["student"]["id"]

        upsert = self.client.post(
            f"/api/students/{sid}/grades",
            json={
                "subject_code": "CS901",
                "subject_name": "Systems Programming",
                "semester": 3,
                "credits": 4.0,
                "grade": "O",
            },
        ).get_json()
        self.assertTrue(upsert["ok"])
        self.assertEqual(upsert["report"]["cgpa"], 10.0)

        upsert2 = self.client.post(
            f"/api/students/{sid}/grades",
            json={
                "subject_code": "CS902",
                "subject_name": "Cloud Architecture",
                "semester": 4,
                "credits": 4.0,
                "grade": "A",
            },
        ).get_json()
        self.assertTrue(upsert2["ok"])
        breakdown = upsert2["report"]["semester_breakdown"]
        self.assertEqual(len(breakdown), 2)
        self.assertEqual(breakdown[0]["semester"], 3)
        self.assertEqual(breakdown[0]["sgpa"], 10.0)
        self.assertEqual(breakdown[0]["cumulative_cgpa"], 10.0)
        self.assertEqual(breakdown[1]["semester"], 4)
        self.assertEqual(breakdown[1]["sgpa"], 8.0)
        self.assertEqual(breakdown[1]["cumulative_cgpa"], 9.0)

        self.client.delete(f"/api/students/{sid}/grades/CS902")
        deleted = self.client.delete(f"/api/students/{sid}/grades/CS901").get_json()
        self.assertTrue(deleted["deleted"])
        self.assertEqual(deleted["report"]["cgpa"], 0.0)

    def test_exam_flow(self) -> None:
        self._login()
        q_res = self.client.get("/api/exam/questions?limit=3").get_json()
        self.assertTrue(q_res["ok"])
        answers = {str(q["id"]): "B" for q in q_res["questions"]}
        sub = self.client.post(
            "/api/exam/submit",
            json={"topic": "All", "answers": answers, "duration_seconds": 42},
        ).get_json()
        self.assertTrue(sub["ok"])
        self.assertEqual(sub["result"]["total_questions"], len(q_res["questions"]))

    def test_branch_wizard_and_docstore_writes(self) -> None:
        self._login()
        rec = self.client.post(
            "/api/branch/recommend",
            json={"coding": 5, "math": 5, "hardware": 1, "systems": 4, "design": 2},
        ).get_json()
        self.assertTrue(rec["ok"])
        self.assertIn(rec["recommendations"][0]["code"], ("CSE", "AIDS"))

        news = self.client.post(
            "/api/news",
            json={"tag": "TECH", "title": "Test Alert", "summary": "Live update"},
        ).get_json()
        self.assertTrue(news["ok"])

    def test_courses_catalog_and_marks_calculation(self) -> None:
        self._login()

        home = self.client.get("/")
        self.assertEqual(home.status_code, 200)
        self.assertNotIn(b"Sapthagiri", home.data)
        self.assertNotIn(b"Bengaluru", home.data)
        self.assertIn(b"sec-courses", home.data)
        self.assertIn(b"sec-marks", home.data)
        self.assertIn(b"grade-statement-sheet", home.data)
        self.assertNotIn(b"How CGPA &amp; Grades Are Calculated", home.data)

        # 0. Semester Grade Statements for all 10 students & per-semester download
        stmts = self.client.get("/api/statements").get_json()
        self.assertTrue(stmts["ok"])
        self.assertEqual(len(stmts["statements"]), 10)
        vaib = stmts["statements"][0]
        self.assertEqual(vaib["enrolment_no"], "A866109525019")
        self.assertEqual(vaib["semesters"][1]["sgpa"], 8.62)
        dl = self.client.get("/api/statements/download?enrolment_no=A866109525019&sem=SEM2")
        self.assertEqual(dl.status_code, 200)
        self.assertIn(b"SEMESTER GRADE STATEMENT", dl.data)
        self.assertNotIn(b"Sapthagiri", dl.data)
        self.assertIn(b"8.62", dl.data)

        # 1. Courses catalog endpoint
        cat = self.client.get("/api/courses?q=CSE1035").get_json()
        self.assertTrue(cat["ok"])
        self.assertEqual(cat["matched_unique"], 1)
        self.assertGreaterEqual(cat["total_unique"], 100)
        self.assertEqual(cat["courses"][0]["code"], "CSE1035")

        # 2. Semesters & SEM1 benchmark endpoint
        sems = self.client.get("/api/marks/semesters").get_json()
        self.assertTrue(sems["ok"])
        self.assertEqual(sems["student_profile"]["enrollment_no"], "A866109525019")
        self.assertIn("FALL 2026-27", sems["semesters"])
        self.assertEqual(len(sems["sem1_benchmark"]["cohort"]), 13)

        # 3. Video exact case: CSE1035 CA1 45/50 @ weightage 20 -> 18.00 / 100
        video_calc = self.client.post(
            "/api/marks/calculate",
            json={
                "components": [{"name": "CA1", "actual": 45, "max_marks": 50, "weightage": 20}],
                "grading_type": "Relative",
                "credits": 3,
            },
        ).get_json()
        self.assertTrue(video_calc["ok"])
        rep = video_calc["report"]
        self.assertEqual(rep["components"][0]["converted"], 18.0)
        self.assertEqual(rep["grand_total"], 18.0)
        self.assertTrue(rep["is_partial"])
        self.assertEqual(rep["current_pace_percent"], 90.0)

        # 4. Full SEM1 Physics 150->60 + Lab(30) + Int(10) case: 112/150*60 + 28 + 7 = 79.8 -> 80
        phy_calc = self.client.post(
            "/api/marks/calculate",
            json={
                "components": [
                    {"name": "CA1+CA2+FAT", "actual": 112, "max_marks": 150, "weightage": 60},
                    {"name": "Lab", "actual": 28, "max_marks": 30, "weightage": 30},
                    {"name": "Internal", "actual": 7, "max_marks": 10, "weightage": 10},
                ],
                "grading_type": "Absolute",
                "credits": 3,
            },
        ).get_json()
        self.assertTrue(phy_calc["ok"])
        self.assertEqual(phy_calc["report"]["grand_total"], 79.8)
        self.assertEqual(phy_calc["report"]["rounded_total"], 80)
        self.assertEqual(phy_calc["report"]["active_grade"], "A")
        self.assertFalse(phy_calc["report"]["is_partial"])


if __name__ == "__main__":
    unittest.main()
