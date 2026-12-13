-- ============================================================================
-- ConnectX Placement Club Platform — Shared PostgreSQL / Supabase Core Schema
-- Unified database shared by BOTH Admin Portal and Student Portal.
-- Field names align 1-to-1 with frontend/src/types/entities.ts.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Unified User Profiles (linked to Supabase auth.users)
CREATE TYPE user_role AS ENUM (
  'super_admin',
  'placement_officer',
  'coordinator',
  'faculty_viewer',
  'student'
);

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'student',
  department TEXT,
  designation TEXT,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Student Records (shared by Student Profile & Admin Student Management)
CREATE TYPE verification_status AS ENUM ('verified', 'pending', 'flagged');
CREATE TYPE placement_status AS ENUM ('unplaced', 'placed_dream', 'placed_core', 'opted_out');

CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  roll_number TEXT UNIQUE NOT NULL,
  phone TEXT,
  batch TEXT NOT NULL CHECK (batch IN ('2023-2027', '2024-2028', '2025-2029')),
  cgpa NUMERIC(4, 2) NOT NULL DEFAULT 0.00,
  active_backlogs INT NOT NULL DEFAULT 0,
  tenth_percent NUMERIC(5, 2),
  twelfth_percent NUMERIC(5, 2),
  skills TEXT[] NOT NULL DEFAULT '{}',
  resume_storage_path TEXT,
  resume_updated_at TIMESTAMPTZ,
  verification_status verification_status NOT NULL DEFAULT 'pending',
  placement_status placement_status NOT NULL DEFAULT 'unplaced',
  placed_company_name TEXT,
  placed_package_lpa NUMERIC(6, 2),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Companies
CREATE TYPE company_tier AS ENUM ('dream', 'super_dream', 'core', 'startup');
CREATE TYPE company_status AS ENUM ('active', 'onboarding', 'archived');

CREATE TABLE IF NOT EXISTS public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  industry TEXT NOT NULL,
  tier company_tier NOT NULL,
  website TEXT,
  hq_location TEXT,
  hr_contact_name TEXT,
  hr_contact_email TEXT,
  hr_contact_phone TEXT,
  mou_signed BOOLEAN NOT NULL DEFAULT FALSE,
  status company_status NOT NULL DEFAULT 'onboarding',
  avg_ctc_lpa NUMERIC(6, 2) DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Placement Drives & Eligibility Engine Rules
CREATE TYPE drive_type AS ENUM ('full_time', 'internship', 'ppo_internship');
CREATE TYPE drive_status AS ENUM ('draft', 'open', 'ongoing', 'closed', 'cancelled');

CREATE TABLE IF NOT EXISTS public.placement_drives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  role_name TEXT NOT NULL,
  drive_type drive_type NOT NULL,
  ctc_display TEXT NOT NULL,
  ctc_numeric_lpa NUMERIC(6, 2) NOT NULL,
  stipend_display TEXT,
  location TEXT NOT NULL,
  work_mode TEXT NOT NULL CHECK (work_mode IN ('onsite', 'hybrid', 'remote')),
  status drive_status NOT NULL DEFAULT 'draft',
  application_deadline DATE NOT NULL,
  drive_date DATE NOT NULL,
  min_cgpa NUMERIC(4, 2) NOT NULL DEFAULT 0.00,
  max_backlogs INT NOT NULL DEFAULT 0,
  allowed_batches TEXT[] NOT NULL DEFAULT '{}',
  allow_already_placed BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4b. Dynamic Company-Specific Recruitment Stages
CREATE TABLE IF NOT EXISTS public.recruitment_stages (
  stage_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_id UUID NOT NULL REFERENCES public.placement_drives(id) ON DELETE CASCADE,
  stage_name TEXT NOT NULL,
  stage_order INT NOT NULL,
  stage_type TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (drive_id, stage_order)
);

-- 5. Applications
CREATE TYPE application_status AS ENUM (
  'applied', 'eligible', 'ineligible', 'shortlisted', 'in_process', 'offered', 'rejected', 'withdrawn'
);

CREATE TABLE IF NOT EXISTS public.applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_id UUID NOT NULL REFERENCES public.placement_drives(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status application_status NOT NULL DEFAULT 'applied',
  current_round TEXT NOT NULL DEFAULT 'Application Submitted',
  eligibility_passed BOOLEAN NOT NULL DEFAULT TRUE,
  eligibility_fail_reason TEXT,
  resume_version_url TEXT,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (drive_id, student_id)
);

-- 6. Dynamic Recruitment & Selection Pipeline + Stage History
CREATE TYPE candidate_stage_status AS ENUM (
  'pending',
  'scheduled',
  'in_progress',
  'passed',
  'failed',
  'on_hold',
  'selected',
  'rejected',
  'offer_released',
  'offer_accepted',
  'offer_declined'
);

