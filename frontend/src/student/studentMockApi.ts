import { mockStore } from '@/mocks/store';
import {
  API_CONFIG,
  applicationsService,
  calendarService,
  drivesService,
  emailsService,
  hackathonsService,
} from '@/services/api';
import type { PlacementDrive, StudentRecord } from '@/types';

const profileKey = 'connectx-student-profile';
const applicationsKey = 'connectx-student-applications';

export interface StudentOpportunity {
  id: string;
  company: string;
  role: string;
  type: string;
  location: string;
  mode: string;
  package: string;
  deadline: string;
  duration: string;
  cgpa: number;
  skills: string[];
  description: string;
  domain: string;
}

export interface StudentHackathon {
  id: string;
  title: string;
  org: string;
  deadline: string;
  date: string;
  mode: string;
  status: string;
  eligibility: string;
  description: string;
  tags: string[];
}

export interface StudentEvent {
  date: string;
  title: string;
  kind: string;
  time: string;
  color: string;
}

export const defaultStudentProfile = {
  name: 'Aarav Mehta',
  id: 'UAI2026CS047',
  email: 'aarav.mehta@universalai.in',
  phone: '+91 98765 43210',
  year: '2023-2027',
  branch: 'AI & Data Science',
  university: 'Universal AI University',
  degree: 'B.Tech in Computer Science & AI',
  cgpa: 8.4,
  backlogs: 0,
  skills: ['React', 'Python', 'SQL', 'Machine Learning'],
  projects: 3,
  certifications: 2,
  profileCompletion: 82,
  resume: 'Aarav_Mehta_Resume.pdf',
};

export const baseOpportunities: StudentOpportunity[] = [
  {
    id: 'op-1',
    company: 'Vertex Labs',
    role: 'Frontend Engineering Intern',
    type: 'Internship',
    location: 'Mumbai',
    mode: 'Hybrid',
    package: '₹35,000 / month',
    deadline: '28 Dec 2026',
    duration: '6 months',
    cgpa: 7.5,
    skills: ['React', 'JavaScript'],
    description: 'Build accessible product experiences with a product engineering team.',
    domain: 'Engineering',
  },
  {
    id: 'op-2',
    company: 'Nexora Analytics',
    role: 'Data Analyst',
    type: 'Full-time',
    location: 'Bengaluru',
    mode: 'On-site',
    package: '₹12 LPA',
    deadline: '05 Jan 2027',
    duration: 'Full-time',
    cgpa: 8,
    skills: ['Python', 'SQL'],
    description: 'Turn business questions into measurable insights for fast-growing teams.',
    domain: 'Analytics',
  },
  {
    id: 'op-3',
    company: 'GreenGrid AI',
    role: 'ML Research Associate',
    type: 'Full-time',
    location: 'Remote',
    mode: 'Remote',
    package: '₹14 LPA',
    deadline: '12 Jan 2027',
    duration: 'Full-time',
    cgpa: 8.5,
    skills: ['Python', 'Machine Learning'],
    description: 'Prototype applied ML systems for climate and energy intelligence.',
    domain: 'AI / ML',
  },
];

export const baseHackathons: StudentHackathon[] = [
  {
    id: 'hack-1',
    title: 'Build for Bharat 2027',
    org: 'Microsoft for Startups',
    deadline: '18 Dec 2026',
    date: '09 Jan 2027',
    mode: 'Hybrid',
    status: 'Upcoming',
    eligibility: 'Open to all university students',
    description: 'Create technology that solves a real-world challenge for the next billion users.',
    tags: ['Product', 'AI', 'Open innovation'],
  },
  {
    id: 'hack-2',
    title: 'CodeStorm AI Challenge',
    org: 'Universal AI University',
    deadline: '24 Dec 2026',
    date: '28 Dec 2026',
    mode: 'Online',
    status: 'Upcoming',
    eligibility: 'Students with an interest in AI',
    description: 'A 48-hour sprint to ship an AI-powered campus solution.',
    tags: ['AI', '48 hours', 'Campus'],
  },
  {
    id: 'hack-3',
    title: 'FinTech Foundry',
    org: 'Nexora Analytics',
    deadline: '30 Nov 2026',
    date: '06 Dec 2026',
    mode: 'Offline',
    status: 'Completed',
    eligibility: 'Engineering and business students',
    description: 'Design the next generation of responsible financial products.',
    tags: ['FinTech', 'Teams', 'Design'],
  },
];

export const baseEvents: StudentEvent[] = [
  { date: '2026-12-14', title: 'Resume review workshop', kind: 'Workshop', time: '4:00 PM', color: 'purple' },
  { date: '2026-12-18', title: 'Build for Bharat deadline', kind: 'Deadline', time: '11:59 PM', color: 'orange' },
  { date: '2026-12-22', title: 'Vertex Labs pre-placement talk', kind: 'Placement drive', time: '2:00 PM', color: 'green' },
  { date: '2026-12-28', title: 'CodeStorm AI Challenge', kind: 'Hackathon', time: '9:00 AM', color: 'blue' },
];

