"""
Marks Conversion, Course Catalog & Relative/Absolute Grading Engine.
Supports:
  - Component-level conversion: Converted = (Actual / Max Marks) * Weightage
  - Standard presets: UG_INTEGRATED, UG_THEORY, UG_LAB, and SEM1 Excel schemes
  - Absolute 10-point grading (O, A+, A, B+, B, C, P, F)
  - Relative grading via class mean (mu) and standard deviation (sigma) z-score bands
  - Course catalog search & semester registration presets
"""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from core.advanced_python import GRADE_POINTS

DATASETS_DIR = Path(__file__).resolve().parent / "datasets"

ABSOLUTE_BANDS: list[tuple[float, str, float, str]] = [
    (90.0, "O", 10.0, "Outstanding (90 - 100)"),
    (80.0, "A+", 9.0, "Excellent (80 - 89)"),
    (70.0, "A", 8.0, "Very Good (70 - 79)"),
    (60.0, "B+", 7.0, "Good (60 - 69)"),
    (55.0, "B", 6.0, "Above Average (55 - 59)"),
    (50.0, "C", 5.0, "Average (50 - 54)"),
    (40.0, "P", 4.0, "Pass (40 - 49)"),
    (0.0, "F", 0.0, "Fail (< 40)"),
]

SCHEME_PRESETS: dict[str, dict[str, Any]] = {
    "ug_integrated": {
        "label": "UG_INTEGRATED (CA1 20 + CA2 20 + Lab 20 + FAT 40 = 100)",
        "course_type": "UG_INTEGRATED",
        "description": "Standard integrated theory+lab course: CA1 & CA2 (50 -> 20 each), Lab/Internal (20), FAT (100 -> 40).",
        "components": [
            {"name": "CA1", "actual": 45, "max_marks": 50, "weightage": 20},
            {"name": "CA2", "actual": 40, "max_marks": 50, "weightage": 20},
            {"name": "Lab / Internal", "actual": 18, "max_marks": 20, "weightage": 20},
            {"name": "FAT (End-Sem)", "actual": 80, "max_marks": 100, "weightage": 40},
        ],
    },
    "ug_theory": {
        "label": "UG_THEORY (CA1 15 + CA2 15 + IA 10 + End-Sem 60 = 100)",
        "course_type": "UG_THEORY",
        "description": "Pure theory course: CA1+CA2 converted to 30, Assignment/Quiz 10, End-Semester 60.",
        "components": [
            {"name": "CA1", "actual": 42, "max_marks": 50, "weightage": 15},
            {"name": "CA2", "actual": 38, "max_marks": 50, "weightage": 15},
            {"name": "IA / Assignment", "actual": 9, "max_marks": 10, "weightage": 10},
            {"name": "End-Semester", "actual": 78, "max_marks": 100, "weightage": 60},
        ],
    },
    "ug_lab": {
        "label": "UG_LAB (Continuous Lab 50 + Lab FAT/Viva 50 = 100)",
        "course_type": "UG_LAB",
        "description": "Practical lab course split equally between continuous weekly lab records and final lab FAT/viva.",
        "components": [
            {"name": "Continuous Lab", "actual": 44, "max_marks": 50, "weightage": 50},
            {"name": "Lab FAT / Viva", "actual": 43, "max_marks": 50, "weightage": 50},
        ],
    },
    "sem1_phy_150_60": {
        "label": "SEM1 Physics (150->60 Theory + Lab 30 + Int 10 = 100)",
        "course_type": "UG_INTEGRATED",
        "description": "Exact SEM1.xlsx Physics formula: (CA1+CA2+FAT)*60/150 + Lab(30) + Internal(10).",
        "components": [
            {"name": "CA1", "actual": 25, "max_marks": 50, "weightage": 20},
            {"name": "CA2", "actual": 18, "max_marks": 50, "weightage": 20},
            {"name": "FAT", "actual": 36, "max_marks": 50, "weightage": 20},
            {"name": "Physics Lab", "actual": 28, "max_marks": 30, "weightage": 30},
            {"name": "Internal / Quiz", "actual": 6, "max_marks": 10, "weightage": 10},
        ],
    },
    "sem1_cse_180": {
        "label": "SEM1 CSE (150 Theory + 30 Internal = 180 -> 100%)",
        "course_type": "UG_INTEGRATED",
        "description": "Exact SEM1.xlsx CSE formula: (CA1+CA2+FAT + Internal_30) / 180 * 100.",
        "components": [
            {"name": "CA1", "actual": 28, "max_marks": 50, "weightage": 27.78},
            {"name": "CA2", "actual": 20, "max_marks": 50, "weightage": 27.78},
            {"name": "FAT", "actual": 43, "max_marks": 50, "weightage": 27.78},
            {"name": "CSE Internal", "actual": 29, "max_marks": 30, "weightage": 16.66},
        ],
    },
    "sem1_mat_240": {
        "label": "SEM1 Math (150 Theory + 90 Lab/Quiz = 240 -> 100%)",
        "course_type": "UG_INTEGRATED",
        "description": "Exact SEM1.xlsx MAT formula: (CA1+CA2+FAT + 90-pt Lab/Quiz) / 240 * 100.",
        "components": [
            {"name": "CA1", "actual": 47, "max_marks": 50, "weightage": 20.83},
            {"name": "CA2", "actual": 39, "max_marks": 50, "weightage": 20.83},
            {"name": "FAT", "actual": 13, "max_marks": 50, "weightage": 20.84},
            {"name": "Math Lab + Quiz", "actual": 70, "max_marks": 90, "weightage": 37.5},
        ],
    },
}


