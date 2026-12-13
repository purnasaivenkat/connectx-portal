# ConnectX Shared API Contract & Database Alignment

API endpoints, authentication/RBAC model, and PostgreSQL/Supabase entity contracts shared across:
- **Frontend** (`frontend/` — unified Admin Portal + Student Portal)
- **Backend** (`backend/` — Node.js + Express)
- **Database** (`db/` — Supabase PostgreSQL & Storage)

---

## 1. Unified Authentication, Registration Secret Code & RBAC

Both portal views authenticate against the shared Supabase Auth + Express JWT layer (`requireAuth`).

- `POST /api/v1/auth/login` -> `{ email, password }` -> returns `AuthSession`.
- `POST /api/v1/auth/register` -> `{ fullName, email, password, rollNumber?, batch?, department?, branch?, secretCode? }` -> validates Admin-configured secret registration code (`system_settings['registration_config']`), creates a `student` user (`verification_status = 'pending'`), and returns `AuthSession`.
- `GET /api/v1/auth/me` | `PATCH /api/v1/auth/me` | `POST /api/v1/auth/change-password` | `POST /api/v1/auth/refresh` | `POST /api/v1/auth/logout`

### Role Contract (`UserRole`)
| Role | Portal View | Notes |
| --- | --- | --- |
| `student` | Student Portal | Self-service profile (batch & stream locked to Admin), PDF resume, slots, offers, hackathons, achievements |
| `super_admin` | Admin Portal (full) | TPO Head; full RBAC, batches/departments/fields, registration secret code & platform governance |
| `placement_officer` | Admin Portal | Companies, drives/slots, recruitment rounds, emails, student approval & verification |
| `coordinator` | Admin Portal (scoped) | Drive coordination, scheduling, applications, hackathons |
| `faculty_viewer` | Admin Portal (read-only) | Views analytics, drives, and reports |

---

## 2. Core REST Endpoints (`/api/v1`)

### Public Config & Realtime Updates
- `GET /public-config` — Returns `batches`, `departments`, `studentProfileFields`, `branding`, `academicCycle`, `institutionName`, and boolean `registrationCodeRequired` (secret code string is never exposed).
- `GET /events/stream` — Authenticated Server-Sent Events (`settings_changed`, `directory_changed`, `staff_changed`, `drives_changed`).

### Student Records (`students`)
- `GET /students` | `POST /students` | `POST /students/bulk` | `POST /students/upload` | `GET /students/template`
- `PATCH /students/:id/verify` — Admin approves (`verified`), resets (`pending`), or flags (`flagged`) student registrations/records.
- `PATCH /students/:id` | `POST /students/:id/password` | `DELETE /students/:id`
- `GET /students/me` | `PATCH /students/me` (blocks student edits to Admin-locked `batch`/`department`/`branch`) | `POST /students/me/resume` (PDF only)
- `GET /students/me/notifications` | `PATCH /students/me/notifications/:id/read`

### Companies, Placement Drives & Unified Slot Workspace
- `GET /companies` | `POST /companies` | `PATCH /companies/:id` | `DELETE /companies/:id`
- `GET /drives` | `POST /drives` | `PATCH /drives/:id` | `DELETE /drives/:id`
- `GET /drives/:id/workspace` | `GET /drives/:id/eligible-students` | `POST /drives/:id/enroll` | `PUT /drives/:id/stages` | `POST /drives/:id/check-eligibility`

### Applications & Dynamic Recruitment Pipeline
- `GET /applications` | `GET /applications/me` | `POST /applications` (tailored slot PDF or default profile PDF fallback; reactivates withdrawn rows) | `POST /applications/:id/resume` | `PATCH /applications/bulk-status` | `PATCH /applications/:id/withdraw`
- `GET /recruitment/pipeline` | `GET /recruitment/my-pipeline` | `POST /recruitment/pipeline` | `PATCH /recruitment/pipeline/:id/stage` | `POST /recruitment/pipeline/:id/respond-offer` | `GET /recruitment/pipeline/:id/history` | `DELETE /recruitment/pipeline/:id`

### Email Automation & Daily Digest (`/emails`)
- `GET /emails/status` | `POST /emails/verify` | `POST /emails/test`
- `GET /emails/preferences` | `PUT /emails/preferences` | `POST /emails/dispatch-digest`
- `GET /emails/templates` | `POST /emails/templates` | `PATCH /emails/templates/:id` | `DELETE /emails/templates/:id`
- `GET /emails/rules` | `PATCH /emails/rules/:id` | `POST /emails/trigger`
- `GET /emails/logs` | `PATCH /emails/logs/:id/approve` | `PATCH /emails/logs/:id/reject`
- `GET /emails/campaigns` | `POST /emails/campaigns` | `DELETE /emails/campaigns/:id`

### Hackathons, Achievements, Guidelines, RAG (Future Scope), Calendar, Analytics & Settings
- `GET /hackathons` | `POST /hackathons` *(supports `imageUrl` & `externalLink`)* | `POST /hackathons/:id/register` | `PATCH /hackathons/:id` | `DELETE /hackathons/:id`
- `GET /achievements` | `POST /achievements` *(supports `imageUrl`)* | `PATCH /achievements/:id` | `DELETE /achievements/:id`
- `GET /guidelines` | `POST /guidelines` | `PATCH /guidelines/:id` | `PATCH /guidelines/:id/toggle-publish` | `DELETE /guidelines/:id`
- `GET /rag/documents` | `POST /rag/documents` | `POST /rag/query` *(Future Scope — Phase 2 pgvector pipeline)*
- `GET /calendar/events` | `POST /calendar/events` | `PATCH /calendar/events/:id` | `DELETE /calendar/events/:id`
- `GET /analytics/overview`
- `GET /settings` | `PATCH /settings` | `GET /audit-logs`
- `GET /settings/structure` | `GET/PUT /settings/batches` | `GET/PUT /settings/departments` | `GET/PUT /settings/designations` | `GET/PUT /settings/profile-fields` | `GET/PUT /settings/branding` | `GET/PUT /settings/registration-code` | `POST /settings/structure/reset`
- `GET/POST /settings/users` | `PATCH /settings/users/:id` | `POST /settings/users/:id/password` | `DELETE /settings/users/:id`
