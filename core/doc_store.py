"""
Flexible MongoDB-compatible Document Store.
Uses PyMongo when a live MongoDB URI & pymongo package are present,
and transparently falls back to a persistent JSON-document collection engine
so flexible document-style DTI modules work out-of-the-box.
"""

from __future__ import annotations

import json
import os
import re
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class LocalDocumentCollection:
    """Thread-safe JSON-backed collection supporting MongoDB-style queries."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        if not self.path.exists():
            self._write([])

    def _read(self) -> list[dict[str, Any]]:
        with self._lock:
            raw = self.path.read_text(encoding="utf-8")
            return json.loads(raw) if raw.strip() else []

    def _write(self, docs: list[dict[str, Any]]) -> None:
        with self._lock:
            self.path.write_text(json.dumps(docs, indent=2, ensure_ascii=False), encoding="utf-8")

    def count_documents(self, query: dict[str, Any] | None = None) -> int:
        return len(self.find(query or {}))

    def insert_one(self, doc: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            docs = self._read()
            new_doc = dict(doc)
            new_doc.setdefault("_id", uuid.uuid4().hex[:12])
            new_doc.setdefault("created_at", datetime.now(timezone.utc).isoformat())
            docs.append(new_doc)
            self._write(docs)
            return new_doc

    def insert_many(self, items: list[dict[str, Any]]) -> int:
        with self._lock:
            docs = self._read()
            for item in items:
                d = dict(item)
                d.setdefault("_id", uuid.uuid4().hex[:12])
                docs.append(d)
            self._write(docs)
            return len(items)

    def find(self, query: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        query = query or {}
        docs = self._read()
        if not query:
            return docs
        return [d for d in docs if self._matches(d, query)]

    def update_one(self, query: dict[str, Any], update: dict[str, Any]) -> bool:
        with self._lock:
            docs = self._read()
            for idx, doc in enumerate(docs):
                if self._matches(doc, query):
                    if "$set" in update:
                        docs[idx].update(update["$set"])
                    else:
                        docs[idx].update(update)
                    self._write(docs)
                    return True
            return False

    @staticmethod
    def _matches(doc: dict[str, Any], query: dict[str, Any]) -> bool:
        for key, cond in query.items():
            val = doc.get(key)
            if isinstance(cond, dict):
                if "$in" in cond:
                    if isinstance(val, list):
                        if not any(v in cond["$in"] for v in val):
                            return False
                    elif val not in cond["$in"]:
                        return False
                if "$regex" in cond:
                    flags = re.IGNORECASE if "i" in cond.get("$options", "") else 0
                    if not re.search(cond["$regex"], str(val or ""), flags):
                        return False
                if "$gte" in cond and (val is None or val < cond["$gte"]):
                    return False
            else:
                if isinstance(val, list):
                    if cond not in val:
                        return False
                elif val != cond:
                    return False
        return True


class MongoDocumentStore:
    """
    Hybrid Document Store: connects to MongoDB via pymongo if MONGO_URI is set
    and pymongo is installed; otherwise persists collections in data/docstore/.
    """

    def __init__(self, base_dir: Path) -> None:
        self.base_dir = base_dir
        self.mode = "Local MongoDB-Compatible JSON Document Store"
        self._mongo_db = None

        mongo_uri = os.environ.get("MONGO_URI", "").strip()
        if mongo_uri:
            try:
                from pymongo import MongoClient  # type: ignore

                client = MongoClient(mongo_uri, serverSelectionTimeoutMS=1500)
                client.admin.command("ping")
                self._mongo_db = client.get_database(os.environ.get("MONGO_DB", "dti_portal"))
                self.mode = "MongoDB (PyMongo Live)"
            except Exception:
                self._mongo_db = None

        self._seed_collections()

    def collection(self, name: str) -> Any:
        if self._mongo_db is not None:
            return self._mongo_db[name]
        return LocalDocumentCollection(self.base_dir / f"{name}.json")

    def health_check(self) -> dict[str, Any]:
        cols = [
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
        ]
        counts = {c: self.collection(c).count_documents({}) for c in cols}
        return {
            "engine": self.mode,
            "collections": len(cols),
            "total_documents": sum(counts.values()),
            "counts": counts,
        }

    def _seed_if_empty(self, name: str, docs: list[dict[str, Any]]) -> None:
        col = self.collection(name)
        if col.count_documents({}) == 0:
            col.insert_many(docs)

    def _seed_collections(self) -> None:
        self._seed_if_empty(
            "flash_news",
            [
                {
                    "tag": "HACKATHON",
                    "title": "Smart India Hackathon & National AI Buildathon Registrations Open",
                    "summary": "Teams of 4-6 engineering students can pitch Edge AI, FinTech, and CleanTech prototypes.",
                    "date": "2026-12-17",
                    "priority": "high",
                },
                {
                    "tag": "CAREER",
                    "title": "2027 Summer Internship Hiring Drives Favor Python + Java + SQL Full-Stack Profiles",
                    "summary": "Product companies report 38% higher shortlists for candidates with deployed SQL + NoSQL projects.",
                    "date": "2026-12-16",
                    "priority": "high",
                },
                {
                    "tag": "EXAM",
                    "title": "GATE 2027 CS & DA Mock Window + Semester End-Term Schedules Updated",
                    "summary": "Use the Exam Conduction simulator to benchmark DSA, DBMS, and Java concurrency readiness.",
                    "date": "2026-12-15",
                    "priority": "medium",
                },
                {
                    "tag": "TECH",
                    "title": "Open-Source Agentic AI & RISC-V Embedded Tracks Gain Industry Certifications",
                    "summary": "Free foundational badges now offered across Linux Foundation, NPTEL, and Cloud Skills Boost.",
                    "date": "2026-12-14",
                    "priority": "medium",
                },
            ],
        )

        self._seed_if_empty(
            "future_scope",
            [
                {
                    "domain": "Agentic AI & Multimodal Systems",
                    "horizon": "2026 - 2032",
                    "demand_growth": "+44% YoY",
                    "roles": ["AI Systems Engineer", "MLOps Architect", "Applied Research Engineer"],
                    "skills": ["Python", "PyTorch", "RAG/Vector DBs", "Distributed Inference"],
                    "outlook": "Autonomous copilots, vertical domain agents, and edge AI accelerators are becoming core infrastructure.",
                },
                {
                    "domain": "Cloud-Native & Platform Engineering",
                    "horizon": "2026 - 2031",
                    "demand_growth": "+32% YoY",
                    "roles": ["Platform Engineer", "Site Reliability Engineer", "Backend Architect"],
                    "skills": ["Java/Spring", "Python/Flask", "PostgreSQL", "Kubernetes", "Terraform"],
                    "outlook": "High-throughput microservices combining polyglot Java/Python backends with SQL + MongoDB persistence.",
                },
                {
                    "domain": "Semiconductors, VLSI & Embedded IoT",
                    "horizon": "2026 - 2034",
                    "demand_growth": "+36% YoY",
                    "roles": ["RTL Design Engineer", "Embedded Firmware Lead", "Verification Engineer"],
                    "skills": ["SystemVerilog", "Embedded C/C++", "RTOS", "RISC-V"],
                    "outlook": "Domestic fab investments and AI silicon accelerators are driving multi-decade hardware demand.",
                },
                {
                    "domain": "Cybersecurity & Zero-Trust Systems",
                    "horizon": "2026 - 2033",
                    "demand_growth": "+35% YoY",
                    "roles": ["AppSec Engineer", "Cloud Security Analyst", "Threat Researcher"],
                    "skills": ["Network Security", "Cryptography", "Linux Internals", "Python Automation"],
                    "outlook": "AI-assisted threat detection and regulatory compliance make security mandatory in every engineering org.",
                },
                {
                    "domain": "Robotics, EVs & Autonomous Mobility",
                    "horizon": "2026 - 2034",
                    "demand_growth": "+29% YoY",
                    "roles": ["Robotics Perception Engineer", "BMS Controls Engineer", "Mechatronics Lead"],
                    "skills": ["ROS2", "C++/Python", "Control Theory", "CAD/FEA"],
                    "outlook": "Warehouse automation, drones, and EV powertrains merge mechanical, electrical, and AI stacks.",
                },
            ],
        )

        self._seed_if_empty(
            "branch_blueprints",
            [
                {
                    "code": "CSE",
                    "title": "Computer Science & Engineering",
                    "ideal_for": "Problem solvers who love algorithms, building software products, cloud backends, and system architecture.",
                    "core_subjects": ["Data Structures & Algorithms", "Operating Systems", "DBMS (SQL & NoSQL)", "Computer Networks", "Compiler Design"],
                    "tools": ["Python", "Java", "C++", "PostgreSQL/SQLite", "MongoDB", "Docker", "Git"],
                    "weights": {"coding": 5, "math": 4, "hardware": 1, "systems": 5, "design": 3},
                },
                {
                    "code": "AIDS",
                    "title": "Artificial Intelligence & Data Science",
                    "ideal_for": "Analytical thinkers passionate about probability, machine learning, LLMs, and data-driven products.",
                    "core_subjects": ["Linear Algebra & Probability", "Machine Learning", "Deep Learning", "NLP & Vision", "Big Data Engineering"],
                    "tools": ["Python", "NumPy/Pandas", "PyTorch", "SQL", "MongoDB", "Jupyter"],
                    "weights": {"coding": 4, "math": 5, "hardware": 1, "systems": 3, "design": 3},
                },
                {
                    "code": "ECE",
                    "title": "Electronics & Communication Engineering",
                    "ideal_for": "Builders fascinated by microchips, IoT sensors, signal processing, and hardware-software co-design.",
                    "core_subjects": ["Digital Electronics", "VLSI Design", "Microcontrollers & RTOS", "Signals & Systems", "Communication Networks"],
                    "tools": ["Verilog", "Embedded C", "MATLAB", "KiCad", "Python"],
                    "weights": {"coding": 3, "math": 4, "hardware": 5, "systems": 4, "design": 3},
                },
                {
                    "code": "EEE",
                    "title": "Electrical & Electronics Engineering",
                    "ideal_for": "Innovators interested in EV powertrains, renewable grids, robotics actuation, and control systems.",
                    "core_subjects": ["Circuit Theory", "Power Electronics", "Control Systems", "Electrical Machines", "Smart Grids"],
                    "tools": ["Simulink", "MATLAB", "LabVIEW", "Embedded C", "Python"],
                    "weights": {"coding": 2, "math": 4, "hardware": 5, "systems": 4, "design": 2},
                },
                {
                    "code": "MECH",
                    "title": "Mechanical & Robotics Engineering",
                    "ideal_for": "Hands-on creators drawn to 3D product design, robotics kinematics, manufacturing, and thermal engineering.",
                    "core_subjects": ["Engineering Mechanics", "Thermodynamics", "CAD/CAM & FEA", "Robotics & Automation", "Fluid Mechanics"],
                    "tools": ["SolidWorks", "ANSYS", "AutoCAD", "ROS2", "Python"],
                    "weights": {"coding": 2, "math": 4, "hardware": 4, "systems": 3, "design": 5},
                },
                {
                    "code": "CIVIL",
                    "title": "Civil & Smart Infrastructure",
                    "ideal_for": "Planners who want to design resilient bridges, sustainable smart cities, and digital twin construction.",
                    "core_subjects": ["Structural Analysis", "Geotechnical Engineering", "BIM & Surveying", "Transportation Systems", "Environmental Engg"],
                    "tools": ["AutoCAD", "Revit BIM", "STAAD.Pro", "GIS", "Python"],
                    "weights": {"coding": 1, "math": 3, "hardware": 3, "systems": 3, "design": 5},
                },
            ],
        )

        self._seed_if_empty(
            "roadmaps",
            [
                {
                    "year": 1,
                    "title": "Year 1: Core Foundations & Computational Thinking",
                    "semesters": "Sem 1 & Sem 2",
                    "focus": "Programming syntax, engineering math, Git, and curiosity-driven mini builds.",
                    "milestones": [
                        "Master Python basics + Java OOP fundamentals",
                        "Solve 100 foundational logic & array problems",
                        "Build 2 CLI/web mini-projects and publish on GitHub",
                        "Target 8.5+ SGPA in Semester 1 & 2",
                    ],
                    "deliverable": "Personal Portfolio Website + Clean GitHub Profile",
                },
                {
                    "year": 2,
                    "title": "Year 2: Core CS/Branch Mastery & First Hackathon",
                    "semesters": "Sem 3 & Sem 4",
                    "focus": "DSA, SQL/NoSQL databases, OS/Networks, and competitive/hackathon execution.",
                    "milestones": [
                        "Complete Data Structures & Algorithms (Trees, Graphs, DP)",
                        "Design relational schemas (SQLite/PostgreSQL) + MongoDB document APIs",
                        "Participate in at least 2 hackathons (Smart India / Devfolio)",
                        "Earn 1 verified core certification (NPTEL / Cloud Foundations)",
                    ],
                    "deliverable": "Full-Stack Flask/Java + SQL/MongoDB Application",
                },
                {
                    "year": 3,
                    "title": "Year 3: Specialization, Internships & System Design",
                    "semesters": "Sem 5 & Sem 6",
                    "focus": "Production engineering, summer internships, research papers, or GATE/GRE prep.",
                    "milestones": [
                        "Build an industry-grade capstone with CI, tests, and cloud deployment",
                        "Complete 350+ medium/hard coding problems & mock interviews",
                        "Secure a Summer Internship (Software, AI, or Core R&D)",
                        "Lock track: Campus Placements vs Higher Studies (GATE / MS / MBA)",
                    ],
                    "deliverable": "Production Capstone + Internship Experience Letter",
                },
                {
                    "year": 4,
                    "title": "Year 4: Placements, Final Capstone & Career Launch",
                    "semesters": "Sem 7 & Sem 8",
                    "focus": "Full-time offers, final thesis/patent, and smooth transition to industry or grad school.",
                    "milestones": [
                        "Clear company OA, DSA, System Design, and HR interview levels",
                        "Defend Final Year Major Project / IEEE Research Paper",
                        "Finalize university applications (SOP/LOR) if pursuing MS/M.Tech",
                        "Mentor juniors and document open-source contributions",
                    ],
                    "deliverable": "Full-Time Offer / Graduate Admit + Published Capstone",
                },
            ],
        )

        self._seed_if_empty(
            "learning_apps",
            [
                {"name": "NPTEL / SWAYAM", "category": "University Core", "cost": "100% Free Learning", "best_for": "IIT/IISc lectures in DSA, DBMS, Java, Python, VLSI & GATE prep", "url": "https://nptel.ac.in"},
                {"name": "freeCodeCamp", "category": "Full-Stack & JS", "cost": "100% Free + Certs", "best_for": "HTML, CSS, JavaScript, Python, SQL & hands-on projects", "url": "https://www.freecodecamp.org"},
                {"name": "Harvard CS50", "category": "Computer Science", "cost": "Free", "best_for": "Deep CS foundations in C, Python, SQL, and Web", "url": "https://cs50.harvard.edu"},
                {"name": "Roadmap.sh", "category": "Career Tracks", "cost": "Free Open Source", "best_for": "Step-by-step interactive skill trees for Backend, AI, DevOps & Java", "url": "https://roadmap.sh"},
                {"name": "LeetCode / NeetCode", "category": "DSA & Interviews", "cost": "Free Tier", "best_for": "Pattern-based coding interview prep & company-tagged problems", "url": "https://neetcode.io"},
                {"name": "MIT OpenCourseWare", "category": "Research & Math", "cost": "Free", "best_for": "Linear Algebra, Algorithms (6.006), and AI theory", "url": "https://ocw.mit.edu"},
            ],
        )

        self._seed_if_empty(
            "hackathons",
            [
                {
                    "title": "Smart Campus Academic & Placement Copilot",
                    "theme": "EdTech / AI",
                    "difficulty": "Intermediate",
                    "stack": ["Python Flask", "Java Analytics", "SQLite", "MongoDB", "JS/CSS"],
                    "mvp_scope": "Student CGPA predictor + mock exam engine + skill gap analyzer in 24 hours.",
                    "judging_edge": "Live working demo with real SQL persistence and crisp technical UI.",
                },
                {
                    "title": "Zero-Wait Smart Healthcare Triage & Tele-Queue",
                    "theme": "HealthTech",
                    "difficulty": "Intermediate",
                    "stack": ["Python FastAPI/Flask", "PostgreSQL", "WebSockets", "JS"],
                    "mvp_scope": "Patient symptom intake, priority queue scoring, and live doctor dashboard.",
                    "judging_edge": "Clear latency metrics and edge-case offline fallback.",
                },
                {
                    "title": "FinGuard: Real-Time Micro-Fraud Anomaly Engine",
                    "theme": "FinTech",
                    "difficulty": "Advanced",
                    "stack": ["Java Spring/HttpServer", "Python ML", "MongoDB", "SQLite"],
                    "mvp_scope": "Streaming transaction scorer flagging anomalous velocity & geo-jumps.",
                    "judging_edge": "Explainable risk score breakdown per transaction.",
                },
                {
                    "title": "GridPulse: Smart Campus Energy & Solar Optimizer",
                    "theme": "CleanTech / IoT",
                    "difficulty": "Beginner-Friendly",
                    "stack": ["Python", "MQTT Simulator", "SQLite", "Charting JS"],
                    "mvp_scope": "Simulated lab power telemetry with automated peak-load alerts.",
                    "judging_edge": "Quantified kWh and carbon savings projection.",
                },
            ],
        )

        self._seed_if_empty(
            "projects",
            [
                {
                    "level": "Beginner",
                    "name": "Student Academic & CGPA Ledger",
                    "stack": ["Python", "SQLite", "HTML/CSS/JS"],
                    "outcomes": ["Relational schema design", "CRUD REST API", "SGPA/CGPA accuracy"],
                    "status": "In Progress",
                },
                {
                    "level": "Intermediate",
                    "name": "Polyglot Exam & Placement Readiness Engine",
                    "stack": ["Flask", "Advanced Java", "SQLite", "MongoDB"],
                    "outcomes": ["Service-to-service orchestration", "Timer-based exam engine", "Document store analytics"],
                    "status": "Planned",
                },
                {
                    "level": "Capstone",
                    "name": "AI Code Reviewer & Interview Simulator",
                    "stack": ["Python", "Java AST Parser", "PostgreSQL", "Docker"],
                    "outcomes": ["Static complexity analysis", "Live sandbox evaluation", "Cloud deployment"],
                    "status": "Planned",
                },
            ],
        )

        self._seed_if_empty(
            "certifications",
            [
                {"name": "Oracle Certified Professional: Java SE Developer", "provider": "Oracle", "tier": "Core Backend", "cost": "Paid Exam (Free Prep)", "hours": 60, "completed": False},
                {"name": "AWS Certified Cloud Practitioner / Solutions Architect", "provider": "AWS", "tier": "Cloud", "cost": "Paid Exam (Free Skill Builder)", "hours": 45, "completed": False},
                {"name": "NPTEL Programming, Data Structures & Algorithms using Python", "provider": "IIT Madras / NPTEL", "tier": "Academic", "cost": "Free Audit / Nominal Exam", "hours": 40, "completed": True},
                {"name": "PostgreSQL / SQL Data Modeling Specialist", "provider": "PostgreSQL / freeCodeCamp", "tier": "Database", "cost": "Free", "hours": 25, "completed": True},
                {"name": "MongoDB Associate Developer", "provider": "MongoDB University", "tier": "NoSQL", "cost": "Free Learning Path", "hours": 30, "completed": False},
                {"name": "Google Data Analytics / TensorFlow Developer", "provider": "Google / Coursera", "tier": "AI & Data", "cost": "Financial Aid Available", "hours": 50, "completed": False},
            ],
        )

        self._seed_if_empty(
            "companies",
            [
                {
                    "tier": "Tier-1 Product / FAANG",
                    "examples": ["Google", "Microsoft", "Amazon", "Atlassian", "Uber"],
                    "ctc_range": "18 - 45 LPA",
                    "must_have_skills": ["DSA (Graphs/DP/Trees)", "Advanced Java or Python", "System Design (LLD/HLD)", "SQL Query Optimization", "OS & Concurrency"],
                    "min_cgpa": 7.5,
                },
                {
                    "tier": "FinTech & High-Growth SaaS",
                    "examples": ["Razorpay", "Stripe", "CRED", "Zoho", "Freshworks"],
                    "ctc_range": "12 - 28 LPA",
                    "must_have_skills": ["REST APIs (Flask/Spring)", "JavaScript/TypeScript", "SQL + MongoDB", "Clean Code & Testing", "API Security"],
                    "min_cgpa": 7.0,
                },
                {
                    "tier": "Core Silicon & Embedded R&D",
                    "examples": ["Qualcomm", "Texas Instruments", "NVIDIA", "Bosch", "ARM"],
                    "ctc_range": "12 - 30 LPA",
                    "must_have_skills": ["C/C++ & Embedded RTOS", "Digital VLSI / Verilog", "Computer Architecture", "Python Automation", "Signal Processing"],
                    "min_cgpa": 7.5,
                },
                {
                    "tier": "Global IT & Enterprise Consulting",
                    "examples": ["TCS Digital/Prime", "Accenture", "Infosys SP", "Cognizant GenC"],
                    "ctc_range": "6.5 - 12 LPA",
                    "must_have_skills": ["Aptitude & Reasoning", "Core Java / Python", "SQL Joins & Normalization", "SDLC & Cloud Basics", "Communication"],
                    "min_cgpa": 6.5,
                },
            ],
        )

        self._seed_if_empty(
            "interview_levels",
            [
                {
                    "level": 1,
                    "name": "Level 1: Online Assessment (OA) & Aptitude",
                    "format": "60-90 mins | 2-3 Coding Problems + CS MCQs + Quantitative Aptitude",
                    "focus": ["Arrays, Strings, Hashing", "Time/Space Complexity", "SQL Queries", "OOP & OS MCQs"],
                    "pass_tip": "Aim for 100% test-case pass on Easy/Medium and zero silly edge-case bugs.",
                },
                {
                    "level": 2,
                    "name": "Level 2: Technical DSA & Live Coding",
                    "format": "45-60 mins | 1-2 Live Algorithmic Problems on Shared Editor",
                    "focus": ["Trees, Graphs, Sliding Window, DP", "Dry-run explanation before coding", "Clean modular functions"],
                    "pass_tip": "Think out loud: clarify constraints, state brute force, then optimize.",
                },
                {
                    "level": 3,
                    "name": "Level 3: Core CS, Projects & System Design",
                    "format": "45-60 mins | Deep dive into your Flask/Java/SQL/MongoDB architecture",
                    "focus": ["Database indexing & SQL vs NoSQL trade-offs", "Concurrency in Java/Python", "API scaling & caching"],
                    "pass_tip": "Be ready to explain every line and design decision in your resume projects.",
                },
                {
                    "level": 4,
                    "name": "Level 4: Managerial & Behavioral (STAR)",
                    "format": "30-45 mins | Leadership, conflict resolution, ownership & culture fit",
                    "focus": ["Situation-Task-Action-Result stories", "Hackathon teamwork lessons", "Long-term career vision"],
                    "pass_tip": "Prepare 4 crisp STAR stories covering failure, teamwork, deadline pressure, and initiative.",
                },
            ],
        )

        self._seed_if_empty(
            "higher_studies",
            [
                {
                    "pathway": "GATE -> M.Tech / MS (IITs, IISc, NITs)",
                    "exams": "GATE (CS / DA / EC / EE / ME)",
                    "timeline": "Start prep in Sem 5 -> Exam in Feb (Sem 8)",
                    "benefits": "Monthly AICTE stipend, deep R&D labs, top product & research placements.",
                    "target_score": "AIR < 800 for top IITs",
                },
                {
                    "pathway": "MS Abroad (USA, Germany, UK, Singapore)",
                    "exams": "GRE + IELTS / TOEFL (German public unis often waive GRE)",
                    "timeline": "Exams by Sem 6 -> Applications Oct-Dec (Sem 7)",
                    "benefits": "Global tech hubs, specialized AI/Robotics/VLSI labs, high ROI scholarships/TAships.",
                    "target_score": "CGPA 8.5+ | GRE 318+ | IELTS 7.5+",
                },
                {
                    "pathway": "MBA / Tech Management (IIMs, ISB, Global)",
                    "exams": "CAT / XAT / GMAT",
                    "timeline": "CAT in Nov (Sem 7) or after 1-2 yrs work experience",
                    "benefits": "Product Management, Strategy Consulting, FinTech Leadership tracks.",
                    "target_score": "CAT 98+ percentile + strong profile",
                },
                {
                    "pathway": "Direct PhD / Industrial R&D Fellowship",
                    "exams": "GATE / UGC-NET / Direct Institutional Interviews",
                    "timeline": "Publish 1-2 IEEE/Springer papers in Sem 6-8",
                    "benefits": "Cutting-edge AI, Quantum, or Semiconductor breakthroughs + funded fellowships.",
                    "target_score": "Strong publications + Faculty LORs",
                },
            ],
        )
