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

    def test_index_and_health(self) -> None:
        res = self.client.get("/")
        self.assertEqual(res.status_code, 200)
        self.assertIn(b"DTI Nexus", res.data)

        health = self.client.get("/api/health").get_json()
        self.assertTrue(health["ok"])
        self.assertEqual(health["sql"]["engine"], "SQLite")
        self.assertGreaterEqual(health["docstore"]["total_documents"], 30)

    def test_bootstrap_contains_all_modules(self) -> None:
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


if __name__ == "__main__":
    unittest.main()