export const notifications = [
  {
    id: 'n1',
    title: 'Vertex Labs has opened applications',
    text: 'You meet the eligibility criteria for Frontend Engineering Intern.',
    time: '2 hours ago',
    type: 'Opportunity',
    unread: true,
  },
  {
    id: 'n2',
    title: 'Resume review workshop',
    text: 'Bring your latest resume to the Career Studio at 4:00 PM.',
    time: 'Yesterday',
    type: 'Workshop',
    unread: true,
  },
  {
    id: 'n3',
    title: 'Profile verification complete',
    text: 'Your academic information has been verified by the placement cell.',
    time: '3 days ago',
    type: 'Profile',
    unread: false,
  },
];

export const resources = [
  {
    title: 'Technical interviews',
    count: '24 questions',
    icon: 'code',
    tone: 'blue',
    items: ['Explain the virtual DOM.', 'Design a URL shortener.', 'How does indexing work in SQL?'],
  },
  {
    title: 'HR & behavioural',
    count: '18 questions',
    icon: 'users',
    tone: 'purple',
    items: ['Tell me about yourself.', 'Describe a time you handled conflict.', 'Why should we hire you?'],
  },
  {
    title: 'DSA practice',
    count: '32 problems',
    icon: 'binary',
    tone: 'orange',
    items: ['Arrays & hash maps', 'Trees & graphs', 'Dynamic programming'],
  },
  {
    title: 'Aptitude sprint',
    count: '15 quizzes',
    icon: 'brain',
    tone: 'green',
    items: ['Quantitative ability', 'Logical reasoning', 'Verbal ability'],
  },
];

function mapDriveToOpportunity(d: PlacementDrive): StudentOpportunity {
  return {
    id: d.id,
    company: d.companyName,
    role: d.roleName,
    type: d.driveType === 'internship' ? 'Internship' : 'Full-time',
    location: d.location,
    mode: d.workMode.charAt(0).toUpperCase() + d.workMode.slice(1),
    package: d.ctcDisplay,
    deadline: d.applicationDeadline,
    duration: d.driveType === 'internship' ? '6 months' : 'Full-time',
    cgpa: d.eligibility.minCgpa,
    skills: [],
    description: d.description,
    domain: 'Campus Drive',
  };
}

/**
 * Live bridge: merges any drives/hackathons/events published in the Admin Portal
 * with the Student Portal views.
 */
export function getMergedOpportunities(): StudentOpportunity[] {
  const adminOpenDrives: StudentOpportunity[] = mockStore.drives
    .filter((d) => d.status === 'open' || d.status === 'ongoing')
    .map(mapDriveToOpportunity);

  return [...adminOpenDrives, ...baseOpportunities];
}

export async function fetchStudentOpportunities(): Promise<StudentOpportunity[]> {
  if (!API_CONFIG.useMockApi) {
    const drives = await drivesService.list();
    return drives
      .filter((d) => d.status === 'open' || d.status === 'ongoing')
      .map(mapDriveToOpportunity);
  }
  return getMergedOpportunities();
}

export function getMergedHackathons(): StudentHackathon[] {
  const adminHacks: StudentHackathon[] = mockStore.hackathons.map((h) => ({
    id: h.id,
    title: h.title,
    org: h.organizer,
    deadline: h.registrationDeadline,
    date: h.startDate,
    mode: h.mode.charAt(0).toUpperCase() + h.mode.slice(1),
    status: h.status === 'completed' ? 'Completed' : 'Upcoming',
    eligibility: h.ppoOpportunity ? 'Includes PPO fast-track' : 'Open to eligible students',
    description: h.description,
    tags: h.tracks,
  }));
  return [...adminHacks, ...baseHackathons];
}

export async function fetchStudentHackathons(): Promise<StudentHackathon[]> {
  if (!API_CONFIG.useMockApi) {
    const hacks = await hackathonsService.list();
    return hacks.map((h) => ({
      id: h.id,
      title: h.title,
      org: h.organizer,
      deadline: h.registrationDeadline,
      date: h.startDate,
      mode: h.mode.charAt(0).toUpperCase() + h.mode.slice(1),
      status: h.status === 'completed' ? 'Completed' : 'Upcoming',
      eligibility: h.ppoOpportunity ? 'Includes PPO fast-track' : 'Open to eligible students',
      description: h.description,
      tags: h.tracks,
    }));
  }
  return getMergedHackathons();
}

