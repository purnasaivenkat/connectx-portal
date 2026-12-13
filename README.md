# ConnectX Placement Club Platform — Universal AI University

**ConnectX** is an institutional campus placement management portal for **Universal AI University**, built around a single unified **Admin Portal** and **Student Portal** backed by Express.js, Supabase (PostgreSQL + Authentication + Storage + Row-Level Security), and clean event-driven email automation.

---

## Platform Architecture

ConnectX uses one shared authentication and data backbone. After signing in at the unified portal:
- **`super_admin`**, **`placement_officer`**, **`coordinator`**, and **`faculty_viewer`** roles are routed to the **Admin Placement Cell Command Center**.
- **`student`** accounts are routed directly to the **Student Placement Portal**.

Real-time updates flow from Admin Settings, Student Directory, and Company Drive Slots via Server-Sent Events (`/api/v1/events/stream`) so students and staff stay synchronized without manual reloads.

---

## Core Functionality

### 1. Enrollment Governance & Cohort-Key Self-Registration
- **Admin-Configured Batches & Streams**: Super Admins manage dynamic academic batches/cohorts, departments/streams, faculty designations, and custom student profile sections (`GitHub`, `LinkedIn`, `HackerRank`, etc.) from a single source of truth in **Settings**.
- **Cohort Enrollment Keys & Locked Intake**: Super Admins generate reusable or cohort-specific **Enrollment Keys** in Settings, pre-assigning each key's default `batch`, `department`, `degree`, `university`, and optional `section`. When students open **Student Register**, they enter only their **Enrollment Key**, **Student ID / Roll Number**, **Full Name**, **Email**, and **Password**—with zero student-side batch/stream dropdowns.
- **Admin Approval Gate**: Self-registered students enter a **Pending Review** queue inside the Admin Student Directory (seeing a gated waiting card until approved). Once an Admin clicks **Approve**, the student unlocks portal applications and hackathon registrations immediately while keeping their Admin-assigned batch and department locked server-side.

### 2. Student Portal Capabilities
- **Student Dashboard**: Displays live profile completion score, verification/approval status, active placement status, eligible open slots count, active round tracking, and upcoming interview/event schedules.
- **Unified Opportunities & Hub (`/opportunities`)**: A single integrated hub with seamless switching between:
  - **Internship & Placement Opportunities**: Browse open and ongoing company slots, check automatic criteria match (`CGPA`, `Active Backlogs`, `10th %`, `12th %`, `Batch`, `Department`), inspect ordered selection rounds, and apply in one click.
  - **Hackathons**: Discover active campus/sponsored hackathons with banner media, full descriptions, official/circulation form links, track selection, team registration before deadlines, and close timers.
  - **Achievements Showcase**: Single-screen auto-rotating spotlight featuring permanent achievement banners uploaded by the Placement Cell, concise captions below each photo, and click-to-expand story modals.
- **Dual PDF Resume Workflow**:
  - Students upload a **Default Profile PDF Resume** on their Profile page.
  - When applying to a specific Company Slot, students can upload a **Tailored Slot PDF** for that JD; if skipped, ConnectX automatically redirects and links their **Default Profile PDF Resume**.
- **Eligibility Checker**: Interactive live simulator pre-filled from the student's academic profile and checked dynamically against open company slot criteria.
- **Interview Calendar & Notifications**: Monthly/weekly schedule views synced with Pre-Placement Talks, Online Tests, Technical/HR interviews, deadlines, and unread notifications.
- **Placement Readiness, Career Prep & Official Guideline PDFs**: Live skill-gap analysis matching student skills against active company requirements, Career Academy prep-track checklists persisted to profile, and official Admin-uploaded Placement Cell guideline PDFs rendered inline via a built-in PDF viewer.
- **Offer Response**: Students can formally Accept or Decline released offers directly from their pipeline status, automatically enforcing institutional max-offer caps and Tier classification (`Core`, `Dream`, `Super Dream`).

