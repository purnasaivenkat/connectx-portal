# ConnectX Shared API Contract & Database Alignment

This document defines the shared API endpoints, authentication/RBAC model, and PostgreSQL/Supabase entity schemas used across:
- **ConnectX Frontend** (`frontend/` — unified Admin Portal + Student Portal)
- **ConnectX Backend** (`backend/` — Node.js + Express)
- **ConnectX Database** (`db/` — Supabase PostgreSQL & Storage)

See the full platform diagram in [mermaid-diagram-2026-12-07-115256.png](mermaid-diagram-2026-12-07-115256.png).

---

## 1. Unified Authentication & RBAC (Shared)

There is **no separate admin database or auth provider**. Both portal views authenticate against the unified Supabase Auth + Express JWT authorization layer.

- `POST /api/v1/auth/login` -> `{ email, password }` -> returns `AuthSession` (`accessToken`, `user: { id, email, fullName, role, ... }`)
- `GET /api/v1/auth/me` -> returns current authenticated `AuthUser`
- `POST /api/v1/auth/logout` -> revokes session

### Role Contract (`UserRole`)
| Role | Portal View | Notes |
| --- | --- | --- |
| `student` | Student Portal | Student dashboard, opportunities, eligibility checker, profile, hackathons |
| `super_admin` | Admin Portal (full) | TPO Head; full RBAC + settings control |
| `placement_officer` | Admin Portal | Manages drives, companies, recruitment rounds, emails, verification |
| `coordinator` | Admin Portal (scoped) | Drive coordination, scheduling, applications, hackathons |
| `faculty_viewer` | Admin Portal (read-only) | Views analytics, drives, and reports |

---

## 2. Shared REST Endpoints (`/api/v1`)

### Student Records (Student APIs)
- `GET /students` — Admin lists/filters students (`batch`, `verificationStatus`, `placementStatus`, `search`)
- `POST /students` — Admin creates student record
- `PATCH /students/:id/verify` — Admin verifies or flags academic/resume record (`verificationStatus`)
- `PATCH /students/:id` — Admin updates placement or record metadata

### Companies, Placement Drives & Dynamic Rounds (Company & Drive APIs + Eligibility Engine)
- `GET /companies` | `POST /companies` | `PATCH /companies/:id` | `DELETE /companies/:id`
- `GET /drives` | `POST /drives` | `PATCH /drives/:id` | `DELETE /drives/:id`
- `PUT /drives/:id/stages` — Configure company-specific `RecruitmentStage[]` (`stageId`, `stageName`, `stageOrder`, `stageType`, `isActive`)
- `POST /drives/:id/check-eligibility` — Shared Eligibility Engine endpoint

### Applications & Dynamic Recruitment Pipeline
- `GET /applications` — Admin filters by `driveId`, `status`, `batch`, `search`
- `POST /applications` — Submit/record application (triggers `application_submitted` & `eligibility_evaluated` emails)
- `PATCH /applications/bulk-status` — Bulk shortlist / reject (triggers `shortlisted` / `round_failed` emails)
- `GET /recruitment/pipeline` — Stage-wise candidates using drive's dynamic `recruitmentStages`
- `POST /recruitment/pipeline` — Add shortlisted candidate to initial dynamic round (triggers `shortlisted` email)
- `PATCH /recruitment/pipeline/:id/stage` — Advance candidate stage, update `CandidateStageStatus`, score, notes, or release offer, appending `CandidateStageHistory` and triggering stage-specific emails
- `GET /recruitment/pipeline/:id/history` — Candidate's full stage progression history

### Event-Driven Email Automation (Notification Service + Resend)
- `GET /emails/templates` | `POST /emails/templates`
- `GET /emails/rules` | `PATCH /emails/rules/:id` — Enable/disable lifecycle triggers, bind templates, require approval
- `POST /emails/trigger` — Dispatch rendered automated email via Resend
- `GET /emails/logs` | `PATCH /emails/logs/:id/approve` — View delivery logs & approve queued emails
- `GET /emails/campaigns` | `POST /emails/campaigns`

### Hackathons, Guidelines, RAG, Calendar, Analytics & Settings
- `GET /hackathons` | `POST /hackathons` | `PATCH /hackathons/:id` | `DELETE /hackathons/:id`
- `GET /guidelines` | `POST /guidelines` | `PATCH /guidelines/:id/toggle-publish` | `DELETE /guidelines/:id`
- `GET /rag/documents` | `POST /rag/documents` | `POST /rag/query`
- `GET /calendar/events` | `POST /calendar/events` | `PATCH /calendar/events/:id`
- `GET /analytics/overview`
- `GET /settings` | `PATCH /settings` | `GET /audit-logs`

---

## 3. Standard Response Envelope & Backend Handoff Payloads

Every Node.js + Express endpoint MUST return the shared `ApiResponse<T>` envelope (or `204 No Content` for `DELETE`):

```json
{
  "success": true,
  "data": {},
  "message": "Optional status note",
  "timestamp": "2026-12-13T09:00:00.000Z"
}
```

Error responses MUST return an HTTP 4xx/5xx status with:

```json
{
  "success": false,
  "code": "VALIDATION_ERROR",
  "message": "Human-readable error description"
}
```

### Key Payloads for Backend Implementation
- `POST /api/v1/auth/register` -> `{ fullName, email, password, rollNumber?, batch? }` -> creates a `student` user in Supabase Auth + `user_profiles` + `students` and returns `AuthSession`.
- `POST /api/v1/drives` / `PUT /api/v1/drives/:id/stages` -> accepts `recruitmentStages: RecruitmentStage[]` (`stageId`, `driveId`, `stageName`, `stageOrder`, `stageType`, `isActive`).
- `PATCH /api/v1/recruitment/pipeline/:id/stage` -> `{ targetStageId, targetStageName, stageStatus, score?, interviewerNotes?, offerCtcLpa? }` -> updates `recruitment_pipeline`, appends `candidate_stage_history`, and invokes `Notification Service` (`Resend`).
- `POST /api/v1/emails/trigger` -> `{ triggerEvent, recipientEmail, recipientName, companyName, driveTitle, roundName?, variables }` -> evaluates `email_automation_rules` + `email_templates`, dispatches via Resend when `enabled && !requireApproval`, and writes to `email_logs`.

---

## 4. Switching from Mock Data to Live Express API

1. All mock stores live in `frontend/src/mocks/`.
2. All API calls (both Admin Portal and Student Portal views) go through `frontend/src/services/api/` modules matching `backend/src/routes/api.endpoints.ts`.
3. Toggle `VITE_USE_MOCK_API=false` and set `VITE_API_BASE_URL=http://localhost:4000/api/v1` in `frontend/.env` to connect directly to the Node.js + Express backend without changing any UI component.
