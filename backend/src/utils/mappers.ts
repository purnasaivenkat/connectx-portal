// Maps snake_case PostgreSQL rows to camelCase frontend entities

export function mapAuthUser(row: Record<string, any>) {
  const fullName = String(row.full_name ?? 'User');
  return {
    id: row.id,
    email: row.email,
    prefix: row.prefix ?? '',
    fullName,
    role: row.role,
    department: row.department ?? undefined,
    designation: row.designation ?? undefined,
    avatarInitials:
      row.avatar_initials ||
      fullName
        .split(/\s+/)
        .filter(Boolean)
        .map((p: string) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
    profilePicUrl: row.profile_pic_url ?? undefined,
    isActive: row.is_active !== false,
    permissionOverrides: row.permission_overrides ?? {},
    tokenVersion: Number(row.token_version ?? 1),
    lastLoginAt: row.last_login_at ?? new Date().toISOString(),
  };
}

export function mapStudentRecord(
  row: Record<string, any>,
  userProfile?: Record<string, any> | null,
  applicationsCount = 0,
  resumeSignedUrl?: string | null,
  certUrls?: { tenthCertificateUrl?: string | null; twelfthCertificateUrl?: string | null }
) {
  const profile = userProfile ?? row.user_profiles ?? {};
  const customFields =
    row.custom_fields && typeof row.custom_fields === 'object' ? row.custom_fields : {};
  const tenthPath =
    typeof customFields.tenthCertificateStoragePath === 'string'
      ? customFields.tenthCertificateStoragePath
      : undefined;
  const twelfthPath =
    typeof customFields.twelfthCertificateStoragePath === 'string'
      ? customFields.twelfthCertificateStoragePath
      : undefined;
  return {
    id: row.id,
    userId: row.user_id,
    rollNumber: row.roll_number,
    fullName: profile.full_name ?? row.full_name ?? 'Student',
    email: profile.email ?? row.email ?? '',
    phone: row.phone ?? '',
    batch: row.batch,
    department: row.department ?? row.branch ?? 'Computer Science & AI',
    branch: row.branch ?? row.department ?? 'Computer Science & AI',
    section: row.section ?? '',
    degree: row.degree ?? 'B.Tech',
    university: row.university ?? 'Universal AI University',
    cgpa: Number(row.cgpa ?? 0),
    activeBacklogs: Number(row.active_backlogs ?? 0),
    tenthPercent: Number(row.tenth_percent ?? 0),
    twelfthPercent: Number(row.twelfth_percent ?? 0),
    skills: Array.isArray(row.skills) ? row.skills : [],
    projectsCount: Number(row.projects_count ?? 0),
    certificationsCount: Number(row.certifications_count ?? 0),
    linkedinUrl: row.linkedin_url ?? (customFields.linkedinUrl as string | undefined) ?? undefined,
    githubUrl: row.github_url ?? (customFields.githubUrl as string | undefined) ?? undefined,
    customFields,
    profilePicUrl: row.profile_pic_url ?? profile.profile_pic_url ?? undefined,
    resumeUrl: resumeSignedUrl ?? row.resume_storage_path ?? undefined,
    resumeStoragePath: row.resume_storage_path ?? undefined,
    resumeUpdatedAt: row.resume_updated_at ?? undefined,
    tenthCertificateUrl: certUrls?.tenthCertificateUrl ?? undefined,
    tenthCertificateStoragePath: tenthPath,
    twelfthCertificateUrl: certUrls?.twelfthCertificateUrl ?? undefined,
    twelfthCertificateStoragePath: twelfthPath,
    verificationStatus: row.verification_status ?? 'pending',
    placementStatus: row.placement_status ?? 'unplaced',
    placedCompanyName: row.placed_company_name ?? undefined,
    placedPackageLpa:
      row.placed_package_lpa !== null && row.placed_package_lpa !== undefined
        ? Number(row.placed_package_lpa)
        : undefined,
    applicationsCount,
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

export function mapCompany(
  row: Record<string, any>,
  stats?: { total_drives_count?: number; total_hires_count?: number } | null,
  fallbackLogoUrl?: string | null
) {
  return {
    id: row.id,
    name: row.name,
    industry: row.industry,
    tier: row.tier,
    website: row.website ?? '',
    hqLocation: row.hq_location ?? '',
    hrContactName: row.hr_contact_name ?? '',
    hrContactEmail: row.hr_contact_email ?? '',
    hrContactPhone: row.hr_contact_phone ?? '',
    mouSigned: Boolean(row.mou_signed),
    status: row.status,
    avgCtcLpa: Number(row.avg_ctc_lpa ?? 0),
    logoUrl: row.logo_url ?? fallbackLogoUrl ?? undefined,
    totalDrivesCount: Number(stats?.total_drives_count ?? 0),
    totalHiresCount: Number(stats?.total_hires_count ?? 0),
    notes: row.notes ?? undefined,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

export function mapRecruitmentStage(row: Record<string, any>) {
  return {
    stageId: row.stage_id,
    driveId: row.drive_id,
    stageName: row.stage_name,
    stageOrder: Number(row.stage_order),
    stageType: row.stage_type,
    isActive: Boolean(row.is_active),
  };
}

export function mapPlacementDrive(
  row: Record<string, any>,
  companyName: string,
  stages: Record<string, any>[] = [],
  stats?: { applicants_count?: number; shortlisted_count?: number; selected_count?: number } | null,
  createdByLabel = 'Placement Cell',
  companyLogoUrl?: string
) {
  return {
    id: row.id,
    companyId: row.company_id,
    companyName,
    companyLogoUrl: companyLogoUrl ?? row.companies?.logo_url ?? undefined,
    title: row.title,
    roleName: row.role_name,
    driveType: row.drive_type,
    ctcDisplay: row.ctc_display,
    ctcNumericLpa: Number(row.ctc_numeric_lpa ?? 0),
    stipendDisplay: row.stipend_display ?? undefined,
    location: row.location,
    workMode: row.work_mode,
    status: row.status,
    applicationDeadline: row.application_deadline,
    driveDate: row.drive_date,
    eligibility: {
      minCgpa: Number(row.min_cgpa ?? 0),
      maxBacklogs: Number(row.max_backlogs ?? 0),
      allowedBatches: Array.isArray(row.allowed_batches) ? row.allowed_batches : [],
      targetDepartment: row.target_department ?? 'ALL',
      autoEnrollEligible: Boolean(row.auto_enroll_eligible),
      minTenthPercent:
        row.min_tenth_percent !== null && row.min_tenth_percent !== undefined
          ? Number(row.min_tenth_percent)
          : undefined,
      minTwelfthPercent:
        row.min_twelfth_percent !== null && row.min_twelfth_percent !== undefined
          ? Number(row.min_twelfth_percent)
          : undefined,
      allowAlreadyPlaced: Boolean(row.allow_already_placed),
    },
    recruitmentStages: [...stages]
      .sort((a, b) => Number(a.stage_order) - Number(b.stage_order))
      .map(mapRecruitmentStage),
    applicantsCount: Number(stats?.applicants_count ?? 0),
    shortlistedCount: Number(stats?.shortlisted_count ?? 0),
    selectedCount: Number(stats?.selected_count ?? 0),
    description: row.description ?? '',
    createdBy: createdByLabel,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

export function mapApplication(
  row: Record<string, any>,
  signedResumeUrl?: string | null,
  fallbackCompanyLogoUrl?: string | null
) {
  const drive = row.placement_drives ?? {};
  const company = drive.companies ?? {};
  const student = row.students ?? {};
  const profile = student.user_profiles ?? {};
  const rawResumePath = row.resume_version_url ?? student.resume_storage_path ?? undefined;
  return {
    id: row.id,
    driveId: row.drive_id,
    driveTitle: drive.title ?? '',
    companyName: company.name ?? '',
    companyLogoUrl: company.logo_url ?? fallbackCompanyLogoUrl ?? undefined,
    studentId: row.student_id,
    studentName: profile.full_name ?? '',
    studentRollNumber: student.roll_number ?? '',
    studentBatch: student.batch ?? '',
    studentCgpa: Number(student.cgpa ?? 0),
    status: row.status,
    currentRound: row.current_round ?? 'Application Submitted',
    eligibilityPassed: Boolean(row.eligibility_passed),
    eligibilityFailReason: row.eligibility_fail_reason ?? undefined,
    resumeVersionUrl: signedResumeUrl ?? rawResumePath,
    resumeSource: (row.resume_source ?? (row.resume_version_url ? 'default_profile' : 'default_profile')) as
      | 'default_profile'
      | 'slot_custom',
    appliedAt: row.applied_at,
    updatedAt: row.updated_at,
  };
}

export function mapStageHistory(row: Record<string, any>) {
  return {
    historyId: row.history_id,
    applicationId: row.application_id,
    stageId: row.stage_id,
    stageName: row.stage_name,
    status: row.status,
    feedback: row.feedback ?? undefined,
    score: row.score !== null && row.score !== undefined ? Number(row.score) : undefined,
    updatedAt: row.updated_at,
  };
}

export function mapPipelineItem(
  row: Record<string, any>,
  stageHistoryRows: Record<string, any>[] = [],
  fallbackCompanyLogoUrl?: string | null
) {
  const app = row.applications ?? {};
  const drive = app.placement_drives ?? {};
  const company = drive.companies ?? {};
  const student = app.students ?? {};
  const profile = student.user_profiles ?? {};
  const stage = row.recruitment_stages ?? {};

  return {
    id: row.id,
    applicationId: row.application_id,
    driveId: app.drive_id ?? drive.id ?? '',
    driveTitle: drive.title ?? '',
    companyName: company.name ?? '',
    companyLogoUrl: company.logo_url ?? fallbackCompanyLogoUrl ?? undefined,
    studentId: app.student_id ?? student.id ?? '',
    studentName: profile.full_name ?? '',
    studentRollNumber: student.roll_number ?? '',
    studentBatch: student.batch ?? '',
    studentEmail: profile.email ?? '',
    studentCgpa: student.cgpa !== undefined ? Number(student.cgpa) : undefined,
    studentActiveBacklogs: student.active_backlogs !== undefined ? Number(student.active_backlogs) : undefined,
    studentSkills: Array.isArray(student.skills) ? student.skills : [],
    currentStageId: row.current_stage_id,
    currentStageName: stage.stage_name ?? app.current_round ?? '',
    stageStatus: row.stage_status,
    overallStatus: row.overall_status,
    score: row.score !== null && row.score !== undefined ? Number(row.score) : undefined,
    interviewerNotes: row.interviewer_notes ?? undefined,
    offerCtcLpa:
      row.offer_ctc_lpa !== null && row.offer_ctc_lpa !== undefined
        ? Number(row.offer_ctc_lpa)
        : undefined,
    offerReleasedAt: row.offer_released_at ?? undefined,
    offerRespondedAt: row.offer_responded_at ?? undefined,
    offerLetterUrl: row.offer_letter_url ?? undefined,
    stageHistory: [...stageHistoryRows]
      .sort((a, b) => new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime())
      .map(mapStageHistory),
    updatedAt: row.updated_at,
  };
}

export function mapHackathon(row: Record<string, any>, registeredTeamsCount = 0) {
  return {
    id: row.id,
    title: row.title,
    organizer: row.organizer,
    sponsorCompanyName: row.sponsor_company_name ?? undefined,
    mode: row.mode,
    status: row.status,
    startDate: row.start_date,
    startTime: row.start_time ?? '09:00',
    endDate: row.end_date,
    endTime: row.end_time ?? '23:59',
    registrationDeadline: row.registration_deadline,
    maxTeamSize: Number(row.max_team_size ?? 4),
    prizePool: row.prize_pool,
    ppoOpportunity: Boolean(row.ppo_opportunity),
    autoDeleteOnClose: row.auto_delete_on_close !== false,
    registeredTeamsCount,
    tracks: Array.isArray(row.tracks) ? row.tracks : [],
    description: row.description ?? '',
    imageUrl: row.image_url ?? undefined,
    externalLink: row.external_link ?? undefined,
  };
}

export function mapAchievement(row: Record<string, any>) {
  return {
    id: row.id,
    title: row.title,
    studentName: row.student_name ?? '',
    studentRollNumber: row.student_roll_number ?? '',
    batch: row.batch ?? '',
    category: row.category ?? 'placement',
    badgeLabel: row.badge_label ?? 'Achiever',
    description: row.description ?? '',
    imageUrl: row.image_url ?? undefined,
    awardedDate: row.awarded_date,
    isFeatured: row.is_featured !== false,
    createdAt: row.created_at ?? new Date().toISOString(),
  };
}

export function mapGuideline(
  row: Record<string, any>,
  updatedByName = 'Placement Cell',
  signedAttachmentUrl?: string | null,
  storagePathOverride?: string | null
) {
  const storagePath = storagePathOverride ?? row.attachment_storage_path ?? undefined;
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    version: row.version,
    summary: row.summary,
    content: row.content,
    isPublishedToStudents: Boolean(row.is_published_to_students),
    indexedInRag: Boolean(row.indexed_in_rag),
    attachmentFileName: row.attachment_file_name ?? undefined,
    attachmentStoragePath: storagePath,
    attachmentUrl: signedAttachmentUrl ?? undefined,
    attachmentUpdatedAt: row.attachment_updated_at ?? undefined,
    updatedBy: updatedByName,
    updatedAt: row.updated_at,
  };
}

export function mapEmailTemplate(row: Record<string, any>) {
  return {
    id: row.id,
    name: row.name,
    subject: row.subject,
    category: row.category,
    triggerEvent: row.trigger_event ?? undefined,
    bodyTemplate: row.body_template,
    bodyPreview: row.body_preview,
    variables: Array.isArray(row.variables) ? row.variables : [],
    updatedAt: row.updated_at,
  };
}

export function mapEmailRule(row: Record<string, any>) {
  return {
    id: row.id,
    triggerEvent: row.trigger_event,
    label: row.label,
    description: row.description ?? '',
    templateId: row.template_id ?? '',
    enabled: Boolean(row.enabled),
    requireApproval: Boolean(row.require_approval),
    updatedAt: row.updated_at,
  };
}

export function mapEmailLog(row: Record<string, any>) {
  return {
    id: row.id,
    triggerEvent: row.trigger_event,
    templateId: row.template_id ?? '',
    recipientEmail: row.recipient_email,
    recipientName: row.recipient_name,
    companyName: row.company_name,
    driveTitle: row.drive_title,
    roundName: row.round_name ?? undefined,
    subject: row.subject,
    bodyRendered: row.body_rendered,
    status: row.status,
    providerMessageId: row.provider_message_id ?? undefined,
    errorMessage: row.error_message ?? undefined,
    approvedBy: row.approved_by ?? undefined,
    approvedAt: row.approved_at ?? undefined,
    sentAt: row.sent_at ?? undefined,
    createdAt: row.created_at,
  };
}

export function mapHackathonRegistration(row: Record<string, any>) {
  return {
    id: row.id,
    hackathonId: row.hackathon_id,
    leaderStudentId: row.leader_student_id,
    teamName: row.team_name,
    track: row.track ?? undefined,
    memberEmails: Array.isArray(row.member_emails) ? row.member_emails : [],
    submissionUrl: row.submission_url ?? undefined,
    status: row.status,
    createdAt: row.created_at,
  };
}

export function mapEmailCampaign(row: Record<string, any>, templateName?: string, createdByName?: string) {
  return {
    id: row.id,
    name: row.name,
    templateId: row.template_id ?? 'custom',
    templateName: row.template_name ?? templateName ?? 'Custom Broadcast',
    audienceLabel: row.audience_label,
    batchFilter: row.batch_filter ?? undefined,
    driveId: row.drive_id ?? undefined,
    customSubject: row.custom_subject ?? undefined,
    customBody: row.custom_body ?? undefined,
    recipientCount: Number(row.recipient_count ?? 0),
    deliveredCount: Number(row.delivered_count ?? 0),
    openRatePercent: Number(row.open_rate_percent ?? 0),
    status: row.status,
    scheduledAt: row.scheduled_at ?? undefined,
    sentAt: row.sent_at ?? undefined,
    createdBy: createdByName ?? 'Placement Officer',
  };
}

export function mapCalendarEvent(row: Record<string, any>, companyName?: string) {
  const drive = row.placement_drives ?? {};
  const company = drive.companies ?? {};
  return {
    id: row.id,
    title: row.title,
    eventType: row.event_type,
    driveId: row.drive_id ?? undefined,
    stageId: row.stage_id ?? undefined,
    companyName: companyName ?? company.name ?? undefined,
    date: row.event_date,
    startTime: row.start_time,
    endTime: row.end_time,
    locationOrLink: row.location_or_link,
    panelMembers: Array.isArray(row.panel_members) ? row.panel_members : [],
    assignedStudentsCount: Number(row.assigned_students_count ?? 0),
    status: row.status,
  };
}

export function mapPlatformSettings(row: Record<string, any>) {
  return {
    academicCycle: row.academic_cycle,
    institutionName: row.institution_name,
    placementCellEmail: row.placement_cell_email,
    maxOffersPerStudent: Number(row.max_offers_per_student ?? 2),
    dreamTierThresholdLpa: Number(row.dream_tier_threshold_lpa ?? 12),
    superDreamThresholdLpa: Number(row.super_dream_threshold_lpa ?? 18),
    autoVerifyCgpaFromErp: Boolean(row.auto_verify_cgpa_from_erp),
    allowStudentSelfWithdrawBeforeShortlist: Boolean(row.allow_student_self_withdraw),
    resendSenderDomain: row.resend_sender_domain,
    ragModelName: row.rag_model_name,
  };
}
