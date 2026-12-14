# ConnectX Placement Club Platform — Universal AI University

**ConnectX** is an institutional campus placement management portal for **Universal AI University**, built around a single unified **Admin Portal** and **Student Portal** backed by Express.js, Supabase (PostgreSQL + Authentication + Storage + Row-Level Security), and event-driven email automation.

---

## Platform Architecture

ConnectX uses one shared authentication and data backbone. After signing in at the unified portal (styled with a cobalt-blue, emerald-accent, and white institutional theme reflecting live **College Name**, **Portal Name**, and **Logo** branding):
- **`super_admin`**, **`placement_officer`**, **`coordinator`**, and **`faculty_viewer`** roles are routed to the **Admin Placement Cell Command Center**.
- **`student`** accounts are routed directly to the **Student Placement Portal**.

Real-time updates flow from Admin Settings, Branding & Placement Governance Policies, Student Directory, and Company Drive Slots via Server-Sent Events (`/api/v1/events/stream`) so students and staff stay synchronized without manual reloads.

---

## Core Functionality

### 1. Enrollment Governance & Cohort-Key Self-Registration
- **Admin-Configured Batches & Streams**: Super Admins manage dynamic academic batches/cohorts, departments/streams, faculty designations, and custom student profile sections (`GitHub`, `LinkedIn`, `HackerRank`, etc.) from a single source of truth in **Settings**.
- **Cohort Enrollment Keys & Locked Intake**: Super Admins generate reusable or cohort-specific **Enrollment Keys** in Settings, pre-assigning each key's default `batch`, `department`, `degree`, `university`, and optional `section`. When students open **Student Register**, they enter only their **Enrollment Key**, **Student ID / Roll Number**, **Full Name**, **Email**, and **Password**—with zero student-side batch/stream dropdowns.
- **Admin Approval Gate**: Self-registered students enter a **Pending Review** queue inside the Admin Student Directory (seeing a gated waiting card until approved). Once an Admin clicks **Approve**, the student unlocks portal applications and hackathon registrations immediately while keeping their Admin-assigned identity and academic metrics (`roll_number`, `full_name`, `batch`, `department`, `cgpa`, `active_backlogs`, `tenth_percent`, `twelfth_percent`) locked server-side.

### 2. Student Portal Capabilities
- **Profile via Avatar / Topbar Pill**: Profile settings and document uploads live directly on `/profile` when clicking the student's avatar/name chip in the sidebar or topbar (keeping the sidebar focused on core placement workflows).
- **Student Dashboard**: Displays live profile completion score, verification/approval status, active placement status, eligible open slots count, active round tracking, and upcoming interview/event schedules.
- **Integrated Opportunities Hub (`/opportunities`)**: Full-width centered hub banner (`Hackathons, Opportunities, Achievements & Internships`) featuring a centered 5-tab bar with **`Opportunities`** centered and selected by default:
  - **Opportunities (Default Center View)**: Combines open placements and internships, live **Offer Policy Cap (`X/Y offers held`)** tracking, skill matches, inline sub-filters (`All Slots`, `Placements`, `Internships & PPO`, `Applied by Me`), detailed slot modals, and round progression chips.
  - **Internships**: Dedicated filtered view for internship and PPO opportunities.
  - **Hackathons**: Active campus/sponsored hackathons with banner media, full descriptions, official/circulation form links, track selection, team registration before deadlines, and auto-close timers.
  - **Achievements Carousel**: Single-screen showcase with directional slide transitions, animated progress timer bar, pause/arrow controls, concise captions, and click-to-expand story modals.
  - **My Applications**: Dedicated view of submitted applications, current selection round, uploaded or default PDF resume links, withdrawal controls, and Offer Accept/Decline actions.
- **Interviews & Synced Calendar (`/interviews`, `/calendar`)**: Dedicated Interviews workspace auto-synced with placement drive rounds (displaying scheduled dates, time windows, venues/meeting links, panel feedback, and scores) paired with Monthly/List calendar views.
- **Dual PDF Resume & Academic Certificate Workflow**:
  - Students upload a **Default Profile PDF Resume** along with **10th & 12th Certificate / Marksheet PDFs** on their Profile page with inline sidebar-free preview and one-click download.
  - When applying to a specific Company Slot, students can upload a tailored **Resume PDF** for that drive; if skipped, ConnectX automatically links their **Default Profile PDF Resume**.
- **Eligibility Checker**: Read-only criteria matcher evaluated automatically from Admin-managed `CGPA`, `Active Backlogs`, `10th %`, `12th %`, `Batch`, and `Department` against open company slots.
- **Placement Guidelines PDF Viewer**: Admin-published Placement Cell guideline PDFs rendered inline inside a sidebar-free scrollable document viewer with direct PDF download support.
- **Notifications History (`/notifications`)**: Instant 3-second toast alerts paired with a topbar bell archive storing unread/read placement, eligibility, interview, and offer notifications.

