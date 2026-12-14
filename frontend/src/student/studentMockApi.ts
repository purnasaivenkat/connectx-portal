import {
  achievementsService,
  applicationsService,
  calendarService,
  drivesService,
  guidelinesService,
  hackathonsService,
  recruitmentService,
  studentsService,
} from '@/services/api';
import type {
  Achievement,
  Application,
  BatchCohort,
  CandidatePipelineItem,
  HackathonRegistration,
  PlacementDrive,
  PlacementGuideline,
  StudentInterviewItem,
  StudentNotification,
  StudentRecord,
} from '@/types';

export interface StudentOpportunity {
  id: string;
  company: string;
  companyLogoUrl?: string;
  role: string;
  title: string;
  type: string;
  location: string;
  mode: string;
  package: string;
  deadline: string;
  driveDate: string;
  minCgpa: number;
  maxBacklogs: number;
  allowedBatches: BatchCohort[];
  targetDepartment?: string;
  minTenthPercent?: number;
  minTwelfthPercent?: number;
  allowAlreadyPlaced: boolean;
  description: string;
  stages: string[];
}

export interface StudentHackathon {
  id: string;
  title: string;
  org: string;
  deadline: string;
  date: string;
  startTime?: string;
  endDate?: string;
  endTime?: string;
  mode: string;
  status: string;
  eligibility: string;
  description: string;
  tags: string[];
  prizePool: string;
  imageUrl?: string;
  externalLink?: string;
}

export interface StudentEvent {
  id: string;
  date: string;
  title: string;
  kind: string;
  eventType?: string;
  status?: 'scheduled' | 'completed' | 'rescheduled' | 'cancelled';
  driveId?: string;
  companyName?: string;
  startTime?: string;
  endTime?: string;
  time: string;
  locationOrLink: string;
  color: string;
  source?: 'calendar' | 'interview';
}

export function computeProfileCompletion(s: StudentRecord | null): number {
  if (!s) return 0;
  let score = 20; // base account
  if (s.phone?.trim()) score += 10;
  if (s.branch?.trim()) score += 10;
  if (s.cgpa > 0) score += 15;
  if (s.tenthPercent > 0 && s.twelfthPercent > 0) score += 10;
  if (s.skills.length > 0) score += 10;
  if (s.linkedinUrl?.trim() || s.githubUrl?.trim()) score += 10;
  if (s.resumeUrl || s.resumeStoragePath) score += 10;
  if (s.tenthCertificateUrl || s.twelfthCertificateUrl) score += 5;
  return Math.min(100, score);
}

export function evaluateDriveForStudent(
  drive: StudentOpportunity,
  input: {
    cgpa: number;
    activeBacklogs: number;
    batch: string;
    department?: string;
    tenthPercent?: number;
    twelfthPercent?: number;
    placementStatus?: string;
  }
): { eligible: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (input.placementStatus === 'opted_out') {
    reasons.push('Opted out of placements');
  }
  if (
    !drive.allowAlreadyPlaced &&
    (input.placementStatus === 'placed_dream' || input.placementStatus === 'placed_core')
  ) {
    reasons.push('Already placed');
  }
  if (drive.allowedBatches.length > 0 && !drive.allowedBatches.includes(input.batch as BatchCohort)) {
    reasons.push(`Requires batch ${drive.allowedBatches.join(' / ')}`);
  }
  if (
    drive.targetDepartment &&
    drive.targetDepartment !== 'ALL' &&
    drive.targetDepartment.toLowerCase() !== (input.department ?? '').trim().toLowerCase()
  ) {
    reasons.push(`Restricted to ${drive.targetDepartment}`);
  }
  if (input.cgpa < drive.minCgpa) {
    reasons.push(`Requires CGPA ${drive.minCgpa}+`);
  }
  if (input.activeBacklogs > drive.maxBacklogs) {
    reasons.push(`Max ${drive.maxBacklogs} active backlogs`);
  }
  if (drive.minTenthPercent && (input.tenthPercent ?? 0) < drive.minTenthPercent) {
    reasons.push(`Requires 10th ${drive.minTenthPercent}%+`);
  }
  if (drive.minTwelfthPercent && (input.twelfthPercent ?? 0) < drive.minTwelfthPercent) {
    reasons.push(`Requires 12th ${drive.minTwelfthPercent}%+`);
  }
  return { eligible: reasons.length === 0, reasons };
}

function mapDriveToOpportunity(d: PlacementDrive): StudentOpportunity {
  return {
    id: d.id,
    company: d.companyName,
    companyLogoUrl: d.companyLogoUrl,
    role: d.roleName,
    title: d.title,
    type: d.driveType === 'internship' ? 'Internship' : d.driveType === 'ppo_internship' ? 'PPO + Intern' : 'Full-time',
    location: d.location,
    mode: d.workMode.charAt(0).toUpperCase() + d.workMode.slice(1),
    package: d.ctcDisplay,
    deadline: d.applicationDeadline,
    driveDate: d.driveDate,
    minCgpa: d.eligibility.minCgpa,
    maxBacklogs: d.eligibility.maxBacklogs,
    allowedBatches: d.eligibility.allowedBatches,
    targetDepartment: d.eligibility.targetDepartment,
    minTenthPercent: d.eligibility.minTenthPercent,
    minTwelfthPercent: d.eligibility.minTwelfthPercent,
    allowAlreadyPlaced: d.eligibility.allowAlreadyPlaced,
    description: d.description,
    stages: d.recruitmentStages.filter((s) => s.isActive).map((s) => s.stageName),
  };
}

export async function fetchStudentProfile(): Promise<StudentRecord> {
  return studentsService.getMe();
}

