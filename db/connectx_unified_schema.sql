-- ============================================================================
-- ConnectX Placement Club Platform — Single Unified Supabase Schema & RLS
-- Shared PostgreSQL + Auth + Storage schema for BOTH Admin & Student Portals.
-- Idempotent & RLS-Enabled: Secures direct PostgREST access across all 22
-- tables with service-role-safe triggers/views. Zero fake sample data inserted.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Enums (idempotent creation)
-- ----------------------------------------------------------------------------
DO $$ BEGIN CREATE TYPE user_role AS ENUM ('super_admin', 'placement_officer', 'coordinator', 'faculty_viewer', 'student'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE verification_status AS ENUM ('verified', 'pending', 'flagged'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE placement_status AS ENUM ('unplaced', 'placed_dream', 'placed_core', 'opted_out'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE company_tier AS ENUM ('dream', 'super_dream', 'core', 'startup'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE company_status AS ENUM ('active', 'onboarding', 'archived'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE drive_type AS ENUM ('full_time', 'internship', 'ppo_internship'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE drive_status AS ENUM ('draft', 'open', 'ongoing', 'closed', 'cancelled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE application_status AS ENUM ('applied', 'eligible', 'ineligible', 'shortlisted', 'in_process', 'offered', 'rejected', 'withdrawn'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE candidate_stage_status AS ENUM ('pending', 'scheduled', 'in_progress', 'passed', 'failed', 'on_hold', 'selected', 'rejected', 'offer_released', 'offer_accepted', 'offer_declined'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ----------------------------------------------------------------------------
-- 2. Utility Trigger Function for updated_at
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Core Tables
-- ----------------------------------------------------------------------------

-- 3.1 Unified User Profiles (linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  prefix TEXT NOT NULL DEFAULT '',
  full_name TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'student',
  department TEXT,
  designation TEXT,
  avatar_initials TEXT NOT NULL DEFAULT 'CX',
  profile_pic_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  token_version INT NOT NULL DEFAULT 1,
  permission_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Upgrade idempotent columns on existing user_profiles table
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS prefix TEXT NOT NULL DEFAULT '';
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS profile_pic_url TEXT;
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 1;
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS permission_overrides JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- 3.2 Student Records (shared by Student Profile & Admin Student/Slot Management)
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  roll_number TEXT UNIQUE NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  batch TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'Computer Science & AI',
  branch TEXT NOT NULL DEFAULT 'Computer Science & AI',
  section TEXT NOT NULL DEFAULT '',
  degree TEXT NOT NULL DEFAULT 'B.Tech',
  university TEXT NOT NULL DEFAULT 'Universal AI University',
  cgpa NUMERIC(4, 2) NOT NULL DEFAULT 0.00,
  active_backlogs INT NOT NULL DEFAULT 0,
  tenth_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  twelfth_percent NUMERIC(5, 2) NOT NULL DEFAULT 0.00,
  skills TEXT[] NOT NULL DEFAULT '{}',
  projects_count INT NOT NULL DEFAULT 0,
  certifications_count INT NOT NULL DEFAULT 0,
  linkedin_url TEXT,
  github_url TEXT,
  custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  profile_pic_url TEXT,
  resume_storage_path TEXT,
  resume_updated_at TIMESTAMPTZ,
  verification_status verification_status NOT NULL DEFAULT 'pending',
  verified_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  placement_status placement_status NOT NULL DEFAULT 'unplaced',
  placed_company_name TEXT,
  placed_package_lpa NUMERIC(6, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Allow dynamic admin-configured batches/cohorts on existing databases & add new profile columns
ALTER TABLE public.students DROP CONSTRAINT IF EXISTS students_batch_check;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT 'Computer Science & AI';
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS section TEXT NOT NULL DEFAULT '';
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS profile_pic_url TEXT;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS resume_extracted_text TEXT;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS resume_ocr_updated_at TIMESTAMPTZ;

DO $$ BEGIN
  ALTER TABLE public.students ADD CONSTRAINT chk_students_cgpa CHECK (cgpa >= 0 AND cgpa <= 10);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.students ADD CONSTRAINT chk_students_backlogs CHECK (active_backlogs >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.students ADD CONSTRAINT chk_students_tenth CHECK (tenth_percent >= 0 AND tenth_percent <= 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.students ADD CONSTRAINT chk_students_twelfth CHECK (twelfth_percent >= 0 AND twelfth_percent <= 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.students ADD CONSTRAINT chk_students_package CHECK (placed_package_lpa IS NULL OR placed_package_lpa >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Keep students.department and students.branch cleanly synchronized
CREATE OR REPLACE FUNCTION public.sync_student_department_branch()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  resolved TEXT;
BEGIN
  resolved := COALESCE(
    NULLIF(BTRIM(NEW.department), ''),
    NULLIF(BTRIM(NEW.branch), ''),
    'Computer Science & AI'
  );
  NEW.department := resolved;
  NEW.branch := resolved;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_students_sync_dept_branch ON public.students;
CREATE TRIGGER trg_students_sync_dept_branch
  BEFORE INSERT OR UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.sync_student_department_branch();

-- 3.3 Companies
CREATE TABLE IF NOT EXISTS public.companies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  industry TEXT NOT NULL,
  tier company_tier NOT NULL,
  website TEXT NOT NULL DEFAULT '',
  hq_location TEXT NOT NULL DEFAULT '',
  hr_contact_name TEXT NOT NULL DEFAULT '',
  hr_contact_email TEXT NOT NULL DEFAULT '',
  hr_contact_phone TEXT NOT NULL DEFAULT '',
  mou_signed BOOLEAN NOT NULL DEFAULT FALSE,
  status company_status NOT NULL DEFAULT 'onboarding',
  avg_ctc_lpa NUMERIC(6, 2) NOT NULL DEFAULT 0,
  logo_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS logo_url TEXT;

-- 3.4 Placement Drives (Company Slots + Eligibility Criteria)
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
  min_tenth_percent NUMERIC(5, 2),
  min_twelfth_percent NUMERIC(5, 2),
  allowed_batches TEXT[] NOT NULL DEFAULT '{}',
  target_department TEXT NOT NULL DEFAULT 'ALL',
  auto_enroll_eligible BOOLEAN NOT NULL DEFAULT FALSE,
  allow_already_placed BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.placement_drives ADD COLUMN IF NOT EXISTS target_department TEXT NOT NULL DEFAULT 'ALL';
ALTER TABLE public.placement_drives ADD COLUMN IF NOT EXISTS auto_enroll_eligible BOOLEAN NOT NULL DEFAULT FALSE;

DO $$ BEGIN
  ALTER TABLE public.placement_drives ADD CONSTRAINT chk_drives_ctc CHECK (ctc_numeric_lpa >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.placement_drives ADD CONSTRAINT chk_drives_min_cgpa CHECK (min_cgpa >= 0 AND min_cgpa <= 10);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.placement_drives ADD CONSTRAINT chk_drives_max_backlogs CHECK (max_backlogs >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.placement_drives ADD CONSTRAINT chk_drives_tenth CHECK (min_tenth_percent IS NULL OR (min_tenth_percent >= 0 AND min_tenth_percent <= 100));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.placement_drives ADD CONSTRAINT chk_drives_twelfth CHECK (min_twelfth_percent IS NULL OR (min_twelfth_percent >= 0 AND min_twelfth_percent <= 100));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3.5 Dynamic Company-Specific Recruitment Stages (Ordered Rounds per Slot)
CREATE TABLE IF NOT EXISTS public.recruitment_stages (
  stage_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_id UUID NOT NULL REFERENCES public.placement_drives(id) ON DELETE CASCADE,
  stage_name TEXT NOT NULL,
  stage_order INT NOT NULL,
  stage_type TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (drive_id, stage_order)
);

-- 3.6 Applications (Student enrollment/application inside a Company Slot)
CREATE TABLE IF NOT EXISTS public.applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_id UUID NOT NULL REFERENCES public.placement_drives(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status application_status NOT NULL DEFAULT 'applied',
  current_round TEXT NOT NULL DEFAULT 'Application Submitted',
  eligibility_passed BOOLEAN NOT NULL DEFAULT TRUE,
  eligibility_fail_reason TEXT,
  resume_version_url TEXT,
  resume_source TEXT NOT NULL DEFAULT 'default_profile' CHECK (resume_source IN ('default_profile', 'slot_custom')),
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (drive_id, student_id)
);

-- 3.7 Dynamic Recruitment & Selection Pipeline + Full Stage History (Per Slot)
CREATE TABLE IF NOT EXISTS public.recruitment_pipeline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID UNIQUE NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  current_stage_id UUID NOT NULL REFERENCES public.recruitment_stages(stage_id) ON DELETE RESTRICT,
  stage_status candidate_stage_status NOT NULL DEFAULT 'pending',
  overall_status TEXT NOT NULL DEFAULT 'active'
    CHECK (overall_status IN ('active', 'on_hold', 'selected', 'rejected', 'offer_released', 'offer_accepted', 'offer_declined')),
  score INT CHECK (score >= 0 AND score <= 100),
  interviewer_notes TEXT,
  offer_ctc_lpa NUMERIC(6, 2),
  offer_released_at TIMESTAMPTZ,
  offer_responded_at TIMESTAMPTZ,
  offer_letter_url TEXT,
  updated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.candidate_stage_history (
  history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  stage_id UUID NOT NULL REFERENCES public.recruitment_stages(stage_id) ON DELETE RESTRICT,
  stage_name TEXT NOT NULL,
  status candidate_stage_status NOT NULL,
  feedback TEXT,
  score INT CHECK (score >= 0 AND score <= 100),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.8 Hackathons Hub & Student Team Registrations
CREATE TABLE IF NOT EXISTS public.hackathons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  organizer TEXT NOT NULL,
  sponsor_company_name TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('online', 'offline', 'hybrid')),
  status TEXT NOT NULL CHECK (status IN ('upcoming', 'registration_open', 'live', 'judging', 'completed')),
  start_date DATE NOT NULL,
  start_time TEXT NOT NULL DEFAULT '09:00',
  end_date DATE NOT NULL,
  end_time TEXT NOT NULL DEFAULT '23:59',
  registration_deadline DATE NOT NULL,
  max_team_size INT NOT NULL DEFAULT 4,
  prize_pool TEXT NOT NULL,
  ppo_opportunity BOOLEAN NOT NULL DEFAULT FALSE,
  auto_delete_on_close BOOLEAN NOT NULL DEFAULT TRUE,
  tracks TEXT[] NOT NULL DEFAULT '{}',
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  external_link TEXT,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.hackathons ADD COLUMN IF NOT EXISTS start_time TEXT NOT NULL DEFAULT '09:00';
ALTER TABLE public.hackathons ADD COLUMN IF NOT EXISTS end_time TEXT NOT NULL DEFAULT '23:59';
ALTER TABLE public.hackathons ADD COLUMN IF NOT EXISTS auto_delete_on_close BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.hackathons ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE public.hackathons ADD COLUMN IF NOT EXISTS external_link TEXT;

DO $$ BEGIN
  ALTER TABLE public.hackathons ADD CONSTRAINT chk_hackathons_team_size CHECK (max_team_size >= 1);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.hackathons ADD CONSTRAINT chk_hackathons_dates CHECK (end_date >= start_date);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.hackathons ADD CONSTRAINT chk_hackathons_start_time CHECK (start_time ~ '^\d{2}:\d{2}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE public.hackathons ADD CONSTRAINT chk_hackathons_end_time CHECK (end_time ~ '^\d{2}:\d{2}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 3.8B Achievements Showcase (permanent records — no auto-delete or deadline timer)
CREATE TABLE IF NOT EXISTS public.achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  student_name TEXT NOT NULL DEFAULT '',
  student_roll_number TEXT NOT NULL DEFAULT '',
  batch TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'placement',
  badge_label TEXT NOT NULL DEFAULT 'Achiever',
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  awarded_date DATE NOT NULL DEFAULT CURRENT_DATE,
  is_featured BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.achievements ADD COLUMN IF NOT EXISTS image_url TEXT;

CREATE TABLE IF NOT EXISTS public.hackathon_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hackathon_id UUID NOT NULL REFERENCES public.hackathons(id) ON DELETE CASCADE,
  leader_student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  team_name TEXT NOT NULL,
  track TEXT,
  member_emails TEXT[] NOT NULL DEFAULT '{}',
  submission_url TEXT,
  status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'submitted', 'shortlisted', 'winner', 'withdrawn')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hackathon_id, leader_student_id)
);

-- 3.9 Placement Guidelines & RAG Corpus Metadata (RAG chatbot reserved for future scope)
CREATE TABLE IF NOT EXISTS public.placement_guidelines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('eligibility_policy', 'offer_rules', 'code_of_conduct', 'internship_policy', 'interview_etiquette')),
  version TEXT NOT NULL DEFAULT 'v1.0',
  summary TEXT NOT NULL,
  content TEXT NOT NULL,
  is_published_to_students BOOLEAN NOT NULL DEFAULT FALSE,
  indexed_in_rag BOOLEAN NOT NULL DEFAULT FALSE,
  attachment_file_name TEXT,
  attachment_storage_path TEXT,
  attachment_updated_at TIMESTAMPTZ,
  updated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.placement_guidelines ADD COLUMN IF NOT EXISTS attachment_storage_path TEXT;
ALTER TABLE public.placement_guidelines ADD COLUMN IF NOT EXISTS attachment_updated_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.rag_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('guideline', 'company_jd', 'placement_policy', 'faq')),
  storage_path TEXT NOT NULL,
  chunk_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('indexed', 'processing', 'failed')),
  last_indexed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  uploaded_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.10 Email Automation (SMTP Microsoft 365 / Resend Interchangeable Service)
CREATE TABLE IF NOT EXISTS public.email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  subject TEXT NOT NULL,
  category TEXT NOT NULL,
  trigger_event TEXT UNIQUE,
  body_template TEXT NOT NULL,
  body_preview TEXT NOT NULL,
  variables TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.email_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  template_id UUID REFERENCES public.email_templates(id) ON DELETE SET NULL,
  template_name TEXT,
  audience_label TEXT NOT NULL,
  batch_filter TEXT,
  drive_id UUID REFERENCES public.placement_drives(id) ON DELETE SET NULL,
  custom_subject TEXT,
  custom_body TEXT,
  recipient_count INT NOT NULL DEFAULT 0,
  delivered_count INT NOT NULL DEFAULT 0,
  open_rate_percent NUMERIC(5, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('draft', 'scheduled', 'sending', 'sent', 'failed')),
  scheduled_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.email_campaigns ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.email_campaigns ADD COLUMN IF NOT EXISTS batch_filter TEXT;
ALTER TABLE public.email_campaigns ADD COLUMN IF NOT EXISTS drive_id UUID REFERENCES public.placement_drives(id) ON DELETE SET NULL;
ALTER TABLE public.email_campaigns ADD COLUMN IF NOT EXISTS custom_subject TEXT;
ALTER TABLE public.email_campaigns ADD COLUMN IF NOT EXISTS custom_body TEXT;

CREATE TABLE IF NOT EXISTS public.email_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_event TEXT NOT NULL,
  template_id UUID REFERENCES public.email_templates(id) ON DELETE SET NULL,
  drive_id UUID REFERENCES public.placement_drives(id) ON DELETE SET NULL,
  application_id UUID REFERENCES public.applications(id) ON DELETE SET NULL,
  student_id UUID REFERENCES public.students(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES public.email_campaigns(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  company_name TEXT NOT NULL,
  drive_title TEXT NOT NULL,
  round_name TEXT,
  subject TEXT NOT NULL,
  body_rendered TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'digest_pending', 'sent', 'failed', 'skipped_rule_disabled')),
  provider_message_id TEXT,
  error_message TEXT,
  approved_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.email_logs ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.email_logs DROP CONSTRAINT IF EXISTS email_logs_status_check;
ALTER TABLE public.email_logs ADD CONSTRAINT email_logs_status_check CHECK (status IN ('queued', 'digest_pending', 'sent', 'failed', 'skipped_rule_disabled'));

-- 3.11 Calendar & Interview Scheduling
CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('pre_placement_talk', 'online_test', 'technical_interview', 'hr_interview', 'hackathon', 'deadline')),
  drive_id UUID REFERENCES public.placement_drives(id) ON DELETE SET NULL,
  stage_id UUID REFERENCES public.recruitment_stages(stage_id) ON DELETE SET NULL,
  event_date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  location_or_link TEXT NOT NULL,
  panel_members TEXT[] NOT NULL DEFAULT '{}',
  assigned_students_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'rescheduled', 'cancelled')),
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.12 Student In-App Notifications
CREATE TABLE IF NOT EXISTS public.student_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Opportunity',
  drive_id UUID REFERENCES public.placement_drives(id) ON DELETE SET NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.13 Platform Settings & Audit Logs
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  academic_cycle TEXT NOT NULL DEFAULT '2026-27',
  institution_name TEXT NOT NULL DEFAULT 'Universal AI University',
  placement_cell_email TEXT NOT NULL DEFAULT 'AICONNECTX@universalai.in',
  max_offers_per_student INT NOT NULL DEFAULT 2,
  dream_tier_threshold_lpa NUMERIC(6, 2) NOT NULL DEFAULT 12.0,
  super_dream_threshold_lpa NUMERIC(6, 2) NOT NULL DEFAULT 18.0,
  auto_verify_cgpa_from_erp BOOLEAN NOT NULL DEFAULT TRUE,
  allow_student_self_withdraw BOOLEAN NOT NULL DEFAULT TRUE,
  resend_sender_domain TEXT NOT NULL DEFAULT 'universalai.in',
  rag_model_name TEXT NOT NULL DEFAULT 'future-scope',
  updated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.14 System Settings Key-Value Store (Single Source of Truth for Batches, Depts, Designations & Custom Profile Fields)
CREATE TABLE IF NOT EXISTS public.system_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL DEFAULT 'System',
  actor_role user_role NOT NULL,
  action TEXT NOT NULL,
  target_resource TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. Performance Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_user_profiles_role ON public.user_profiles(role);
CREATE INDEX IF NOT EXISTS idx_students_batch ON public.students(batch);
CREATE INDEX IF NOT EXISTS idx_students_batch_dept_sec ON public.students(batch, department, section);
CREATE INDEX IF NOT EXISTS idx_students_department ON public.students(department);
CREATE INDEX IF NOT EXISTS idx_students_verification ON public.students(verification_status);
CREATE INDEX IF NOT EXISTS idx_students_placement ON public.students(placement_status);
CREATE INDEX IF NOT EXISTS idx_companies_status_tier ON public.companies(status, tier);
CREATE INDEX IF NOT EXISTS idx_drives_company_status ON public.placement_drives(company_id, status);
CREATE INDEX IF NOT EXISTS idx_drives_status_deadline ON public.placement_drives(status, application_deadline);
CREATE INDEX IF NOT EXISTS idx_stages_drive_order ON public.recruitment_stages(drive_id, stage_order);
CREATE INDEX IF NOT EXISTS idx_applications_drive_status ON public.applications(drive_id, status);
CREATE INDEX IF NOT EXISTS idx_applications_student ON public.applications(student_id);
CREATE INDEX IF NOT EXISTS idx_applications_student_status ON public.applications(student_id, status);
CREATE INDEX IF NOT EXISTS idx_pipeline_stage_status ON public.recruitment_pipeline(current_stage_id, overall_status);
CREATE INDEX IF NOT EXISTS idx_pipeline_overall_status ON public.recruitment_pipeline(overall_status);
CREATE INDEX IF NOT EXISTS idx_stage_history_app ON public.candidate_stage_history(application_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_hackathon_regs_hack ON public.hackathon_registrations(hackathon_id);
CREATE INDEX IF NOT EXISTS idx_hackathon_regs_leader ON public.hackathon_registrations(leader_student_id);
CREATE INDEX IF NOT EXISTS idx_hackathons_end_auto ON public.hackathons(end_date, auto_delete_on_close);
CREATE INDEX IF NOT EXISTS idx_achievements_date ON public.achievements(awarded_date DESC);
CREATE INDEX IF NOT EXISTS idx_guidelines_published ON public.placement_guidelines(is_published_to_students);
CREATE INDEX IF NOT EXISTS idx_email_campaigns_status_scheduled ON public.email_campaigns(status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_email_logs_status_created ON public.email_logs(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_logs_digest_pending ON public.email_logs(recipient_email, created_at) WHERE status = 'digest_pending';
CREATE INDEX IF NOT EXISTS idx_email_logs_trigger ON public.email_logs(trigger_event);
CREATE INDEX IF NOT EXISTS idx_email_logs_drive_trigger ON public.email_logs(drive_id, trigger_event);
CREATE INDEX IF NOT EXISTS idx_email_logs_campaign ON public.email_logs(campaign_id);
CREATE INDEX IF NOT EXISTS idx_email_logs_student ON public.email_logs(student_id);
CREATE INDEX IF NOT EXISTS idx_calendar_events_date ON public.calendar_events(event_date);
CREATE INDEX IF NOT EXISTS idx_calendar_events_drive ON public.calendar_events(drive_id);
CREATE INDEX IF NOT EXISTS idx_student_notifications_student ON public.student_notifications(student_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created ON public.audit_logs(actor_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- 5. Updated-at Triggers
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'user_profiles',
    'students',
    'companies',
    'placement_drives',
    'applications',
    'recruitment_pipeline',
    'candidate_stage_history',
    'hackathons',
    'hackathon_registrations',
    'achievements',
    'placement_guidelines',
    'email_templates',
    'email_automation_rules',
    'email_campaigns',
    'email_logs',
    'calendar_events',
    'platform_settings',
    'system_settings'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- Delete drive applications (and cascading pipeline/history) before stage cascade so ON DELETE RESTRICT stays safe
CREATE OR REPLACE FUNCTION public.cleanup_drive_applications_before_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.applications WHERE drive_id = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_drive_applications_before_delete ON public.placement_drives;
CREATE TRIGGER trg_cleanup_drive_applications_before_delete
  BEFORE DELETE ON public.placement_drives
  FOR EACH ROW EXECUTE FUNCTION public.cleanup_drive_applications_before_delete();

-- Atomic DB-level enforcement of max_offers_per_student under concurrent accept/select races
CREATE OR REPLACE FUNCTION public.enforce_max_offers_per_student()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_id UUID;
  v_max_offers INT;
  v_existing_offers INT;
BEGIN
  IF NEW.overall_status NOT IN ('selected', 'offer_accepted') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.overall_status IN ('selected', 'offer_accepted') THEN
    RETURN NEW;
  END IF;

  SELECT a.student_id INTO v_student_id
  FROM public.applications a
  WHERE a.id = NEW.application_id;

  IF v_student_id IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_student_id::TEXT));

  SELECT COALESCE(ps.max_offers_per_student, 2) INTO v_max_offers
  FROM public.platform_settings ps
  WHERE ps.id = 1;

  IF COALESCE(v_max_offers, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*)::INT INTO v_existing_offers
  FROM public.recruitment_pipeline rp
  JOIN public.applications a ON a.id = rp.application_id
  WHERE a.student_id = v_student_id
    AND rp.id IS DISTINCT FROM NEW.id
    AND rp.overall_status IN ('selected', 'offer_accepted');

  IF v_existing_offers >= v_max_offers THEN
    RAISE EXCEPTION 'Maximum allowed accepted offers (%) reached for student', v_max_offers;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_max_offers_per_student ON public.recruitment_pipeline;
CREATE TRIGGER trg_enforce_max_offers_per_student
  BEFORE INSERT OR UPDATE OF overall_status ON public.recruitment_pipeline
  FOR EACH ROW EXECUTE FUNCTION public.enforce_max_offers_per_student();

-- Transactional RPC for atomic stage reordering & pruning per drive slot
CREATE OR REPLACE FUNCTION public.sync_drive_stages(
  p_drive_id UUID,
  p_stages JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item JSONB;
  v_idx INT := 0;
  v_stage_id UUID;
  v_incoming_ids UUID[] := ARRAY[]::UUID[];
  v_old RECORD;
  v_ref_count INT;
  v_deact_idx INT := 0;
BEGIN
  UPDATE public.recruitment_stages
  SET stage_order = stage_order + 1000
  WHERE drive_id = p_drive_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_stages, '[]'::jsonb))
  LOOP
    v_idx := v_idx + 1;
    v_stage_id := NULL;
    IF COALESCE(v_item->>'stageId', '') ~ '^[0-9a-fA-F-]{36}$' THEN
      SELECT rs.stage_id INTO v_stage_id
      FROM public.recruitment_stages rs
      WHERE rs.stage_id = (v_item->>'stageId')::UUID AND rs.drive_id = p_drive_id;
    END IF;

    IF v_stage_id IS NOT NULL THEN
      UPDATE public.recruitment_stages
      SET
        stage_name = btrim(COALESCE(v_item->>'stageName', 'Round ' || v_idx::TEXT)),
        stage_order = v_idx,
        stage_type = COALESCE(v_item->>'stageType', 'custom'),
        is_active = COALESCE((v_item->>'isActive')::BOOLEAN, TRUE)
      WHERE stage_id = v_stage_id;
      v_incoming_ids := array_append(v_incoming_ids, v_stage_id);
    ELSE
      INSERT INTO public.recruitment_stages (drive_id, stage_name, stage_order, stage_type, is_active)
      VALUES (
        p_drive_id,
        btrim(COALESCE(v_item->>'stageName', 'Round ' || v_idx::TEXT)),
        v_idx,
        COALESCE(v_item->>'stageType', 'custom'),
        COALESCE((v_item->>'isActive')::BOOLEAN, TRUE)
      )
      RETURNING stage_id INTO v_stage_id;
      v_incoming_ids := array_append(v_incoming_ids, v_stage_id);
    END IF;
  END LOOP;

  FOR v_old IN
    SELECT stage_id
    FROM public.recruitment_stages
    WHERE drive_id = p_drive_id
      AND NOT (stage_id = ANY(v_incoming_ids))
  LOOP
    SELECT
      (SELECT COUNT(*) FROM public.recruitment_pipeline WHERE current_stage_id = v_old.stage_id) +
      (SELECT COUNT(*) FROM public.candidate_stage_history WHERE stage_id = v_old.stage_id)
    INTO v_ref_count;

    IF COALESCE(v_ref_count, 0) = 0 THEN
      DELETE FROM public.recruitment_stages WHERE stage_id = v_old.stage_id;
    ELSE
      v_deact_idx := v_deact_idx + 1;
      UPDATE public.recruitment_stages
      SET is_active = FALSE, stage_order = 900 + v_deact_idx
      WHERE stage_id = v_old.stage_id;
    END IF;
  END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Aggregated Views for Slots, Companies & Analytics (RLS-aware via security_invoker)
-- ----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.companies_public;
CREATE VIEW public.companies_public
WITH (security_invoker = true) AS
SELECT
  id,
  name,
  industry,
  tier,
  website,
  hq_location,
  logo_url,
  status
FROM public.companies
WHERE status = 'active';

DROP VIEW IF EXISTS public.drive_summary_stats;
CREATE VIEW public.drive_summary_stats
WITH (security_invoker = true) AS
SELECT
  d.id AS drive_id,
  COUNT(DISTINCT a.id)::INT AS applicants_count,
  COUNT(DISTINCT a.id) FILTER (
    WHERE a.status IN ('shortlisted', 'in_process', 'offered')
  )::INT AS shortlisted_count,
  COUNT(DISTINCT rp.id) FILTER (
    WHERE rp.overall_status IN ('selected', 'offer_released', 'offer_accepted')
  )::INT AS selected_count
FROM public.placement_drives d
LEFT JOIN public.applications a ON a.drive_id = d.id
LEFT JOIN public.recruitment_pipeline rp ON rp.application_id = a.id
GROUP BY d.id;

DROP VIEW IF EXISTS public.company_summary_stats;
CREATE VIEW public.company_summary_stats
WITH (security_invoker = true) AS
SELECT
  c.id AS company_id,
  COUNT(DISTINCT d.id)::INT AS total_drives_count,
  COUNT(DISTINCT rp.id) FILTER (
    WHERE rp.overall_status IN ('selected', 'offer_released', 'offer_accepted')
  )::INT AS total_hires_count
FROM public.companies c
LEFT JOIN public.placement_drives d ON d.company_id = c.id
LEFT JOIN public.applications a ON a.drive_id = d.id
LEFT JOIN public.recruitment_pipeline rp ON rp.application_id = a.id
GROUP BY c.id;

DROP VIEW IF EXISTS public.analytics_batch_metrics;
CREATE VIEW public.analytics_batch_metrics
WITH (security_invoker = true) AS
SELECT
  s.batch,
  COUNT(*) FILTER (WHERE s.verification_status = 'verified')::INT AS eligible_students,
  COUNT(*) FILTER (WHERE s.verification_status = 'verified' AND s.placement_status IN ('placed_dream', 'placed_core'))::INT AS placed_students,
  ROUND(
    CASE
      WHEN COUNT(*) FILTER (WHERE s.verification_status = 'verified') = 0 THEN 0
      ELSE (COUNT(*) FILTER (WHERE s.verification_status = 'verified' AND s.placement_status IN ('placed_dream', 'placed_core'))::NUMERIC * 100.0)
           / COUNT(*) FILTER (WHERE s.verification_status = 'verified')::NUMERIC
    END,
    1
  ) AS placement_rate_percent,
  COALESCE(ROUND(AVG(s.placed_package_lpa) FILTER (WHERE s.placed_package_lpa IS NOT NULL), 2), 0) AS avg_ctc_lpa,
  COALESCE(MAX(s.placed_package_lpa), 0) AS highest_ctc_lpa
FROM public.students s
GROUP BY s.batch
ORDER BY s.batch;

GRANT SELECT ON public.companies_public TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. Role-Aware Row-Level Security (RLS) Across All 22 Tables
--    Express backend uses service_role (BYPASSRLS); browser anon access blocked.
-- ----------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_drives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_pipeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidate_stage_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hackathons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hackathon_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_guidelines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rag_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Non-recursive SECURITY DEFINER role helpers (safe with RLS active)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS user_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_profiles WHERE id = auth.uid() AND is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.is_admin_staff()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('super_admin', 'placement_officer', 'coordinator', 'faculty_viewer'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.can_write_placements()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('super_admin', 'placement_officer', 'coordinator'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_officer_or_super_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('super_admin', 'placement_officer'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() = 'super_admin', FALSE);
$$;

-- SECURITY INVOKER helper preserving true caller ('service_role'/'postgres' vs 'authenticated'/'anon')
CREATE OR REPLACE FUNCTION public.is_trusted_service_caller()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
AS $$
  SELECT current_user IN ('postgres', 'service_role', 'supabase_admin')
     OR COALESCE(current_setting('request.jwt.claim.role', true), '') IN ('service_role', 'supabase_admin')
     OR COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') IN ('service_role', 'supabase_admin');
$$;

-- Column-Level Security Guard Triggers (service-role & admin-safe)
CREATE OR REPLACE FUNCTION public.guard_user_profile_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_service_caller() OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;
  NEW.role := OLD.role;
  NEW.is_active := OLD.is_active;
  NEW.permission_overrides := OLD.permission_overrides;
  NEW.token_version := OLD.token_version;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_user_profile_update ON public.user_profiles;
CREATE TRIGGER trg_guard_user_profile_update
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_profile_update();

CREATE OR REPLACE FUNCTION public.guard_student_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_service_caller() OR public.can_write_placements() THEN
    RETURN NEW;
  END IF;
  NEW.user_id := OLD.user_id;
  NEW.roll_number := OLD.roll_number;
  NEW.batch := OLD.batch;
  NEW.department := OLD.department;
  NEW.branch := OLD.branch;
  NEW.verification_status := OLD.verification_status;
  NEW.verified_by := OLD.verified_by;
  NEW.verified_at := OLD.verified_at;
  NEW.placement_status := OLD.placement_status;
  NEW.placed_company_name := OLD.placed_company_name;
  NEW.placed_package_lpa := OLD.placed_package_lpa;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_student_update ON public.students;
CREATE TRIGGER trg_guard_student_update
  BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.guard_student_update();

CREATE OR REPLACE FUNCTION public.guard_application_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_service_caller() OR public.can_write_placements() THEN
    RETURN NEW;
  END IF;
  IF NEW.status <> OLD.status AND NEW.status <> 'withdrawn' THEN
    RAISE EXCEPTION 'Students can only withdraw their application.';
  END IF;
  NEW.current_round := OLD.current_round;
  NEW.eligibility_passed := OLD.eligibility_passed;
  NEW.eligibility_fail_reason := OLD.eligibility_fail_reason;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_application_update ON public.applications;
CREATE TRIGGER trg_guard_application_update
  BEFORE UPDATE ON public.applications
  FOR EACH ROW EXECUTE FUNCTION public.guard_application_update();

CREATE OR REPLACE FUNCTION public.guard_notification_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_service_caller() OR public.can_write_placements() THEN
    RETURN NEW;
  END IF;
  NEW.student_id := OLD.student_id;
  NEW.title := OLD.title;
  NEW.message := OLD.message;
  NEW.category := OLD.category;
  NEW.drive_id := OLD.drive_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_notification_update ON public.student_notifications;
CREATE TRIGGER trg_guard_notification_update
  BEFORE UPDATE ON public.student_notifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_notification_update();

CREATE OR REPLACE FUNCTION public.guard_hackathon_reg_write()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_trusted_service_caller() OR public.can_write_placements() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'registered';
  ELSE
    IF NEW.status <> OLD.status AND NEW.status NOT IN ('submitted', 'withdrawn') THEN
      RAISE EXCEPTION 'Students can only submit or withdraw hackathon registrations.';
    END IF;
    NEW.hackathon_id := OLD.hackathon_id;
    NEW.leader_student_id := OLD.leader_student_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_hackathon_reg_write ON public.hackathon_registrations;
CREATE TRIGGER trg_guard_hackathon_reg_write
  BEFORE INSERT OR UPDATE ON public.hackathon_registrations
  FOR EACH ROW EXECUTE FUNCTION public.guard_hackathon_reg_write();

-- Idempotent Policy Rebuild
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I;', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $$;

CREATE POLICY "profiles_self_or_admin_read" ON public.user_profiles
  FOR SELECT USING (id = auth.uid() OR public.is_admin_staff());
CREATE POLICY "profiles_self_update" ON public.user_profiles
  FOR UPDATE USING (id = auth.uid() OR public.is_super_admin());
CREATE POLICY "profiles_super_admin_insert" ON public.user_profiles
  FOR INSERT WITH CHECK (
    public.is_super_admin()
    OR (id = auth.uid() AND role = 'student' AND is_active = TRUE AND permission_overrides = '{}'::jsonb)
  );

CREATE POLICY "students_self_or_admin_read" ON public.students
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin_staff());
CREATE POLICY "students_self_insert" ON public.students
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_officer_or_super_admin());
CREATE POLICY "students_self_or_staff_update" ON public.students
  FOR UPDATE USING (user_id = auth.uid() OR public.can_write_placements());

CREATE POLICY "companies_admin_read" ON public.companies
  FOR SELECT USING (public.is_admin_staff());
CREATE POLICY "companies_officer_write" ON public.companies
  FOR ALL USING (public.is_officer_or_super_admin());

CREATE POLICY "drives_student_published_or_admin_read" ON public.placement_drives
  FOR SELECT USING (status IN ('open', 'ongoing', 'closed') OR public.is_admin_staff());
CREATE POLICY "drives_staff_write" ON public.placement_drives
  FOR ALL USING (public.can_write_placements());

CREATE POLICY "stages_student_or_admin_read" ON public.recruitment_stages
  FOR SELECT USING (
    public.is_admin_staff()
    OR EXISTS (
      SELECT 1 FROM public.placement_drives d
      WHERE d.id = recruitment_stages.drive_id AND d.status IN ('open', 'ongoing', 'closed')
    )
  );
CREATE POLICY "stages_staff_write" ON public.recruitment_stages
  FOR ALL USING (public.can_write_placements());

CREATE POLICY "applications_own_or_admin_read" ON public.applications
  FOR SELECT USING (
    public.is_admin_staff()
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = applications.student_id AND s.user_id = auth.uid())
  );
CREATE POLICY "applications_student_insert" ON public.applications
  FOR INSERT WITH CHECK (
    public.can_write_placements()
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = applications.student_id AND s.user_id = auth.uid())
  );
CREATE POLICY "applications_own_or_staff_update" ON public.applications
  FOR UPDATE USING (
    public.can_write_placements()
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = applications.student_id AND s.user_id = auth.uid())
  );

CREATE POLICY "pipeline_own_or_admin_read" ON public.recruitment_pipeline
  FOR SELECT USING (
    public.is_admin_staff()
    OR EXISTS (
      SELECT 1 FROM public.applications a
      JOIN public.students s ON s.id = a.student_id
      WHERE a.id = recruitment_pipeline.application_id AND s.user_id = auth.uid()
    )
  );
CREATE POLICY "pipeline_staff_write" ON public.recruitment_pipeline
  FOR ALL USING (public.can_write_placements());

CREATE POLICY "stage_history_own_or_admin_read" ON public.candidate_stage_history
  FOR SELECT USING (
    public.is_admin_staff()
    OR EXISTS (
      SELECT 1 FROM public.applications a
      JOIN public.students s ON s.id = a.student_id
      WHERE a.id = candidate_stage_history.application_id AND s.user_id = auth.uid()
    )
  );
CREATE POLICY "stage_history_staff_write" ON public.candidate_stage_history
  FOR ALL USING (public.can_write_placements());

CREATE POLICY "hackathons_public_authenticated_read" ON public.hackathons
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "hackathons_staff_write" ON public.hackathons
  FOR ALL USING (public.can_write_placements());

CREATE POLICY "hack_reg_own_or_admin_read" ON public.hackathon_registrations
  FOR SELECT USING (
    public.is_admin_staff()
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = hackathon_registrations.leader_student_id AND s.user_id = auth.uid())
  );
CREATE POLICY "hack_reg_student_write" ON public.hackathon_registrations
  FOR ALL USING (
    public.can_write_placements()
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = hackathon_registrations.leader_student_id AND s.user_id = auth.uid())
  );

CREATE POLICY "achievements_authenticated_read" ON public.achievements
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "achievements_staff_write" ON public.achievements
  FOR ALL USING (public.can_write_placements());

CREATE POLICY "guidelines_published_or_admin_read" ON public.placement_guidelines
  FOR SELECT USING (is_published_to_students = TRUE OR public.is_admin_staff());
CREATE POLICY "guidelines_officer_write" ON public.placement_guidelines
  FOR ALL USING (public.is_officer_or_super_admin());

CREATE POLICY "rag_docs_admin_read" ON public.rag_documents
  FOR SELECT USING (public.is_admin_staff());
CREATE POLICY "rag_docs_officer_write" ON public.rag_documents
  FOR ALL USING (public.is_officer_or_super_admin());

CREATE POLICY "email_templates_admin_read" ON public.email_templates FOR SELECT USING (public.is_admin_staff());
CREATE POLICY "email_templates_officer_write" ON public.email_templates FOR ALL USING (public.is_officer_or_super_admin());

CREATE POLICY "email_rules_admin_read" ON public.email_automation_rules FOR SELECT USING (public.is_admin_staff());
CREATE POLICY "email_rules_officer_write" ON public.email_automation_rules FOR ALL USING (public.is_officer_or_super_admin());

CREATE POLICY "email_campaigns_admin_read" ON public.email_campaigns FOR SELECT USING (public.is_admin_staff());
CREATE POLICY "email_campaigns_officer_write" ON public.email_campaigns FOR ALL USING (public.is_officer_or_super_admin());

CREATE POLICY "email_logs_admin_read" ON public.email_logs FOR SELECT USING (public.is_admin_staff());
CREATE POLICY "email_logs_officer_write" ON public.email_logs FOR ALL USING (public.is_officer_or_super_admin());

CREATE POLICY "calendar_authenticated_read" ON public.calendar_events
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "calendar_staff_write" ON public.calendar_events
  FOR ALL USING (public.can_write_placements());

CREATE POLICY "notifications_own_or_admin_read" ON public.student_notifications
  FOR SELECT USING (
    public.is_admin_staff()
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_notifications.student_id AND s.user_id = auth.uid())
  );
CREATE POLICY "notifications_own_update" ON public.student_notifications
  FOR UPDATE USING (
    public.can_write_placements()
    OR EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_notifications.student_id AND s.user_id = auth.uid())
  );
CREATE POLICY "notifications_staff_insert" ON public.student_notifications
  FOR INSERT WITH CHECK (public.can_write_placements());

CREATE POLICY "settings_admin_read" ON public.platform_settings FOR SELECT USING (public.is_admin_staff());
CREATE POLICY "settings_super_admin_write" ON public.platform_settings FOR ALL USING (public.is_super_admin());

CREATE POLICY "system_settings_authenticated_read" ON public.system_settings FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "system_settings_super_admin_write" ON public.system_settings FOR ALL USING (public.is_super_admin());

CREATE POLICY "audit_logs_admin_read" ON public.audit_logs FOR SELECT USING (public.is_admin_staff());
CREATE POLICY "audit_logs_staff_insert" ON public.audit_logs FOR INSERT WITH CHECK (public.is_admin_staff());

-- ----------------------------------------------------------------------------
-- 8. Supabase Storage Buckets & Storage RLS Policies (Student Resumes & Guidelines)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  VALUES
    ('student-resumes', 'student-resumes', FALSE, 10485760, ARRAY['application/pdf']),
    ('guideline-attachments', 'guideline-attachments', FALSE, 10485760, ARRAY['application/pdf']),
    ('portal-media', 'portal-media', TRUE, 5242880, ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
  ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

  DROP POLICY IF EXISTS "resumes_student_own_all" ON storage.objects;
  CREATE POLICY "resumes_student_own_all" ON storage.objects
    FOR ALL USING (
      bucket_id = 'student-resumes'
      AND (storage.foldername(name))[1] = auth.uid()::TEXT
    )
    WITH CHECK (
      bucket_id = 'student-resumes'
      AND (storage.foldername(name))[1] = auth.uid()::TEXT
    );

  DROP POLICY IF EXISTS "resumes_admin_read" ON storage.objects;
  CREATE POLICY "resumes_admin_read" ON storage.objects
    FOR SELECT USING (
      bucket_id = 'student-resumes'
      AND public.is_admin_staff()
    );

  DROP POLICY IF EXISTS "guidelines_authenticated_read" ON storage.objects;
  CREATE POLICY "guidelines_authenticated_read" ON storage.objects
    FOR SELECT USING (
      bucket_id = 'guideline-attachments'
      AND (
        public.is_admin_staff()
        OR EXISTS (
          SELECT 1 FROM public.placement_guidelines pg
          WHERE pg.attachment_storage_path = name AND pg.is_published_to_students = TRUE
        )
      )
    );

  DROP POLICY IF EXISTS "guidelines_officer_write" ON storage.objects;
  CREATE POLICY "guidelines_officer_write" ON storage.objects
    FOR ALL USING (
      bucket_id = 'guideline-attachments'
      AND public.is_officer_or_super_admin()
    );

  DROP POLICY IF EXISTS "portal_media_public_read" ON storage.objects;
  CREATE POLICY "portal_media_public_read" ON storage.objects
    FOR SELECT USING (bucket_id = 'portal-media');

  DROP POLICY IF EXISTS "portal_media_staff_write" ON storage.objects;
  CREATE POLICY "portal_media_staff_write" ON storage.objects
    FOR ALL USING (
      bucket_id = 'portal-media'
      AND public.is_admin_staff()
    );
EXCEPTION WHEN undefined_table OR insufficient_privilege THEN NULL;
END $$;

-- ----------------------------------------------------------------------------
-- 9. Baseline Configuration & Email Automation Seed Data (Zero Fake Sample Data)
--    Accounts are provisioned via `npm run seed:admin` from .env variables.
-- ----------------------------------------------------------------------------
INSERT INTO public.platform_settings (
  id, academic_cycle, institution_name, placement_cell_email,
  max_offers_per_student, dream_tier_threshold_lpa, super_dream_threshold_lpa,
  auto_verify_cgpa_from_erp, allow_student_self_withdraw, resend_sender_domain, rag_model_name
) VALUES (
  1, '2026-27', 'Universal AI University', 'AICONNECTX@universalai.in',
  2, 12.0, 18.0, TRUE, TRUE, 'universalai.in', 'future-scope'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.system_settings (key, value)
VALUES
  (
    'batches',
    '["1st Year", "2nd Year", "3rd Year", "4th Year", "2023-2027", "2024-2028", "2025-2029"]'::jsonb
  ),
  (
    'departments',
    '["Computer Science & AI", "Data Science & Analytics", "Business & FinTech", "Electronics & IoT", "Training & Placement Cell"]'::jsonb
  ),
  (
    'designations',
    '["TPO Head", "Placement Officer", "Placement Coordinator", "Faculty Coordinator", "Dean", "Professor", "Lab Instructor"]'::jsonb
  ),
  (
    'student_profile_fields',
    '[
      {
        "key": "githubUrl",
        "label": "GitHub Repository / Profile URL",
        "section": "Coding & Developer Profiles",
        "fieldType": "url",
        "placeholder": "https://github.com/username",
        "required": false,
        "enabled": true,
        "isCore": true
      },
      {
        "key": "linkedinUrl",
        "label": "LinkedIn Profile URL",
        "section": "Coding & Developer Profiles",
        "fieldType": "url",
        "placeholder": "https://linkedin.com/in/username",
        "required": false,
        "enabled": true,
        "isCore": true
      }
    ]'::jsonb
  ),
  (
    'branding',
    '{
      "shortName": "ConnectX",
      "fullName": "Universal AI University",
      "subtitle": "ConnectX Placement Portal",
      "logoUrl": "/connectx-logo.jpeg"
    }'::jsonb
  ),
  (
    'email_preferences',
    '{
      "deliveryMode": "hybrid",
      "digestHour": 18,
      "digestEnabled": true
    }'::jsonb
  ),
  (
    'registration_config',
    '{
      "enabled": true,
      "secretCode": "CONNECTX-2026",
      "keys": [
        {
          "id": "default-key",
          "code": "CONNECTX-2026",
          "label": "Default Student Enrollment Key",
          "batch": "1st Year",
          "department": "Computer Science & AI",
          "degree": "B.Tech",
          "university": "Universal AI University",
          "section": "",
          "active": true
        }
      ]
    }'::jsonb
  )
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.email_templates (name, subject, category, trigger_event, body_template, body_preview, variables)
VALUES
  (
    'New Opportunity Alert',
    '[ConnectX Placements] New {{drive_type}} Opening: {{company_name}} — {{role_name}} ({{ctc_display}})',
    'opportunity_alert',
    'new_opportunity',
    'Dear {{student_name}},\n\nYou have been identified as eligible for a new {{drive_type}} recruitment slot now open on the ConnectX Placement Portal.\n\nCompany: {{company_name}}\nDrive / Slot: {{drive_title}}\nRole: {{role_name}}\nCompensation: {{ctc_display}}\nApplication Deadline: {{deadline}}\n\nEnroll / Opt-In: If you would like to participate in this drive, please sign in to the ConnectX Student Portal before the deadline to review the job description and confirm your enrollment with your profile PDF or a tailored resume.\n\nWarm regards,\nTraining & Placement Cell\nUniversal AI University',
    'Executive notification inviting eligible students to enroll when a new placement or internship slot opens.',
    ARRAY['student_name', 'company_name', 'drive_title', 'role_name', 'drive_type', 'ctc_display', 'deadline']
  ),
  (
    'Application Receipt Confirmation',
    '[ConnectX Placements] Application Confirmed: {{company_name}} — {{drive_title}}',
    'application_receipt',
    'application_submitted',
    'Dear {{student_name}},\n\nThank you for applying through the ConnectX Placement Portal. Your application has been formally recorded and queued for recruitment screening.\n\nCandidate ID / Roll No: {{roll_number}}\nOrganization: {{company_name}}\nDrive: {{drive_title}}\nPosition Applied: {{role_name}} ({{drive_type}})\nCurrent Stage: {{round_name}}\n\nYou will receive automated notifications as your application progresses through eligibility verification and subsequent selection rounds.\n\nWarm regards,\nTraining & Placement Cell\nUniversal AI University',
    'Formal acknowledgement confirming receipt of a student application for a placement drive.',
    ARRAY['student_name', 'roll_number', 'company_name', 'drive_title', 'role_name', 'drive_type', 'round_name']
  ),
  (
    'Eligibility Evaluation Result',
    '[ConnectX Placements] Eligibility Screening Update: {{company_name}} — {{drive_title}}',
    'application_receipt',
    'eligibility_evaluated',
    'Dear {{student_name}},\n\nThe automated eligibility screening for your application with {{company_name}} has been completed.\n\nCompany: {{company_name}}\nDrive: {{drive_title}}\nEligibility Status: {{eligibility_status}}\nEvaluation Remarks: {{remarks}}\n\nPlease visit the ConnectX Student Portal to review your application status and upcoming schedule.\n\nWarm regards,\nTraining & Placement Cell\nUniversal AI University',
    'Clear eligibility screening outcome report sent after slot criteria evaluation.',
    ARRAY['student_name', 'company_name', 'drive_title', 'eligibility_status', 'remarks']
  ),
  (
    'Shortlist Confirmation',
    '[ConnectX Placements] Congratulations — Shortlisted by {{company_name}} ({{round_name}})',
    'shortlist_alert',
    'shortlisted',
    'Dear {{student_name}},\n\nCongratulations! Following initial screening, you have been shortlisted for the {{company_name}} recruitment process.\n\nOrganization: {{company_name}}\nDrive: {{drive_title}}\nInitial Round Assigned: {{round_name}}\n\nNext Steps: Please ensure your schedule availability, review company fundamentals, and monitor the Student Portal Calendar for panel timings and venue/link details.\n\nBest wishes,\nTraining & Placement Cell\nUniversal AI University',
    'Notifies candidates shortlisted into a company recruitment slot.',
    ARRAY['student_name', 'company_name', 'drive_title', 'round_name']
  ),
  (
    'Recruitment Round Scheduled',
    '[ConnectX Placements] Action Required: {{round_name}} Scheduled — {{company_name}}',
    'interview_invite',
    'round_scheduled',
    'Dear {{student_name}},\n\nYour participation has been scheduled for the next stage of the {{company_name}} recruitment process.\n\nOrganization: {{company_name}}\nDrive: {{drive_title}}\nAssessment / Round: {{round_name}}\nScheduled Date & Time: {{schedule_time}}\nVenue / Meeting Link: {{venue_or_link}}\nAdditional Notes: {{remarks}}\n\nGuidelines: Please join or report at least 15 minutes prior to your scheduled slot with your University ID card and an updated copy of your resume.\n\nBest wishes,\nTraining & Placement Cell\nUniversal AI University',
    'Shares official round schedule, timing, venue/meeting link, and candidate reporting instructions.',
    ARRAY['student_name', 'company_name', 'drive_title', 'round_name', 'schedule_time', 'venue_or_link', 'remarks']
  ),
  (
    'Round Cleared & Progression',
    '[ConnectX Placements] Congratulations! Cleared {{round_name}} — {{company_name}}',
    'round_update',
    'round_passed',
    'Dear {{student_name}},\n\nCongratulations on your performance! We are delighted to share that you have successfully cleared the {{round_name}} stage for {{company_name}}.\n\nOrganization: {{company_name}}\nDrive: {{drive_title}}\nCompleted Stage: {{round_name}}\nAdvanced To: {{next_round_name}}\nPanel Remarks: {{remarks}}\n\nFurther scheduling details for {{next_round_name}} will be published on the ConnectX Portal shortly.\n\nBest regards,\nTraining & Placement Cell\nUniversal AI University',
    'Congratulates candidates who clear a round and outlines progression to the next stage.',
    ARRAY['student_name', 'company_name', 'drive_title', 'round_name', 'next_round_name', 'remarks']
  ),
  (
    'Round On Hold Notice',
    '[ConnectX Placements] Application Status Under Review: {{company_name}} — {{round_name}}',
    'round_update',
    'round_on_hold',
    'Dear {{student_name}},\n\nThis is an update regarding your recent evaluation for {{company_name}}. Your candidature is currently placed on hold while the recruiting panel finalizes consolidated cohort shortlists.\n\nOrganization: {{company_name}}\nDrive: {{drive_title}}\nEvaluated Stage: {{round_name}}\nReviewer Notes: {{remarks}}\n\nNo further action is required from your side at this moment. We will notify you promptly once a final decision is issued.\n\nWarm regards,\nTraining & Placement Cell\nUniversal AI University',
    'Professional status update when a candidate evaluation is pending final panel review.',
    ARRAY['student_name', 'company_name', 'drive_title', 'round_name', 'remarks']
  ),
  (
    'Round Outcome Notice',
    '[ConnectX Placements] Recruitment Status Update: {{company_name}} — {{drive_title}}',
    'rejection_notice',
    'round_failed',
    'Dear {{student_name}},\n\nThank you for your time, effort, and participation in the {{company_name}} campus recruitment drive. After careful evaluation following {{round_name}}, the recruiting panel has decided not to advance your candidature further in this drive.\n\nOrganization: {{company_name}}\nDrive: {{drive_title}}\nEvaluated Stage: {{round_name}}\nPanel Feedback: {{remarks}}\n\nWe encourage you to reflect on the feedback and continue preparing for upcoming drives — several high-impact opportunities remain open on the ConnectX Portal.\n\nWith best wishes,\nTraining & Placement Cell\nUniversal AI University',
    'Respectful, constructive outcome communication when a candidate does not advance.',
    ARRAY['student_name', 'company_name', 'drive_title', 'round_name', 'remarks']
  ),
  (
    'Interview Invitation',
    '[ConnectX Placements] Official Interview Invitation: {{company_name}} — {{round_name}}',
    'interview_invite',
    'interview_scheduled',
    'Dear {{student_name}},\n\nYou are formally invited to attend the {{round_name}} session conducted by {{company_name}}.\n\nOrganization: {{company_name}}\nDrive: {{drive_title}}\nInterview Round: {{round_name}}\nDate & Time: {{schedule_time}}\nRoom / Meeting Link: {{venue_or_link}}\n\nPlease ensure a stable internet connection (for virtual interviews), formal business attire, and readiness at least 15 minutes ahead of schedule.\n\nWishing you the very best,\nTraining & Placement Cell\nUniversal AI University',
    'Formal interview slot invitation with schedule, room/link, and preparation checklist.',
    ARRAY['student_name', 'company_name', 'drive_title', 'round_name', 'schedule_time', 'venue_or_link']
  ),
  (
    'Final Selection Confirmation',
    '[ConnectX Placements] Congratulations on Your Selection at {{company_name}}!',
    'offer_congrats',
    'selected',
    'Dear {{student_name}},\n\nHeartiest congratulations on behalf of the Training & Placement Cell, Universal AI University! We are proud to confirm that you have been selected by {{company_name}}.\n\nSelected Organization: {{company_name}}\nRecruitment Drive: {{drive_title}}\nCompensation Package: {{offer_ctc}}\n\nOur placement team is coordinating with {{company_name}} HR to release your formal offer letter on the ConnectX Portal shortly.\n\nWarm congratulations,\nTraining & Placement Cell\nUniversal AI University',
    'Celebratory official selection confirmation from the Placement Cell.',
    ARRAY['student_name', 'company_name', 'drive_title', 'offer_ctc']
  ),
  (
    'Official Offer Released',
    '[ConnectX Placements] Action Required: Official Offer Letter Released — {{company_name}} ({{offer_ctc}})',
    'offer_congrats',
    'offer_released',
    'Dear {{student_name}},\n\nCongratulations! Your official employment offer from {{company_name}} has been uploaded and released for your review.\n\nOrganization: {{company_name}}\nDrive: {{drive_title}}\nCompensation Package: {{offer_ctc}}\n\nAction Required: Please sign in to the ConnectX Student Portal under Placement Offers to review the offer terms and record your formal Accept / Decline response within the stipulated institutional timeline.\n\nWarm regards,\nTraining & Placement Cell\nUniversal AI University',
    'Notifies student when an official placement offer is released and awaiting acceptance.',
    ARRAY['student_name', 'company_name', 'drive_title', 'offer_ctc']
  ),
  (
    'Offer Accepted Acknowledgement',
    '[ConnectX Placements] Offer Acceptance Recorded: {{company_name}} — {{drive_title}}',
    'offer_congrats',
    'offer_accepted',
    'Dear {{student_name}},\n\nWe have officially recorded your acceptance of the placement offer extended by {{company_name}}.\n\nOrganization: {{company_name}}\nDrive: {{drive_title}}\nAccepted Package: {{offer_ctc}}\n\nYour placement record has been updated in accordance with University Placement Policy. Wishing you a rewarding career ahead!\n\nWarm congratulations,\nTraining & Placement Cell\nUniversal AI University',
    'Formal acknowledgement when a student accepts a released placement offer.',
    ARRAY['student_name', 'company_name', 'drive_title', 'offer_ctc']
  ),
  (
    'Offer Declined Confirmation',
    '[ConnectX Placements] Offer Decline Recorded: {{company_name}} — {{drive_title}}',
    'round_update',
    'offer_declined',
    'Dear {{student_name}},\n\nThis email confirms that your decision to decline the placement offer from {{company_name}} has been recorded in the ConnectX Placement Registry.\n\nOrganization: {{company_name}}\nDrive: {{drive_title}}\n\nPlease note that institutional placement policy rules regarding offer limits continue to apply for remaining campus drives. Reach out to the Placement Office if you require clarification.\n\nRegards,\nTraining & Placement Cell\nUniversal AI University',
    'Records formal acknowledgement when a student declines a released offer.',
    ARRAY['student_name', 'company_name', 'drive_title']
  )
