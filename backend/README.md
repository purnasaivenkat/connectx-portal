# ConnectX Backend — Node.js + Express + Supabase API

REST API and automation server powering both the **ConnectX Admin Portal** and **Student Portal**.

## Implemented Services
- **Authentication & RBAC (`modules/auth.routes.ts`, `middleware/auth.middleware.ts`)**:
  - Supabase Auth JWT verification (`requireAuth`) with `is_active` enforcement and `token_version` session revocation.
  - Admin-configured **Cohort Enrollment Keys** on `POST /api/v1/auth/register`, assigning server-locked `batch`, `department`, `degree`, and `section` defaults while placing self-registered students into `pending` approval status until Admin verification.
  - Role-Based Access Control across `super_admin`, `placement_officer`, `coordinator`, `faculty_viewer`, and `student`, with per-user `permissionOverrides`.
- **Student Directory & Locked Batch/Stream Governance (`modules/students.routes.ts`)**:
  - Batch-wise filtering, `.xlsx` dynamic template generation matching configured custom fields, bulk JSON and Excel/CSV import (up to 5,000 rows), PDF resume upload/signing via Supabase Storage, and Admin verification approval.
  - Server-side lock preventing students from altering their Admin-assigned `batch` or `department`/`branch` on `PATCH /api/v1/students/me`.
- **Companies, Placement Slots & Dynamic Rounds (`modules/companies.routes.ts`, `modules/drives.routes.ts`)**:
  - Slot-centric workspaces (`/drives/:id/workspace`), shared `evaluateStudentEligibility`, ordered custom `recruitment_stages`, and auto-enrollment of eligible batches.
- **Applications & Dynamic Recruitment Pipeline (`modules/applications.routes.ts`, `modules/recruitment.routes.ts`)**:
  - Tailored slot PDF upload or automatic fallback to the student's default profile PDF, offer-cap validation, stage progression with `candidate_stage_history`, offer accept/decline responses, and dynamic highest-CTC placement status recalculation.
- **Email Automation & Daily Digest (`services/emailTransport.ts`, `services/notificationService.ts`, `modules/emails.routes.ts`)**:
  - Single interchangeable `sendEmail` helper supporting **Microsoft 365 SMTP** (TLS 1.2+) and **Resend API**, plus connection verification (`POST /emails/verify`) and test dispatch (`POST /emails/test`).
  - Hybrid/Daily Digest bundler (`APP_TIMEZONE`-aware scheduler) and scheduled bulk campaigns.
- **Operations, Hackathons, Achievements, Calendar, RAG & Settings (`modules/operations.routes.ts`)**:
  - Auto-closing Hackathons, permanent Achievements showcase, Placement Guidelines with multipart PDF upload & signed inline URLs (`guideline-attachments`), Calendar events, Analytics, SSE realtime updates (`/events/stream`), and Admin System Settings (`/settings/batches`, `/departments`, `/designations`, `/profile-fields`, `/registration-code`, `/branding`, `/users`).

## Verification
```bash
npm run typecheck
npm run build
npm test
```
