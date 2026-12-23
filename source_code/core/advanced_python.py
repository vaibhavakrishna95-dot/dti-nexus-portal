"""
Advanced Python core utilities, typed domain models, decorators,
concurrent analytics aggregator, and Java microservice bridge.
"""

from __future__ import annotations

import functools
import json
import logging
import shutil
import subprocess
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Callable, Generic, Iterable, Protocol, TypeVar

logger = logging.getLogger("dti.advanced_python")

T = TypeVar("T")
F = TypeVar("F", bound=Callable[..., Any])


# ---------------------------------------------------------------------------
# Grade Scale & Immutable Domain Models (Dataclasses with slots)
# ---------------------------------------------------------------------------
GRADE_POINTS: dict[str, float] = {
    "S": 10.0,
    "O": 10.0,
    "A+": 9.0,
    "A": 8.0,
    "B+": 7.0,
    "B": 6.0,
    "C": 5.0,
    "P": 4.0,
    "F": 0.0,
}


@dataclass(frozen=True, slots=True)
class SubjectGrade:
    subject_code: str
    subject_name: str
    semester: int
    credits: float
    grade: str

    @property
    def grade_point(self) -> float:
        return GRADE_POINTS.get(self.grade.upper(), 0.0)

    @property
    def earned_points(self) -> float:
        return round(self.credits * self.grade_point, 3)


@dataclass(slots=True)
class CgpaReport:
    student_id: int
    student_name: str
    branch_code: str
    total_credits: float
    cgpa: float
    semester_sgpa: dict[int, float]
    classification: str
    engine_used: str
    computed_at_ms: float
    subjects: list[dict[str, Any]] = field(default_factory=list)
    semester_breakdown: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class DataStoreProtocol(Protocol[T]):
    """Structural typing protocol for storage adapters."""

    def health_check(self) -> dict[str, Any]: ...


# ---------------------------------------------------------------------------
# Decorators: Telemetry Timing & JSON Payload Validation
# ---------------------------------------------------------------------------
def measure_latency(fn: F) -> F:
    """Decorator that logs execution time and attaches timing metadata if dict."""

    @functools.wraps(fn)
    def wrapper(*args: Any, **kwargs: Any) -> Any:
        start = time.perf_counter()
        result = fn(*args, **kwargs)
        elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
        logger.debug("%s completed in %.2f ms", fn.__name__, elapsed_ms)
        if isinstance(result, dict) and "_latency_ms" not in result:
            result["_latency_ms"] = elapsed_ms
        return result

    return wrapper  # type: ignore[return-value]


def require_json_fields(*required_fields: str) -> Callable[[F], F]:
    """Flask route decorator ensuring required JSON fields are present."""

    def decorator(fn: F) -> F:
        @functools.wraps(fn)
        def wrapper(*args: Any, **kwargs: Any) -> Any:
            from flask import jsonify, request

            payload = request.get_json(silent=True) or {}
            missing = [f for f in required_fields if f not in payload or payload[f] in (None, "")]
            if missing:
                return (
                    jsonify(
                        {
                            "ok": False,
                            "error": f"Missing required fields: {', '.join(missing)}",
                        }
                    ),
                    400,
                )
            return fn(*args, **kwargs)

        return wrapper  # type: ignore[return-value]

    return decorator


