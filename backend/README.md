# ConnectX Backend — Shared Node.js + Express API Contract

This folder defines the **shared backend API structure, RBAC middleware contract, and service boundaries** for the ConnectX Placement Club Platform.

> **Important:** Both the **Admin Portal** and **Student Portal** views inside `../frontend` communicate with this single shared Express + Supabase layer.

## Architecture Mapping (from `../docs/mermaid-diagram-2026-12-07-115256.png`)
| Backend Service | External / Storage Integration | Primary Consumers |
| --- | --- | --- |
| **Authentication & Authorization** | Supabase Authentication + JWT RBAC | Admin Portal + Student Portal |
| **Student APIs** | PostgreSQL `students` + Supabase Storage (resumes) | Admin (verify/manage) + Student (profile/resume) |
| **Company & Drive APIs** | PostgreSQL `companies`, `placement_drives`, `recruitment_stages` | Admin (CRUD/rounds/publish) + Student (listings) |
| **Eligibility Engine** | Shared rule evaluation against `students` & `placement_drives` | Admin (bulk validation) + Student (Eligibility Checker) |
| **Application Management** | PostgreSQL `applications` | Admin (shortlist/reject) + Student (apply/track) |
| **Recruitment & Selection** | PostgreSQL `recruitment_pipeline`, `candidate_stage_history` | Admin (dynamic stage progression/offers) + Student (status) |
| **Scheduling Service** | Calendar & Interview Events | Admin (schedule panels) + Student (notifications/calendar) |
| **Notification Service** | Resend Email Service (`email_templates`, `email_automation_rules`, `email_logs`) | Automated lifecycle triggers + Admin campaigns |
| **RAG Service** | AI Model + pgvector Document Retrieval + Supabase Storage | Admin (index/query) + Student (Placement RAG Assistant) |
| **Analytics Service** | PostgreSQL aggregations | Admin (Analytics & Reports) |

## Files
- `src/config/services.manifest.ts` — Complete service registry & role permissions
- `src/middleware/rbac.contract.ts` — Shared Supabase JWT + RBAC authorization contract
- `src/routes/api.endpoints.ts` — Shared `/api/v1` REST endpoint catalog matching `../frontend/src/services/api/`