### 3. Admin Placement Cell Operations
- **Company Management & Slot Workspaces (`/drives/:driveId`)**: Recruiting visits are organized inside dedicated **Company Slot Workspaces** combining company branding logos, eligibility checks across all students, multi-round stage progression, compact candidate inspection modals, score/feedback recording, interview scheduling, and offer release.
- **Bulk PDF-Only Applicant Resume ZIP Export**: Download all collected applicant resumes for any placement drive/slot as a single `.zip` archive containing **only the `.pdf` resumes** (`slot_custom` or fallback `default_profile`), cleanly renamed as `<ROLL_NUMBER>_<Full_Name>.pdf`, directly from the Slot Workspace, Placement Drives, or Applications pages.
- **Company-Segregated Applications (`/applications`)**: Inspect, approve/shortlist, bulk-update, and download collected slot resumes organized cleanly company-by-company.
- **Batch-Wise Student Directory (`/students`)**: View students' **Default Profile PDF Resume** and **10th/12th PDF Certificates** inline right from the directory table or Inspect modal; edit Admin-controlled `CGPA`, `Active Backlogs`, `10th %`, and `12th %`; download dynamic `.xlsx` starter templates reflecting custom profile fields; import bulk rosters via Excel/CSV upload or paste list (honoring the `autoVerifyCgpaFromErp` governance flag); export filtered CSVs.
- **Settings Control Center (`/settings`)**:
  - **Profile & Password**: Accessed directly by clicking the Admin sidebar logo/brand header or topbar profile pill.
  - **Batches, Departments & Custom Profile Fields**: Single-source-of-truth academic configuration plus Cohort Enrollment Key generator.
  - **Enclosed Hackathons & Permanent Achievements**: Manage timed Hackathons (banner image, circulation link, start/end timestamps, optional auto-delete on close) and permanent Achievements without cluttering the sidebar.
  - **Placement Governance & Portal Branding**: Live customizable **Logo**, **Short Brand Name**, **Institution Full Name**, and **Portal Subtitle** synced across Sign-In, Admin, and Student portals via SSE, plus `Academic Cycle`, `Placement Cell Email`, **`Max Offers per Student`** (limits accepted/selected offers per cycle before locking further applications/offer acceptances), `Dream / Super Dream LPA` classification thresholds, `autoVerifyCgpaFromErp`, and `allowStudentSelfWithdrawBeforeShortlist`.
  - **Staff RBAC & Audit Logs**: Fine-grained role matrix (`super_admin`, `placement_officer`, `coordinator`, `faculty_viewer`), per-user permission overrides, and centralized audit activity logs.
- **Email Automation & Daily Digest (`/email-automation`)**:
  - Interchangeable single-service transport supporting **Microsoft 365 / Outlook SMTP** (`smtp.office365.com:587`) and **Resend API** via `.env`.
  - Event-driven notifications across 14 lifecycle milestones (automatically notifying only **eligible** students when a new slot opens, plus application, shortlist, round pass/hold/rejection, interview, selection, and offer events).
  - Supports **Immediate**, **Hybrid (Urgent Immediate + Consolidated Daily Digest)**, or **Daily Digest Only (1 summary email/day at configured IST hour)** delivery modes, approval queues, variable templates, SMTP verify/test dispatch, and delivery logs.
- **Analytics & Scheduling Calendar (`/analytics`, `/calendar`)**: Interactive monthly calendar with reschedule workflows, batch-wise placement rates, average/median/highest CTC metrics, CTC tier distribution, company hiring funnel, and NIRF-ready CSV export.

---

## AI RAG Assistant, PaddleOCR & Knowledge Base (Phase 2 — Future Scope)

ConnectX includes the database metadata columns (`students.resume_extracted_text`, `placement_guidelines`, `rag_documents`), admin document indexing UI (`/rag-assistant`), and API contracts reserved for the **Phase 2 AI RAG Assistant & Resume Intelligence** milestone:
- **PaddleOCR (`PP-StructureV3`) Extraction**: Layout-aware, reading-order-preserving parsing of multi-column student resumes, scanned mark sheets, official Placement Guideline PDFs, and recruiter CTC brochures.
- **Hybrid Retrieval & Cross-Encoder Reranking**: `pgvector` HNSW semantic search combined with PostgreSQL `tsvector` lexical ranking (Reciprocal Rank Fusion) and cross-encoder reranking (`BAAI/bge-reranker-v2-m3`).
- **Zero-Hallucination & Tenant Isolation**: Pre-filtered DB visibility isolation so students query only their own resume and published policies, grounded with deterministic SQL eligibility/cutoff verification and NLI faithfulness gating.

---

## Workspace Modules & Deployment

- `frontend/` — React 19 + TypeScript + Tailwind CSS v4 + Vite (Admin Portal & Student Portal + Nginx container config)
- `backend/` — Node.js + Express + TypeScript + Zod + Nodemailer + JSZip + Supabase Admin SDK + Vitest suite
- `db/` — Unified idempotent Supabase PostgreSQL schema, views, storage buckets, and Row-Level Security policies
- `tests/` — Automated Python `pytest` end-to-end verification suite
- `.github/workflows/ci.yml` — Automated GitHub Actions CI/CD pipeline (backend & frontend checks, PostgreSQL 17 RLS schema validation, and Docker image builds)
- `docker-compose.yml` & `.env.example` — Container orchestration for backend API (`:4000`) and frontend (`:5173`)