### 3. Admin Placement Cell Operations
- **Company Management & Slot Workspaces (`/drives/:driveId`)**: Every recruiting visit is organized inside a dedicated **Company Slot Workspace** combining criteria evaluation of all eligible students, multi-round stage boards, application moderation, score/note recording, interview scheduling, and offer release.
- **Dynamic Multi-Round Recruitment Pipelines**: Define arbitrary ordered stages per company (`Resume Shortlisting`, `Coding Assessment`, `Technical Round 1/2`, `HR Interview`, `Offer Released`) with stage history auditing (`candidate_stage_history`).
- **Batch-Wise Student Directory**: Filter by cohort, department, verification state, and placement status; download a dynamic `.xlsx` starter template reflecting custom profile fields; import bulk rosters via Excel/CSV upload or paste list; export filtered rosters to CSV.
- **Enclosed Hackathons & Permanent Achievements (Inside Settings)**:
  - **Hackathons** support banner image upload/URL, circulation/form links, full descriptions, start/end dates and close times, and optional automatic database cleanup upon close.
  - **Achievements** accept showcase image upload/URL and short captions, remaining permanently in the database for auto-rotating Student Portal display without expiry timers.
- **Email Automation & Daily Digest**:
  - Interchangeable single-service transport supporting **Microsoft 365 / Outlook SMTP** (`smtp.office365.com:587`) and **Resend API** via `.env`.
  - Event-driven triggers across 14 lifecycle milestones (new opportunity, application submitted, eligibility evaluated, shortlisted, round scheduled/passed/on-hold/failed, interview scheduled, final selection, offer released/accepted/declined, and manual campaigns).
  - Supports **Immediate**, **Hybrid (Urgent Immediate + Consolidated Daily Digest)**, or **Daily Digest Only (1 email/day at configured IST hour)** delivery modes, optional admin approval holds on sensitive statuses, live variable rendering preview, connection verification, and delivery audit logs.
- **Analytics & Scheduling Calendar**: Interactive monthly placement calendar, batch-wise placement rates, average/median/highest CTC metrics, CTC band distribution, company hiring funnel, and NIRF-ready CSV summary export.
- **RBAC & Security Governance**: Fine-grained permission matrix with per-user permission grants/revokes, token-version session revocation, column-guard triggers, and Row-Level Security across all 22 PostgreSQL tables.

---

## AI RAG Assistant, PaddleOCR & Knowledge Base (Phase 2 — Future Scope)

ConnectX includes the database metadata columns (`students.resume_extracted_text`, `placement_guidelines`, `rag_documents`), admin document indexing UI (`/rag-assistant`), and API contracts reserved for the **Phase 2 AI RAG Assistant & Resume Intelligence** milestone:
- **PaddleOCR (`PP-StructureV3`) Extraction**: Layout-aware, reading-order-preserving parsing of multi-column student resumes, scanned mark sheets, official Placement Guideline PDFs, and recruiter CTC brochures.
- **Hybrid Retrieval & Cross-Encoder Reranking**: `pgvector` HNSW semantic search combined with PostgreSQL `tsvector` lexical ranking (Reciprocal Rank Fusion) and cross-encoder reranking (`BAAI/bge-reranker-v2-m3`).
- **Zero-Hallucination & Tenant Isolation**: Pre-filtered DB visibility isolation so students query only their own resume and published policies, grounded with deterministic SQL eligibility/cutoff verification and NLI faithfulness gating.

---

## Workspace Modules & Deployment

- `frontend/` — React 19 + TypeScript + Tailwind CSS v4 + Vite (Admin Portal & Student Portal + Nginx container config)
- `backend/` — Node.js + Express + TypeScript + Zod + Nodemailer + Supabase Admin SDK + Vitest suite
- `db/` — Unified idempotent Supabase PostgreSQL schema, views, storage buckets, and Row-Level Security policies
- `tests/` — Automated Python `pytest` end-to-end verification suite
- `.github/workflows/ci.yml` — Automated GitHub Actions CI/CD pipeline (backend & frontend checks, PostgreSQL 17 RLS schema validation, and Docker image builds)
- `docker-compose.yml` & `.env.example` — Container orchestration for backend API (`:4000`) and frontend (`:5173`)
