# ConnectX Database — Shared Supabase PostgreSQL & Storage

This folder defines the **single, unified database schema and Row-Level Security (RLS) policies** shared across both the **ConnectX Admin Portal** and the **ConnectX Student Portal**.

> **Important:** There is **no separate admin database**. Both portals read/write to the same Supabase PostgreSQL tables and Supabase Storage buckets via the shared Node.js + Express backend (and Supabase Auth).

## Files
- `schema/001_shared_core_schema.sql` — Shared tables (`user_profiles`, `students`, `companies`, `placement_drives`, `applications`, `recruitment_pipeline`, `hackathons`, `placement_guidelines`, `rag_documents`, `email_templates`, `email_campaigns`, `calendar_events`, `platform_settings`, `audit_logs`) matching `../frontend/src/types/entities.ts`.
- `schema/002_shared_rls_policies.sql` — Unified Supabase RLS policies separating `student` self-access from RBAC-authorized Admin operations.