ON CONFLICT (trigger_event) DO NOTHING;

INSERT INTO public.email_automation_rules (trigger_event, label, description, template_id, enabled, require_approval)
SELECT
  v.trigger_event,
  v.label,
  v.description,
  et.id,
  v.enabled,
  v.require_approval
FROM (
  VALUES
    ('new_opportunity', 'New Opportunity Opened', 'Notify eligible students whenever a new company/internship slot opens.', TRUE, FALSE),
    ('application_submitted', 'Application Submitted', 'Send receipt immediately when a student applies to a drive.', TRUE, FALSE),
    ('eligibility_evaluated', 'Eligibility Evaluated', 'Notify student of automated CGPA/backlog/batch eligibility result.', TRUE, FALSE),
    ('shortlisted', 'Shortlisted for Slot', 'Notify student when shortlisted into Round 1 of a company slot.', TRUE, FALSE),
    ('round_scheduled', 'Round Scheduled', 'Send schedule details when a recruitment round is assigned.', TRUE, FALSE),
    ('round_passed', 'Round Passed', 'Notify student upon clearing a recruitment round.', TRUE, FALSE),
    ('round_on_hold', 'Round On Hold', 'Hold email for admin approval when a candidate is placed on hold.', TRUE, TRUE),
    ('round_failed', 'Round Failed / Rejected', 'Notify candidate when rejected or not advancing to the next round.', TRUE, FALSE),
    ('interview_scheduled', 'Interview Scheduled', 'Notify assigned candidates when an interview event is scheduled.', TRUE, FALSE),
    ('selected', 'Final Selection', 'Congratulate student upon final selection in a slot.', TRUE, FALSE),
    ('offer_released', 'Offer Released', 'Notify student when an offer CTC is released.', TRUE, FALSE),
    ('offer_accepted', 'Offer Accepted', 'Confirm student acceptance of the released offer.', TRUE, FALSE),
    ('offer_declined', 'Offer Declined', 'Acknowledge when a candidate declines an offer.', TRUE, FALSE)
) AS v(trigger_event, label, description, enabled, require_approval)
LEFT JOIN public.email_templates et ON et.trigger_event = v.trigger_event
ON CONFLICT (trigger_event) DO NOTHING;

NOTIFY pgrst, 'reload schema';