export async function updateStudentProfile(patch: Partial<StudentRecord>): Promise<StudentRecord> {
  return studentsService.updateMe(patch);
}

export async function uploadStudentResume(file: File): Promise<StudentRecord> {
  return studentsService.uploadResume(file);
}

export async function uploadStudentCertificate(kind: 'tenth' | 'twelfth', file: File): Promise<StudentRecord> {
  return studentsService.uploadCertificate(kind, file);
}

export async function fetchStudentInterviews(): Promise<StudentInterviewItem[]> {
  return recruitmentService.listMyInterviews();
}

export async function fetchStudentOpportunities(): Promise<StudentOpportunity[]> {
  const drives = await drivesService.list();
  return drives
    .filter((d) => d.status === 'open' || d.status === 'ongoing')
    .map(mapDriveToOpportunity);
}

export async function fetchStudentApplications(): Promise<Application[]> {
  return applicationsService.listMine();
}

export async function fetchStudentPipeline(): Promise<CandidatePipelineItem[]> {
  return recruitmentService.listMyPipeline();
}

export async function respondStudentOffer(
  pipelineId: string,
  action: 'offer_accepted' | 'offer_declined'
) {
  return recruitmentService.respondToOffer(pipelineId, action);
}

export async function fetchStudentHackathons(): Promise<StudentHackathon[]> {
  const hacks = await hackathonsService.list();
  return hacks.map((h) => ({
    id: h.id,
    title: h.title,
    org: h.organizer,
    deadline: h.registrationDeadline,
    date: h.startDate,
    startTime: h.startTime,
    endDate: h.endDate,
    endTime: h.endTime,
    mode: h.mode.charAt(0).toUpperCase() + h.mode.slice(1),
    status: h.status.replace('_', ' '),
    eligibility: h.ppoOpportunity ? 'Includes PPO fast-track' : `Up to ${h.maxTeamSize} members`,
    description: h.description,
    tags: h.tracks,
    prizePool: h.prizePool,
    imageUrl: h.imageUrl,
    externalLink: h.externalLink,
  }));
}

export async function fetchStudentAchievements(): Promise<Achievement[]> {
  return achievementsService.list();
}

export async function fetchMyHackathonRegistrations(): Promise<HackathonRegistration[]> {
  return hackathonsService.listMyRegistrations();
}

export async function registerForHackathon(
  hackathonId: string,
  teamName: string,
  track?: string,
  memberEmails: string[] = []
) {
  return hackathonsService.register(hackathonId, {
    teamName,
    ...(track ? { track } : {}),
    ...(memberEmails.length > 0 ? { memberEmails } : {}),
  });
}

export async function fetchStudentEvents(): Promise<StudentEvent[]> {
  const evts = await calendarService.listEvents();
  return evts.map((e) => ({
    id: e.id,
    date: e.date,
    title: e.title,
    kind: e.eventType.replace(/_/g, ' '),
    eventType: e.eventType,
    status: e.status,
    driveId: e.driveId,
    companyName: e.companyName,
    startTime: e.startTime,
    endTime: e.endTime,
    time: `${e.startTime} - ${e.endTime}`,
    locationOrLink: e.locationOrLink,
    color: e.eventType === 'hackathon' ? 'blue' : 'navy',
    source: 'calendar' as const,
  }));
}

export async function fetchStudentNotifications(): Promise<StudentNotification[]> {
  return studentsService.listMyNotifications();
}

export async function markStudentNotificationRead(id: string) {
  return studentsService.markNotificationRead(id);
}

export async function fetchPublishedGuidelines(): Promise<PlacementGuideline[]> {
  return guidelinesService.list();
}

export async function submitStudentApplication(
  opportunity: StudentOpportunity,
  profile: StudentRecord,
  slotResumePdf?: File
): Promise<Application> {
  const check = evaluateDriveForStudent(opportunity, {
    cgpa: profile.cgpa,
    activeBacklogs: profile.activeBacklogs,
    batch: profile.batch,
    department: profile.department || profile.branch,
    tenthPercent: profile.tenthPercent,
    twelfthPercent: profile.twelfthPercent,
    placementStatus: profile.placementStatus,
  });

  if (slotResumePdf) {
    const formData = new FormData();
    formData.append('driveId', opportunity.id);
    formData.append('driveTitle', opportunity.title);
    formData.append('companyName', opportunity.company);
    formData.append('studentId', profile.id);
    formData.append('studentName', profile.fullName);
    formData.append('studentRollNumber', profile.rollNumber);
    formData.append('studentBatch', profile.batch);
    formData.append('studentCgpa', String(profile.cgpa));
    formData.append('currentRound', opportunity.stages[0] || 'Application Submitted');
    formData.append('resume', slotResumePdf);
    return applicationsService.createWithResume(formData);
  }

  return applicationsService.create({
    driveId: opportunity.id,
    driveTitle: opportunity.title,
    companyName: opportunity.company,
    studentId: profile.id,
    studentName: profile.fullName,
    studentRollNumber: profile.rollNumber,
    studentBatch: profile.batch,
    studentCgpa: profile.cgpa,
    currentRound: opportunity.stages[0] || 'Application Submitted',
    eligibilityPassed: check.eligible,
    eligibilityFailReason: check.reasons.join('; ') || undefined,
  });
}

export async function uploadSlotApplicationResume(
  applicationId: string,
  file: File
): Promise<Application> {
  return applicationsService.uploadSlotResume(applicationId, file);
}

export async function withdrawStudentApplication(applicationId: string): Promise<Application> {
  return applicationsService.withdraw(applicationId);
}