# ---------------------------------------------------------------------------
# Java Analytics Engine Bridge (with seamless Python fallback)
# ---------------------------------------------------------------------------
class JavaEngineBridge:
    """
    Coordinates with the Advanced Java HTTP/CLI Analytics Engine when a JDK
    runtime or running Java service is available, and falls back deterministically
    to the Advanced Python engine when Java is offline.
    """

    def __init__(self, java_dir: Path, http_url: str = "http://127.0.0.1:8090") -> None:
        self.java_dir = java_dir
        self.http_url = http_url.rstrip("/")
        self.java_bin = shutil.which("java")
        self.javac_bin = shutil.which("javac")

    def status(self) -> dict[str, Any]:
        http_alive = self._ping_http()
        return {
            "java_source_present": (self.java_dir / "DtiAnalyticsServer.java").exists(),
            "jdk_installed": bool(self.java_bin and self.javac_bin),
            "java_service_online": http_alive,
            "active_compute_engine": "Java-21-HttpEngine" if http_alive else "Python-3.14-ConcurrentEngine",
        }

    def _ping_http(self) -> bool:
        try:
            req = urllib.request.Request(f"{self.http_url}/health", method="GET")
            with urllib.request.urlopen(req, timeout=0.35) as resp:
                return resp.status == 200
        except Exception:
            return False

    def compute_cgpa_via_java_or_python(
        self,
        student_id: int,
        student_name: str,
        branch_code: str,
        records: Iterable[SubjectGrade],
    ) -> CgpaReport:
        start = time.perf_counter()
        items = list(records)

        # 1. Try live Java HTTP microservice if running
        if self._ping_http():
            try:
                body = json.dumps(
                    {
                        "student_id": student_id,
                        "student_name": student_name,
                        "branch_code": branch_code,
                        "subjects": [
                            {
                                "subject_code": s.subject_code,
                                "subject_name": s.subject_name,
                                "semester": s.semester,
                                "credits": s.credits,
                                "grade": s.grade,
                            }
                            for s in items
                        ],
                    }
                ).encode("utf-8")
                req = urllib.request.Request(
                    f"{self.http_url}/api/java/cgpa",
                    data=body,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=1.5) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
                    return CgpaReport(
                        student_id=student_id,
                        student_name=student_name,
                        branch_code=branch_code,
                        total_credits=float(data["total_credits"]),
                        cgpa=float(data["cgpa"]),
                        semester_sgpa={int(k): float(v) for k, v in data["semester_sgpa"].items()},
                        classification=str(data["classification"]),
                        engine_used="Java HTTP Analytics Engine",
                        computed_at_ms=elapsed_ms,
                        subjects=[self._serialize_subject(s) for s in items],
                        semester_breakdown=self._build_semester_breakdown(items),
                    )
            except Exception as exc:
                logger.warning("Java HTTP engine fallback triggered: %s", exc)

        # 2. Try compiled Java CLI class if JDK is installed and compiled
        class_file = self.java_dir / "DtiAnalyticsServer.class"
        if self.java_bin and class_file.exists():
            try:
                payload = json.dumps(
                    [{"semester": s.semester, "credits": s.credits, "grade": s.grade} for s in items]
                )
                proc = subprocess.run(
                    [self.java_bin, "-cp", str(self.java_dir), "DtiAnalyticsServer", "--cli-cgpa", payload],
                    capture_output=True,
                    text=True,
                    timeout=3,
                    check=True,
                )
                data = json.loads(proc.stdout.strip())
                elapsed_ms = round((time.perf_counter() - start) * 1000.0, 2)
                return CgpaReport(
                    student_id=student_id,
                    student_name=student_name,
                    branch_code=branch_code,
                    total_credits=float(data["total_credits"]),
                    cgpa=float(data["cgpa"]),
                    semester_sgpa={int(k): float(v) for k, v in data["semester_sgpa"].items()},
                    classification=str(data["classification"]),
                    engine_used="Java CLI Engine",
                    computed_at_ms=elapsed_ms,
                    subjects=[self._serialize_subject(s) for s in items],
                    semester_breakdown=self._build_semester_breakdown(items),
                )
            except Exception as exc:
                logger.warning("Java CLI engine fallback triggered: %s", exc)

        # 3. Deterministic Advanced Python Engine (default when JDK is absent)
        return self._compute_python_cgpa(student_id, student_name, branch_code, items, start)

    @staticmethod
    def _serialize_subject(s: SubjectGrade) -> dict[str, Any]:
        return {
            "subject_code": s.subject_code,
            "subject_name": s.subject_name,
            "semester": s.semester,
            "credits": s.credits,
            "grade": s.grade,
            "grade_point": s.grade_point,
            "earned_points": s.earned_points,
        }

    @classmethod
    def _build_semester_breakdown(cls, items: list[SubjectGrade]) -> list[dict[str, Any]]:
        """Group courses by semester and compute per-semester SGPA plus running cumulative CGPA."""
        sem_buckets: dict[int, list[SubjectGrade]] = {}
        for item in items:
            sem_buckets.setdefault(item.semester, []).append(item)

        breakdown: list[dict[str, Any]] = []
        cum_credits = 0.0
        cum_points = 0.0

        for sem in sorted(sem_buckets):
            bucket = sorted(sem_buckets[sem], key=lambda s: s.subject_code)
            sem_credits = round(sum(s.credits for s in bucket), 2)
            sem_points = round(sum(s.earned_points for s in bucket), 2)
            sgpa = round(sem_points / sem_credits, 2) if sem_credits > 0 else 0.0
            cum_credits = round(cum_credits + sem_credits, 2)
            cum_points = round(cum_points + sem_points, 2)
            cum_cgpa = round(cum_points / cum_credits, 2) if cum_credits > 0 else 0.0
            breakdown.append(
                {
                    "semester": sem,
                    "course_count": len(bucket),
                    "semester_credits": sem_credits,
                    "semester_earned_points": sem_points,
                    "sgpa": sgpa,
                    "cumulative_credits": cum_credits,
                    "cumulative_cgpa": cum_cgpa,
                    "courses": [cls._serialize_subject(s) for s in bucket],
                }
            )
        return breakdown

    def _compute_python_cgpa(
        self,
        student_id: int,
        student_name: str,
        branch_code: str,
        items: list[SubjectGrade],
        start_perf: float,
    ) -> CgpaReport:
        breakdown = self._build_semester_breakdown(items)
        semester_sgpa: dict[int, float] = {b["semester"]: b["sgpa"] for b in breakdown}
        total_credits = breakdown[-1]["cumulative_credits"] if breakdown else 0.0
        cgpa = breakdown[-1]["cumulative_cgpa"] if breakdown else 0.0

        classification = classify_cgpa(cgpa)
        elapsed_ms = round((time.perf_counter() - start_perf) * 1000.0, 2)
        return CgpaReport(
            student_id=student_id,
            student_name=student_name,
            branch_code=branch_code,
            total_credits=round(total_credits, 2),
            cgpa=cgpa,
            semester_sgpa=semester_sgpa,
            classification=classification,
            engine_used="Advanced Python Analytics Engine",
            computed_at_ms=elapsed_ms,
            subjects=[self._serialize_subject(s) for s in items],
            semester_breakdown=breakdown,
        )


def classify_cgpa(cgpa: float) -> str:
    if cgpa >= 9.0:
        return "First Class with Distinction (Exemplary)"
    if cgpa >= 8.0:
        return "First Class with Distinction"
    if cgpa >= 7.0:
        return "First Class"
    if cgpa >= 6.0:
        return "Second Class"
    if cgpa > 0:
        return "Pass"
    return "No Grades Recorded"


def run_concurrent_tasks(tasks: dict[str, Callable[[], Any]]) -> dict[str, Any]:
    """Execute independent read-only analytics tasks concurrently using a thread pool."""
    results: dict[str, Any] = {}
    with ThreadPoolExecutor(max_workers=min(6, max(1, len(tasks)))) as pool:
        future_map = {name: pool.submit(fn) for name, fn in tasks.items()}
        for name, future in future_map.items():
            results[name] = future.result()
    return results
