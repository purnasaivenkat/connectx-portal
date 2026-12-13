# ConnectX Frontend — Unified Admin & Student Portal

All frontend code lives inside `frontend/` and is built with **React 19 + Vite + Tailwind CSS v4 + TypeScript**.

## Folder Layout (`src/`)
- `types/` — Shared TypeScript models (`PlacementDrive`, `RecruitmentStage`, `CandidatePipelineItem`, `CandidateStageHistory`, `EmailAutomationRule`, `EmailLogEntry`, etc.)
- `rbac/` — Role-Based Access Control (`super_admin`, `placement_officer`, `coordinator`, `faculty_viewer`)
- `context/` — `AuthContext` managing shared authentication and portal switching
- `mocks/` — Separated mock store and default email automation rules/templates
- `services/api/` — Modular API layer (`auth`, `students`, `companiesAndDrives`, `applicationsAndRecruitment`, `operations`) with `VITE_USE_MOCK_API` toggle
- `components/` — Reusable UI primitives (`ui/`), `AdminLayout` (`layout/`), and `RecruitmentStagesEditor` (`recruitment/`)
- `pages/` — 13 Admin Portal modules (`dashboard`, `students`, `companies`, `drives`, `applications`, `recruitment`, `hackathons`, `guidelines`, `rag`, `emails`, `calendar`, `analytics`, `settings`) + `auth/LoginPage`
- `student/` — Scoped Student Portal (`StudentPortalApp`, `studentMockApi`, `student-portal.css`) bridged live to Admin drives, hackathons, calendar events, applications, and automated emails
- `utils/` — `recruitmentStages.ts`, `emailAutomation.ts`, `formatters.ts`, `cn.ts`

## Scripts
```bash
npm install
npm run dev       # Start Vite dev server
npm run typecheck # Run tsc --noEmit
npm test          # Run Vitest verification suite
npm run build     # Run tsc -b && vite build
```
