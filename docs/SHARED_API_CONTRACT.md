# ConnectX Shared API Contract & Database Alignment

This document defines the shared API endpoints, authentication/RBAC model, and PostgreSQL/Supabase entity schemas used across:
- **ConnectX Admin Portal** (this repository)
- **ConnectX Student Portal** (independently developed frontend)
- **ConnectX Backend** (Node.js + Express + Supabase PostgreSQL & Storage)

---

## 1. Unified Authentication & RBAC (Shared)

There is **no separate admin database or auth provider**. Both portals authenticate against the unified Supabase Auth + Express JWT authorization layer.

- `POST /api/v1/auth/login` -> `{ email, password }` -> returns `AuthSession` (`accessToken`, `user: { id, email, fullName, role, ... }`)
- `GET /api/v1/auth/me` -> returns current authenticated `AuthUser`
- `POST /api/v1/auth/logout` -> revokes session

### Role Contract (`UserRole`)
| Role | Portal Access | Notes |
| --- | --- | --- |
| `student` | Student Portal only | Admin Portal blocks login with a redirect notice to Student Portal |
| `super_admin` | Admin Portal (full) | TPO Head; full RBAC + settings control |
| `placement_officer` | Admin Portal | Manages drives, companies, recruitment, emails, verification |
| `coordinator` | Admin Portal (scoped) | Drive coordination, scheduling, applications, hackathons |
| `faculty_viewer` | Admin Portal (read-only) | Views analytics, drives, and reports |

---

## 2. Shared REST Endpoints (`/api/v1`)

### Student Records (Student APIs)
- `GET /students` — Admin lists/filters students (`batch`, `verificationStatus`, `placementStatus`, `search`)
- `GET /students/:id` — Detailed student profile
- `PATCH /students/:id/verify` — Admin verifies or flags academic/resume record (`verificationStatus`)
- `PATCH /students/:id` — Admin updates placement or record metadata

### Companies & Placement Drives (Company & Drive APIs + Eligibility Engine)
- `GET /companies` | `POST /companies` | `PATCH /companies/:id`
- `GET /drives` — Shared listing (Student Portal filters `open`/`ongoing`; Admin manages all statuses)
- `POST /drives` | `PATCH /drives/:id` | `DELETE /drives/:id`
- `POST /drives/:id/check-eligibility` — Shared Eligibility Engine endpoint used by Student Portal eligibility checker & Admin bulk validation

### Applications & Recruitment Pipeline
- `GET /applications` — Admin filters by `driveId`, `status`, `batch`, `search`
- `PATCH /applications/bulk-status` — Bulk shortlist / reject / move status
- `GET /recruitment/pipeline` — Stage-wise candidates (`shortlisted` -> `online_assessment` -> `technical_round_1` -> `technical_round_2` -> `hr_round` -> `offered` -> `offer_accepted` / `rejected`)
- `PATCH /recruitment/pipeline/:id/stage` — Advance candidate stage, score, notes, or release offer

### Hackathons Hub
- `GET /hackathons` | `POST /hackathons` | `PATCH /hackathons/:id`

### Guidelines & RAG Assistant (RAG Service + Supabase Storage)
- `GET /guidelines` | `POST /guidelines` | `PATCH /guidelines/:id`
- `GET /rag/documents` | `POST /rag/documents` (uploads & indexes into vector store)
- `POST /rag/query` — `{ query, scope: 'admin' | 'student' }` -> returns answer + `RagCitation[]`

### Email Automation (Notification Service + Resend)
- `GET /emails/templates`
- `GET /emails/campaigns` | `POST /emails/campaigns`

### Calendar & Interview Scheduling (Scheduling Service)
- `GET /calendar/events` | `POST /calendar/events` | `PATCH /calendar/events/:id`

### Analytics & Settings (Analytics Service + PostgreSQL)
- `GET /analytics/overview` — KPIs, batch-wise placement %, monthly offer trends, CTC distribution
- `GET /settings` | `PATCH /settings`
- `GET /audit-logs`

---

## 3. Switching from Mock Data to Live Express API

1. All mock datasets live exclusively in `frontend/src/mocks/data/`.
2. All API calls go through `frontend/src/services/api/` modules (`apiClient.ts` + domain services) matching `backend/src/routes/api.endpoints.ts`.
3. Database tables and RLS policies are defined in `db/schema/001_shared_core_schema.sql` and `db/schema/002_shared_rls_policies.sql`.
4. Toggle `VITE_USE_MOCK_API=false` and set `VITE_API_BASE_URL=http://localhost:4000/api/v1` in `frontend/.env` to connect directly to the Node.js + Express backend without changing any UI component.
