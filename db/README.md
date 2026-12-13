# ConnectX Database — Shared Supabase PostgreSQL & Storage

This folder defines the **single, unified database schema and Row-Level Security (RLS) policies** shared across both the Admin Portal and Student Portal views.

## Schema Highlights
- `user_profiles`, `students` (year cohorts `2023-2027`, `2024-2028`, `2025-2029`), `companies`, `placement_drives`
- `recruitment_stages` & `candidate_stage_history` — Dynamic company-specific interview rounds and full candidate progression audit trail
- `applications`, `recruitment_pipeline`
- `email_templates`, `email_automation_rules`, `email_campaigns`, `email_logs` — Event-driven Resend notification templates, per-trigger automation switches, and delivery logs
- `hackathons`, `placement_guidelines`, `rag_documents`, `calendar_events`, `platform_settings`, `audit_logs`

## Files
- `schema/001_shared_core_schema.sql` — Core tables aligned with `../frontend/src/types/entities.ts`
- `schema/002_shared_rls_policies.sql` — Unified Supabase RLS policies separating `student` self-access from RBAC-authorized Admin operations