CREATE TABLE IF NOT EXISTS public.recruitment_pipeline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID UNIQUE NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  current_stage_id UUID NOT NULL REFERENCES public.recruitment_stages(stage_id),
  stage_status candidate_stage_status NOT NULL DEFAULT 'pending',
  overall_status TEXT NOT NULL DEFAULT 'active',
  score INT CHECK (score >= 0 AND score <= 100),
  interviewer_notes TEXT,
  offer_ctc_lpa NUMERIC(6, 2),
  offer_released_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.candidate_stage_history (
  history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  stage_id UUID NOT NULL REFERENCES public.recruitment_stages(stage_id) ON DELETE CASCADE,
  stage_name TEXT NOT NULL,
  status candidate_stage_status NOT NULL,
  feedback TEXT,
  score INT CHECK (score >= 0 AND score <= 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Hackathons Hub
CREATE TABLE IF NOT EXISTS public.hackathons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  organizer TEXT NOT NULL,
  sponsor_company_name TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('online', 'offline', 'hybrid')),
  status TEXT NOT NULL CHECK (status IN ('upcoming', 'registration_open', 'live', 'judging', 'completed')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  registration_deadline DATE NOT NULL,
  max_team_size INT NOT NULL DEFAULT 4,
  prize_pool TEXT NOT NULL,
  ppo_opportunity BOOLEAN NOT NULL DEFAULT FALSE,
  tracks TEXT[] NOT NULL DEFAULT '{}',
  description TEXT NOT NULL DEFAULT ''
);

-- 8. Placement Guidelines & RAG Knowledge Corpus
CREATE TABLE IF NOT EXISTS public.placement_guidelines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT 'v1.0',
  summary TEXT NOT NULL,
  content TEXT NOT NULL,
  is_published_to_students BOOLEAN NOT NULL DEFAULT FALSE,
  indexed_in_rag BOOLEAN NOT NULL DEFAULT FALSE,
  attachment_file_name TEXT,
  updated_by UUID REFERENCES public.user_profiles(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rag_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('guideline', 'company_jd', 'placement_policy', 'faq')),
  storage_path TEXT NOT NULL,
  chunk_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('indexed', 'processing', 'failed')),
  last_indexed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  uploaded_by UUID REFERENCES public.user_profiles(id)
);

-- 9. Email Automation (Resend Integration)
CREATE TABLE IF NOT EXISTS public.email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  category TEXT NOT NULL,
  trigger_event TEXT,
  body_template TEXT NOT NULL,
  body_preview TEXT NOT NULL,
  variables TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.email_automation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_event TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  template_id UUID REFERENCES public.email_templates(id) ON DELETE SET NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  require_approval BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.email_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  template_id UUID REFERENCES public.email_templates(id),
  audience_label TEXT NOT NULL,
  recipient_count INT NOT NULL DEFAULT 0,
  delivered_count INT NOT NULL DEFAULT 0,
  open_rate_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('draft', 'scheduled', 'sending', 'sent', 'failed')),
  scheduled_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.user_profiles(id)
);

CREATE TABLE IF NOT EXISTS public.email_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_event TEXT NOT NULL,
  template_id UUID REFERENCES public.email_templates(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  drive_title TEXT NOT NULL,
  round_name TEXT,
  subject TEXT NOT NULL,
  body_rendered TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'failed', 'skipped_rule_disabled')),
  provider_message_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Calendar & Interview Scheduling
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  event_type TEXT NOT NULL,
  drive_id UUID REFERENCES public.placement_drives(id) ON DELETE SET NULL,
  event_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  location_or_link TEXT NOT NULL,
  panel_members TEXT[] NOT NULL DEFAULT '{}',
  assigned_students_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'scheduled'
);

-- 11. Platform Settings & Audit Logs
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  academic_cycle TEXT NOT NULL DEFAULT '2026-27',
  institution_name TEXT NOT NULL,
  placement_cell_email TEXT NOT NULL,
  max_offers_per_student INT NOT NULL DEFAULT 2,
  dream_tier_threshold_lpa NUMERIC(6, 2) NOT NULL DEFAULT 12.0,
  super_dream_threshold_lpa NUMERIC(6, 2) NOT NULL DEFAULT 18.0,
  auto_verify_cgpa_from_erp BOOLEAN NOT NULL DEFAULT TRUE,
  allow_student_self_withdraw BOOLEAN NOT NULL DEFAULT TRUE,
  resend_sender_domain TEXT NOT NULL,
  rag_model_name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.user_profiles(id),
  actor_role user_role NOT NULL,
  action TEXT NOT NULL,
  target_resource TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
