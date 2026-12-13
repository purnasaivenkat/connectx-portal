# ConnectX Frontend — Unified Admin & Student Portal

Built with **React 19 + Vite + TypeScript + Tailwind CSS v4** in a cohesive **Blue (`#1D4ED8`), White (`#FFFFFF`), and Dark Blue (`#0B1E3D`)** institutional palette.

## Architecture (`src/`)
- `context/AuthContext.tsx` — Shared Supabase/Express session management, live session-refresh synchronization, and `can(permission)` checks.
- `context/SystemConfigContext.tsx` — Cached + Server-Sent Events (`SSE`) realtime synchronization for batches, departments, designations, branding, registration code requirement, and dynamic student profile fields.
- `pages/auth/LoginPage.tsx` — Unified Sign In and Cohort Enrollment Key Student Self-Registration (5 inputs only; Admin pre-assigned batch & stream locked server-side until Admin approval).
- `pages/` — Admin Portal modules: Dashboard, Student Directory (with Pending Registration approval queue & Excel/CSV import), Company Management, Placement Drives & Unified Company Slot Workspace (`/drives/:driveId`), Applications, Recruitment Pipeline, Placement Guidelines (with PDF upload & inline modal preview), RAG Assistant (Phase 2 Blueprint), Email Automation & Daily Digest Console, Calendar & Interview Scheduling, Analytics & Reports, and Settings Control Center (Batches, Departments, Cohort Enrollment Keys, Custom Profile Fields, Enclosed Hackathons, Permanent Achievements, Staff RBAC, Profile & Branding).
- `student/StudentPortalApp.tsx` — Scoped Student Portal featuring Pending Approval Hold Screen, Overview Dashboard, single combined **Opportunities & Hub** (`Internship & Placement Opportunities`, `Hackathons`, and `Achievements`), Slot vs Default PDF resume upload + inline PDF preview, Eligibility Checker, Interview Calendar, Readiness & Career Prep + official Guideline PDF viewer, and Admin-locked Batch/Stream Profile view.
- `services/api/` — Modular typed API clients (`auth`, `students`, `companiesAndDrives`, `applicationsAndRecruitment`, `operations`).

## Scripts
```bash
npm run dev
npm run typecheck
npm test
npm run build
```