export function getMergedEvents(): StudentEvent[] {
  const adminEvents: StudentEvent[] = mockStore.calendarEvents.map((e) => ({
    date: e.date,
    title: e.title,
    kind: e.eventType.replace('_', ' '),
    time: e.startTime,
    color: e.eventType === 'hackathon' ? 'blue' : e.eventType === 'deadline' ? 'orange' : 'green',
  }));
  return [...adminEvents, ...baseEvents];
}

export async function fetchStudentEvents(): Promise<StudentEvent[]> {
  if (!API_CONFIG.useMockApi) {
    const evts = await calendarService.listEvents();
    return evts.map((e) => ({
      date: e.date,
      title: e.title,
      kind: e.eventType.replace('_', ' '),
      time: e.startTime,
      color: e.eventType === 'hackathon' ? 'blue' : e.eventType === 'deadline' ? 'orange' : 'green',
    }));
  }
  return getMergedEvents();
}

export async function submitStudentApplication(
  opportunity: StudentOpportunity
): Promise<{ ok: boolean; message: string }> {
  if (!API_CONFIG.useMockApi) {
    const profile = getProfile();
    const eligible = Number(profile.cgpa) >= opportunity.cgpa;
    await applicationsService.create({
      driveId: opportunity.id,
      driveTitle: opportunity.role,
      companyName: opportunity.company,
      studentName: profile.name,
      studentRollNumber: profile.id,
      studentBatch: '2023-2027',
      studentCgpa: Number(profile.cgpa),
      currentRound: 'Application Submitted',
      eligibilityPassed: eligible,
      eligibilityFailReason: eligible ? undefined : `Minimum CGPA ${opportunity.cgpa} required`,
    });
    const apps = getApplications();
    if (!apps.includes(opportunity.id)) {
      apps.push(opportunity.id);
      localStorage.setItem(applicationsKey, JSON.stringify(apps));
    }
    return { ok: true, message: 'Application submitted successfully.' };
  }
  return applyTo(opportunity.id);
}

export function getProfile() {
  return JSON.parse(localStorage.getItem(profileKey) || JSON.stringify(defaultStudentProfile));
}

export function saveProfile(data: typeof defaultStudentProfile) {
  localStorage.setItem(profileKey, JSON.stringify(data));
  return data;
}

export function getApplications(): string[] {
  return JSON.parse(localStorage.getItem(applicationsKey) || '[]');
}

export function applyTo(id: string) {
  const apps = getApplications();
  if (apps.includes(id)) {
    return { ok: false, message: 'You have already applied to this opportunity.' };
  }
  apps.push(id);
  localStorage.setItem(applicationsKey, JSON.stringify(apps));

  // Sync student application into shared mockStore for Admin Portal visibility
  const drive = mockStore.drives.find((d) => d.id === id);
  if (drive) {
    const profile = getProfile();
    const stu: StudentRecord | undefined = mockStore.students.find((s) => s.rollNumber === profile.id);
    const firstRound =
      drive.recruitmentStages.find((s) => s.isActive)?.stageName ?? 'Application Submitted';
    drive.applicantsCount += 1;
    mockStore.applications.unshift({
      id: `app-${Date.now()}`,
      driveId: drive.id,
      driveTitle: drive.title,
      companyName: drive.companyName,
      studentId: stu?.id ?? 'stu-portal',
      studentName: profile.name,
      studentRollNumber: profile.id,
      studentBatch: '2023-2027',
      studentCgpa: Number(profile.cgpa),
      status: Number(profile.cgpa) >= drive.eligibility.minCgpa ? 'eligible' : 'ineligible',
      currentRound: firstRound,
      eligibilityPassed: Number(profile.cgpa) >= drive.eligibility.minCgpa,
      appliedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    void emailsService.triggerAutomatedEmail({
      triggerEvent: 'application_submitted',
      recipientEmail: profile.email,
      recipientName: profile.name,
      companyName: drive.companyName,
      driveTitle: drive.title,
      roundName: firstRound,
      variables: {
        student_name: profile.name,
        roll_number: profile.id,
        company_name: drive.companyName,
        drive_title: drive.title,
        role_name: drive.roleName,
        drive_type: drive.driveType.replace('_', ' '),
        round_name: firstRound,
      },
    });
  } else {
    const op = baseOpportunities.find((o) => o.id === id);
    if (op) {
      const profile = getProfile();
      void emailsService.triggerAutomatedEmail({
        triggerEvent: 'application_submitted',
        recipientEmail: profile.email,
        recipientName: profile.name,
        companyName: op.company,
        driveTitle: op.role,
        roundName: 'Application Submitted',
        variables: {
          student_name: profile.name,
          roll_number: profile.id,
          company_name: op.company,
          drive_title: op.role,
          role_name: op.role,
          drive_type: op.type,
          round_name: 'Application Submitted',
        },
      });
    }
  }

  return { ok: true, message: 'Application submitted successfully.' };
}