@dataclass(frozen=True, slots=True)
class ComponentResult:
    name: str
    actual: float
    max_marks: float
    weightage: float
    converted: float
    percentage: float
    formula: str


def absolute_grade_for_score(score: float) -> tuple[str, float, str]:
    rounded = round(float(score), 2)
    for threshold, letter, points, band in ABSOLUTE_BANDS:
        if rounded >= threshold:
            return letter, points, band
    return "F", 0.0, "Fail (< 40)"


def relative_grade_for_score(score: float, class_mean: float = 75.0, class_std: float = 10.0) -> dict[str, Any]:
    std = max(1.0, float(class_std))
    mean = float(class_mean)
    z = round((float(score) - mean) / std, 2)

    if score < 40.0:
        letter = "F"
        rule = "Below minimum passing threshold (40.0)"
    elif z >= 1.5:
        letter = "O"
        rule = f"z >= +1.50 (>= {mean + 1.5 * std:.1f})"
    elif z >= 0.8:
        letter = "A+"
        rule = f"+0.80 <= z < +1.50 ({mean + 0.8 * std:.1f} - {mean + 1.5 * std:.1f})"
    elif z >= 0.2:
        letter = "A"
        rule = f"+0.20 <= z < +0.80 ({mean + 0.2 * std:.1f} - {mean + 0.8 * std:.1f})"
    elif z >= -0.4:
        letter = "B+"
        rule = f"-0.40 <= z < +0.20 ({mean - 0.4 * std:.1f} - {mean + 0.2 * std:.1f})"
    elif z >= -1.0:
        letter = "B"
        rule = f"-1.00 <= z < -0.40 ({mean - 1.0 * std:.1f} - {mean - 0.4 * std:.1f})"
    elif z >= -1.5:
        letter = "C"
        rule = f"-1.50 <= z < -1.00 ({mean - 1.5 * std:.1f} - {mean - 1.0 * std:.1f})"
    else:
        letter = "P"
        rule = f"Pass floor (>= 40.0, z < -1.50)"

    return {
        "grade": letter,
        "grade_point": GRADE_POINTS[letter],
        "z_score": z,
        "class_mean": round(mean, 2),
        "class_std": round(std, 2),
        "band_rule": rule,
        "cutoffs": {
            "O": round(min(100.0, mean + 1.5 * std), 1),
            "A+": round(min(100.0, mean + 0.8 * std), 1),
            "A": round(min(100.0, mean + 0.2 * std), 1),
            "B+": round(max(40.0, mean - 0.4 * std), 1),
            "B": round(max(40.0, mean - 1.0 * std), 1),
            "C": round(max(40.0, mean - 1.5 * std), 1),
            "P": 40.0,
        },
    }


