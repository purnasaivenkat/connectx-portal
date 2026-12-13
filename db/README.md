# ConnectX Database — Single Unified Supabase PostgreSQL & Storage Schema

Single idempotent SQL schema, analytics views, Storage buckets, and Role-Aware Row-Level Security (RLS) policies shared by both Admin and Student views in ConnectX.

## Schema File
- **`connectx_unified_schema.sql`** — Safe to run in the Supabase SQL Editor (and verified idempotent on PostgreSQL 17):
  - **Core Tables (22)**: `user_profiles`, `students`, `companies`, `placement_drives`, `recruitment_stages`, `applications`, `recruitment_pipeline`, `candidate_stage_history`, `hackathons`, `hackathon_registrations`, `achievements`, `placement_guidelines`, `rag_documents`, `email_templates`, `email_automation_rules`, `email_campaigns`, `email_logs`, `calendar_events`, `student_notifications`, `platform_settings`, `system_settings`, and `audit_logs`.
  - **System Configuration (`system_settings`)**: Stores configured `batches`, `departments`, `designations`, `student_profile_fields`, `branding`, `email_preferences`, and `registration_config` (Admin-updatable Student Self-Registration Secret Code).
  - **Email Automation Seeds**: Pre-seeds the 13 lifecycle email templates (`new_opportunity`, `application_submitted`, `eligibility_evaluated`, `shortlisted`, `round_scheduled`, `round_passed`, `round_on_hold`, `round_failed`, `interview_scheduled`, `selected`, `offer_released`, `offer_accepted`, `offer_declined`) and corresponding automation rules — with zero fake student/company records.
  - **Row-Level Security & Guards**: All 22 tables have RLS enabled (`anon` access revoked), paired with non-recursive `SECURITY DEFINER` role helpers, `is_trusted_service_caller()`, column-guard triggers preventing student privilege/status escalation, `security_invoker` views (`companies_public`, `drive_summary_stats`, `company_summary_stats`, `analytics_batch_metrics`), and private Storage bucket policies (`student-resumes`, `guideline-attachments`) enforcing PDF-only uploads.
