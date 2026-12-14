# ConnectX Backend — Node.js + Express + Supabase API

REST API and automation server powering both the **ConnectX Admin Portal** and **Student Portal**.

## Implemented Services
- **Authentication & RBAC (`modules/auth.routes.ts`, `middleware/auth.middleware.ts`)**:
  - Supabase Auth JWT verification (`requireAuth`) with `is_active` enforcement and `token_version` session revocation.
  - Admin-configured **Cohort Enrollment Keys** on `POST /api/v1/auth/register`, assigning server-locked `batch`, `department`, `degree`, and `section` defaults while placing self-registered students into `pending` approval status until Admin verification.
  - Role-Based Access Control across `super_admin`, `placement_officer`, `coordinator`, `faculty_viewer`, and `student`, with per-user `permissionOverrides`.
- **Student Directory & Locked Academic Governance (`modules/students.routes.ts`)**:
  - Batch-wise filtering, `.xlsx` dynamic template generation matching configured custom fields and Admin-controlled metrics (`cgpa`, `activeBacklogs`, `tenthPercent`, `twelfthPercent`), bulk JSON and Excel/CSV import (respecting `platform_settings.auto_verify_cgpa_from_erp`), PDF resume & 10th/12th certificate upload/signing via Supabase Storage (`student-resumes`), and Admin verification approval.
  - Server-side lock preventing students from altering Admin-managed identity/academic fields (`roll_number`, `full_name`, `batch`, `department`, `branch`, `cgpa`, `active_backlogs`, `tenth_percent`, `twelfth_percent`) on `PATCH /api/v1/students/me`.
- **Companies, Placement Slots, Eligibility & Bulk Resume ZIP (`modules/companies.routes.ts`, `modules/drives.routes.ts`)**:
  - Slot-centric workspaces (`/drives/:id/workspace`), shared `evaluateStudentEligibility`, ordered custom `recruitment_stages`, auto-enrollment of eligible batches, eligible-only new opportunity emails, and `GET /drives/:id/resumes-zip` (`jszip` PDF-only archive renaming applicant resumes cleanly to `<ROLL_NUMBER>_<Full_Name>.pdf`).
- **Applications & Dynamic Recruitment Pipeline (`modules/applications.routes.ts`, `modules/recruitment.routes.ts`)**:
  - Tailored slot PDF upload or automatic fallback to the student's default profile PDF, consistent `max_offers_per_student` cap enforcement across applications and offer acceptances, stage progression with `candidate_stage_history`, offer accept/decline responses, `GET /students/me/interviews` drive-round schedule linking, and dynamic highest-CTC placement status recalculation.
- **Email Automation & Daily Digest (`services/emailTransport.ts`, `services/notificationService.ts`, `modules/emails.routes.ts`)**:
  - Single interchangeable `sendEmail` helper supporting **Microsoft 365 SMTP** (TLS 1.2+) and **Resend API**, plus connection verification (`POST /emails/verify`) and test dispatch (`POST /emails/test`).
  - Hybrid/Daily Digest bundler (`APP_TIMEZONE`-aware scheduler) and scheduled bulk campaigns.
- **Operations, Hackathons, Achievements, Calendar, Media, RAG & Settings (`modules/operations.routes.ts`)**:
  - Auto-closing Hackathons, permanent Achievements showcase, Placement Guidelines with multipart PDF upload & signed inline URLs (`guideline-attachments`), media uploads (`portal-media`), Calendar events, Analytics, SSE realtime updates (`/events/stream` including `settings_changed` on Branding & Platform Settings saves), and public portal config (`/public-config` exposing live branding, `placementCellEmail`, and `maxOffersPerStudent`).

## Verification
```bash
npm run typecheck
npm run build
npm test
```