def calculate_course_marks(
    raw_components: list[dict[str, Any]],
    grading_type: str = "Relative",
    class_mean: float = 75.0,
    class_std: float = 10.0,
    credits: float = 3.0,
) -> dict[str, Any]:
    """Convert raw component marks into weighted marks, grand total / 100, and grades."""
    results: list[ComponentResult] = []
    actual_sum = 0.0
    max_sum = 0.0
    converted_sum = 0.0
    weight_sum = 0.0

    for idx, comp in enumerate(raw_components):
        name = str(comp.get("name") or f"Component {idx + 1}").strip()
        max_marks = float(comp.get("max_marks", 0))
        weightage = float(comp.get("weightage", 0))
        actual = float(comp.get("actual", 0))

        if max_marks <= 0:
            raise ValueError(f"Component '{name}' max_marks must be greater than 0.")
        if actual < 0 or actual > max_marks:
            raise ValueError(f"Component '{name}' actual marks ({actual}) must be between 0 and {max_marks}.")
        if weightage < 0:
            raise ValueError(f"Component '{name}' weightage cannot be negative.")

        converted = round((actual / max_marks) * weightage, 2)
        pct = round((actual / max_marks) * 100.0, 1)
        formula = f"({actual:g} / {max_marks:g}) × {weightage:g} = {converted:.2f}"

        results.append(
            ComponentResult(
                name=name,
                actual=round(actual, 2),
                max_marks=round(max_marks, 2),
                weightage=round(weightage, 2),
                converted=converted,
                percentage=pct,
                formula=formula,
            )
        )
        actual_sum += actual
        max_sum += max_marks
        converted_sum += converted
        weight_sum += weightage

    grand_total = round(converted_sum, 2)
    rounded_total = int(round(grand_total))
    entered_weight = round(weight_sum, 2)
    current_pace = round((grand_total / entered_weight) * 100.0, 2) if entered_weight > 0 else 0.0
    overall_raw_pct = round((actual_sum / max_sum) * 100.0, 1) if max_sum > 0 else 0.0

    abs_grade, abs_pts, abs_band = absolute_grade_for_score(grand_total)
    pace_abs_grade, pace_abs_pts, _ = absolute_grade_for_score(current_pace)
    rel = relative_grade_for_score(grand_total, class_mean=class_mean, class_std=class_std)
    pace_rel = relative_grade_for_score(current_pace, class_mean=class_mean, class_std=class_std)

    is_partial = entered_weight < 99.5
    active_grade = (rel["grade"] if grading_type.lower() == "relative" else abs_grade) if not is_partial else "—"
    active_points = GRADE_POINTS.get(active_grade, 0.0) if active_grade != "—" else None

    steps = [
        f"1. Component Conversion: Each component uses Converted = (Actual / Max Marks) × Weightage.",
        *[f"   • {c.name}: {c.formula} (Raw {c.percentage:.1f}%)" for c in results],
        f"2. Grand Total: Sum of converted scores = {grand_total:.2f} / 100 (entered weightage: {entered_weight:g} / 100).",
        (
            f"3. Partial Entry Pace: Since {entered_weight:g} of 100 weightage marks are entered, "
            f"current pace is {grand_total:.2f} / {entered_weight:g} = {current_pace:.2f}% "
            f"(projected {pace_abs_grade} absolute / {pace_rel['grade']} relative)."
            if is_partial
            else f"3. Final Rounded Score: {grand_total:.2f} -> {rounded_total}/100."
        ),
        (
            f"4. Grading ({grading_type}): Absolute = {abs_grade} ({abs_pts:.0f} pts, {abs_band}) | "
            f"Relative (μ={rel['class_mean']}, σ={rel['class_std']}, z={rel['z_score']:+.2f}) = {rel['grade']} ({rel['grade_point']:.0f} pts)."
        ),
        (
            f"5. SGPA Contribution ({credits:g} credits): "
            + (
                f"{credits:g} × {active_points:.0f} = {round(credits * active_points, 2):g} earned credit points."
                if active_points is not None
                else f"Pending remaining {round(100 - entered_weight, 2):g} weightage marks; at current pace ({pace_abs_grade}), {credits:g} × {pace_abs_pts:.0f} = {round(credits * pace_abs_pts, 2):g} pts."
            )
        ),
    ]

    return {
        "components": [asdict(c) for c in results],
        "actual_total": round(actual_sum, 2),
        "max_total": round(max_sum, 2),
        "overall_raw_percentage": overall_raw_pct,
        "entered_weightage": entered_weight,
        "grand_total": grand_total,
        "rounded_total": rounded_total,
        "is_partial": is_partial,
        "current_pace_percent": current_pace,
        "grading_type": grading_type,
        "active_grade": active_grade,
        "active_grade_point": active_points,
        "absolute": {
            "grade": abs_grade,
            "grade_point": abs_pts,
            "band": abs_band,
            "projected_grade": pace_abs_grade,
            "projected_points": pace_abs_pts,
        },
        "relative": {
            **rel,
            "projected_grade": pace_rel["grade"],
            "projected_points": pace_rel["grade_point"],
        },
        "credits": credits,
        "earned_credit_points": round(credits * active_points, 2) if active_points is not None else None,
        "explanation_steps": steps,
    }


