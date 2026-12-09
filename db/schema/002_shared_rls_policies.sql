-- ============================================================================
-- ConnectX Unified Supabase Row-Level Security (RLS) Policies
-- Enforces shared role-based boundaries without separate admin auth/DBs.
-- ============================================================================

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_drives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recruitment_pipeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.placement_guidelines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

-- Helper function: checks whether the authenticated Supabase user holds an Admin role
CREATE OR REPLACE FUNCTION public.is_admin_role()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_profiles up
    WHERE up.id = auth.uid()
      AND up.role IN ('super_admin', 'placement_officer', 'coordinator', 'faculty_viewer')
  );
$$;

-- Students: Students can read/update only their own record; Admins can read/verify all
CREATE POLICY "students_self_or_admin_read"
  ON public.students FOR SELECT
  USING (user_id = auth.uid() OR public.is_admin_role());

CREATE POLICY "students_admin_manage"
  ON public.students FOR UPDATE
  USING (public.is_admin_role());

-- Placement Drives: Students see published drives; Admins manage all drives
CREATE POLICY "drives_student_open_read"
  ON public.placement_drives FOR SELECT
  USING (status IN ('open', 'ongoing', 'closed') OR public.is_admin_role());

CREATE POLICY "drives_admin_write"
  ON public.placement_drives FOR ALL
  USING (public.is_admin_role());

-- Applications: Students access their own applications; Admins review all
CREATE POLICY "applications_student_own_or_admin"
  ON public.applications FOR SELECT
  USING (
    public.is_admin_role()
    OR EXISTS (
      SELECT 1 FROM public.students s WHERE s.id = applications.student_id AND s.user_id = auth.uid()
    )
  );

-- Guidelines: Students only see published guidelines; Admins see drafts too
CREATE POLICY "guidelines_published_or_admin"
  ON public.placement_guidelines FOR SELECT
  USING (is_published_to_students = TRUE OR public.is_admin_role());
