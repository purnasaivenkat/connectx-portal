# ConnectX Frontend — Unified Admin & Student Portal

Built with **React 19 + Vite + TypeScript + Tailwind CSS v4** using a cohesive **Royal Blue (`#1D4ED8`), Deep Navy (`#0B1E3D`), Emerald Accent (`#059669`), and Crisp White (`#FFFFFF`)** institutional palette.

## Architecture (`src/`)
- `context/AuthContext.tsx` — Shared Supabase/Express session management, live session-refresh synchronization, and `can(permission)` checks.
- `context/SystemConfigContext.tsx` — Cached + Server-Sent Events (`SSE`) realtime synchronization for batches, departments, designations, live Portal Branding (syncing `document.title`), Placement Cell email, `maxOffersPerStudent`, registration code requirement, and dynamic student profile fields.
- `pages/auth/LoginPage.tsx` — Cobalt-blue to mist-blue to white unified Sign In & Cohort Enrollment Key Student Registration screen displaying live College Name, Portal Name, and Official Logo with password visibility toggle.
- `components/layout/AdminLayout.tsx` — Admin shell routing brand logo and profile pill clicks directly to `/settings?tab=profile` and notification bell to `/notifications`.
- `pages/` — Admin Portal modules: Dashboard, Student Directory (with inline Default PDF Resume & 10th/12th Certificate `View PDF` modal, Pending Registration approvals, and Excel/CSV import), Company Management, Placement Drives & Unified Company Slot Workspace (`/drives/:driveId` with PDF-only `Download Resumes (.zip)`), Company-grouped Applications, Compact Recruitment Pipeline, Placement Guidelines (PDF upload, sidebar-free preview & download), RAG Assistant (Phase 2 Blueprint), Email Automation & Daily Digest Console, Calendar & Interview Scheduling, Analytics & Reports, and Settings Control Center.
- `student/StudentPortalApp.tsx` — Scoped Student Portal featuring Pending Approval Hold Screen, Dashboard, integrated full-width centered **Opportunities Hub** (`Hackathons | Internships | Opportunities (Default Center) | Achievements | My Applications` with interactive animations and directional Achievements carousel transitions), dedicated **Interviews** tracker, synced Calendar, read-only Eligibility Checker, inline Guideline PDF viewer + download, and avatar/topbar-linked Profile (`10th/12th` certificate PDFs + default PDF resume).
- `services/api/` — Modular typed API clients (`auth`, `students`, `companiesAndDrives`, `applicationsAndRecruitment`, `operations`).

## Scripts
```bash
npm run dev
npm run typecheck
npm test
npm run build
```