@lru_cache(maxsize=1)
def load_courses_catalog() -> dict[str, Any]:
    path = DATASETS_DIR / "courses_catalog.json"
    return json.loads(path.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def load_sem1_benchmark() -> dict[str, Any]:
    path = DATASETS_DIR / "sem1_marks_data.json"
    return json.loads(path.read_text(encoding="utf-8"))


def query_courses(
    query: str = "",
    category: str = "ALL",
    dataset: str = "ALL",
    limit: int = 120,
) -> dict[str, Any]:
    catalog = load_courses_catalog()
    q = query.strip().lower()
    cat = category.strip()
    ds = dataset.strip()

    unique_courses = catalog["unique_courses"]
    offerings = catalog["offerings"]

    def match_item(item: dict[str, Any]) -> bool:
        if cat and cat != "ALL" and item.get("category") != cat:
            return False
        if ds and ds != "ALL":
            if "datasets" in item:
                if ds not in item["datasets"]:
                    return False
            elif item.get("dataset") != ds:
                return False
        if q:
            hay = " ".join(
                str(item.get(k, ""))
                for k in ("code", "title", "category", "theory_faculty", "lab_faculty", "theory_slot", "lab_slot", "sample_faculty")
            ).lower()
            if q not in hay:
                return False
        return True

    filtered_courses = [c for c in unique_courses if match_item(c)]
    filtered_offerings = [o for o in offerings if match_item(o)]

    categories = sorted({c["category"] for c in unique_courses})
    datasets = sorted({o["dataset"] for o in offerings})

    return {
        "total_unique": len(unique_courses),
        "total_offerings": len(offerings),
        "matched_unique": len(filtered_courses),
        "matched_offerings": len(filtered_offerings),
        "categories": categories,
        "datasets": datasets,
        "courses": filtered_courses[:limit],
        "offerings": filtered_offerings[:limit],
    }


def get_semesters_and_marks_payload() -> dict[str, Any]:
    catalog = load_courses_catalog()
    sem1 = load_sem1_benchmark()
    semesters = {}
    for sem_name, courses in catalog["registered_semesters"].items():
        enriched = []
        for course in courses:
            calc = calculate_course_marks(
                course["components"],
                grading_type=course.get("grading_type", "Relative"),
                credits=float(course.get("credits", 3)),
            )
            enriched.append({**course, "report": calc})
        semesters[sem_name] = enriched

    return {
        "student_profile": {
            "enrollment_no": catalog["student_profile"]["enrollment_no"],
            "name": catalog["student_profile"]["name"],
            "program": catalog["student_profile"]["program"],
            "year_admitted": catalog["student_profile"]["year_admitted"],
        },
        "semesters": semesters,
        "schemes": SCHEME_PRESETS,
        "sem1_benchmark": sem1,
        "student_statements": sem1.get("student_statements", []),
    }
