import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Award,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Download,
  ExternalLink,
  Eye,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Pause,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { ConfirmModal, NotFoundPage, PdfPreviewModal, isSafeHttpPdfUrl } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import type {
  Achievement,
  Application,
  CandidatePipelineItem,
  HackathonRegistration,
  PlacementGuideline,
  StudentNotification,
  StudentRecord,
} from '@/types';
import {
  computeProfileCompletion,
  evaluateDriveForStudent,
  fetchMyHackathonRegistrations,
  fetchPublishedGuidelines,
  fetchStudentAchievements,
  fetchStudentApplications,
  fetchStudentEvents,
  fetchStudentHackathons,
  fetchStudentNotifications,
  fetchStudentOpportunities,
  fetchStudentPipeline,
  fetchStudentProfile,
  markStudentNotificationRead,
  registerForHackathon,
  respondStudentOffer,
  submitStudentApplication,
  updateStudentProfile,
  uploadSlotApplicationResume,
  uploadStudentResume,
  withdrawStudentApplication,
  type StudentEvent,
  type StudentHackathon,
  type StudentOpportunity,
} from './studentMockApi';
import './student-portal.css';

interface StudentWorkspaceContextValue {
  profile: StudentRecord | null;
  opportunities: StudentOpportunity[];
  applications: Application[];
  pipeline: CandidatePipelineItem[];
  events: StudentEvent[];
  notifications: StudentNotification[];
  hackathons: StudentHackathon[];
  hackathonRegs: HackathonRegistration[];
  achievements: Achievement[];
  guidelines: PlacementGuideline[];
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  setProfile: (next: StudentRecord) => void;
  markRead: (id: string) => Promise<void>;
}

const StudentContext = createContext<StudentWorkspaceContextValue | null>(null);

function useStudentWorkspace() {
  const ctx = useContext(StudentContext);
  if (!ctx) throw new Error('useStudentWorkspace must be used inside StudentPortalApp');
  return ctx;
}

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/opportunities', label: 'Opportunities & Hub', icon: BriefcaseBusiness },
  { to: '/calendar', label: 'Calendar & Alerts', icon: CalendarDays },
  { to: '/eligibility', label: 'Eligibility Checker', icon: ShieldCheck },
  { to: '/preparation', label: 'Guidelines & Prep', icon: BookOpen },
];

function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { branding } = useSystemConfig();
  const { profile, notifications } = useStudentWorkspace();
  const current =
    location.pathname === '/opportunities'
      ? 'Internships, Hackathons & Achievements'
      : nav.find((x) => x.to === location.pathname)?.label || 'Profile & Resume';

  const displayName = profile?.fullName || user?.fullName || 'Student';
  const branchText = profile?.branch || user?.department || 'Student Cohort';
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className="app-shell"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) setOpen(false);
      }}
    >
      {open && <div className="mobile-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <div className="brand">
          <div className="brand-mark" style={{ background: '#fff', padding: 2, overflow: 'hidden' }}>
            <img
              src={branding.logoUrl || '/connectx-logo.jpeg'}
              alt={branding.shortName || 'ConnectX'}
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10 }}
            />
          </div>
          <div>
            <strong>{branding.shortName || 'ConnectX'}</strong>
            <small>Student Portal</small>
          </div>
          <button
            type="button"
            className="icon-btn mobile-close"
            aria-label="Close navigation menu"
            onClick={() => setOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="student-chip">
          <div className="avatar">{initials}</div>
          <div>
            <b>{displayName}</b>
            <small>{branchText}</small>
          </div>
        </div>

        <div className="nav-label">PLACEMENT CENTER</div>
        <nav>
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              onClick={() => setOpen(false)}
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => (isActive ? 'active' : '')}
            >
              <Icon size={18} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="nav-label">YOUR ACCOUNT</div>
        <NavLink
          onClick={() => setOpen(false)}
          to="/profile"
          className={({ isActive }) => (isActive ? 'active' : '')}
        >
          <UserRound size={18} />
          <span>Profile &amp; resume</span>
        </NavLink>

        <div className="sidebar-footer">
          <div className="help-card">
            <CircleHelp size={18} />
            <div>
              <b>Placement Cell</b>
              <small>placements@universalai.in</small>
            </div>
          </div>
          <small>ConnectX Portal • Live</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn mobile-menu"
            aria-label="Open navigation menu"
            onClick={() => setOpen(true)}
          >
            <Menu size={20} />
          </button>
          <div>
            <span className="eyebrow">Universal AI University</span>
            <b className="crumb">/ {current}</b>
          </div>
          <div className="top-actions">
            <span className="status-dot">
              <span /> Live Portal
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Notifications"
              onClick={() => navigate('/calendar')}
            >
              <Bell size={19} />
              {unreadCount > 0 && <i>{unreadCount}</i>}
            </button>
            <NavLink to="/profile" className="top-profile">
              <div className="avatar small">{initials}</div>
              <span>{displayName.split(' ')[0]}</span>
              <ChevronRight size={16} />
            </NavLink>
            <button
              type="button"
              className="icon-btn"
              onClick={() => void logout()}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={17} />
            </button>
          </div>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}

function StudentButton({
  children,
  variant = '',
  onClick,
  type = 'button',
  form,
  disabled,
}: {
  children: ReactNode;
  variant?: string;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  form?: string;
  disabled?: boolean;
}) {
  return (
    <button type={type} form={form} disabled={disabled} className={`btn ${variant}`} onClick={onClick}>
      {children}
    </button>
  );
}

function PageHeader({
  action,
}: {
  kicker?: string;
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  if (!action) return null;
  return (
    <div className="page-header" style={{ justifyContent: 'flex-end', marginBottom: 14 }}>
      {action}
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  meta,
  tone,
}: {
  icon: typeof BriefcaseBusiness;
  label: string;
  value: string | number;
  meta: string;
  tone: string;
}) {
  return (
    <div className="stat-card">
      <div className={`stat-icon ${tone}`}>
        <Icon size={20} />
      </div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{meta}</small>
      </div>
    </div>
  );
}

function CompanyLogoBadge({ name, logoUrl }: { name: string; logoUrl?: string }) {
  const [failed, setFailed] = useState(false);
  const initial = (name || 'C').trim().slice(0, 1).toUpperCase() || 'C';
  return (
    <div className="company-logo">
      {logoUrl && !failed ? (
        <img src={logoUrl} alt={`${name} logo`} onError={() => setFailed(true)} />
      ) : (
        initial
      )}
    </div>
  );
}

function OpportunityCard({ opportunity: o }: { opportunity: StudentOpportunity }) {
  const { profile, applications, reload } = useStudentWorkspace();
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [slotPdf, setSlotPdf] = useState<File | null>(null);

  const existingApp = applications.find((a) => a.driveId === o.id && a.status !== 'withdrawn');
  const applied = Boolean(existingApp);

  const eligibility = profile
    ? evaluateDriveForStudent(o, {
        cgpa: profile.cgpa,
        activeBacklogs: profile.activeBacklogs,
        batch: profile.batch,
        department: profile.department || profile.branch,
        tenthPercent: profile.tenthPercent,
        twelfthPercent: profile.twelfthPercent,
        placementStatus: profile.placementStatus,
      })
    : { eligible: false, reasons: ['Loading profile...'] };

  const MAX_PDF_BYTES = 10 * 1024 * 1024;
  const handleSelectSlotPdf = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setIsError(true);
      setMessage('Only PDF (.pdf) resumes are accepted.');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setIsError(true);
      setMessage('Resume PDF exceeds the 10 MB size limit.');
      return;
    }
    setIsError(false);
    setMessage('');
    setSlotPdf(file);
  };

  const handleApply = async () => {
    if (!profile || applied) return;
    setSubmitting(true);
    setMessage('');
    setIsError(false);
    try {
      await submitStudentApplication(o, profile, slotPdf ?? undefined);
      setMessage(
        slotPdf
          ? 'Applied with your tailored slot PDF resume.'
          : 'Applied using your default profile PDF resume.'
      );
      setSlotPdf(null);
      await reload();
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : 'Could not submit application');
    } finally {
      setSubmitting(false);
    }
  };

  const studentSkillsLower = (profile?.skills ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const roleBlob = `${o.role} ${o.title} ${o.description ?? ''}`.toLowerCase();
  const matchedSkillsCount = studentSkillsLower.filter((sk) => roleBlob.includes(sk)).length;

  return (
    <div className="op-card">
      <CompanyLogoBadge name={o.company} logoUrl={o.companyLogoUrl} />
      <div className="op-main">
        <div className="op-title">
          <div>
            <b>{o.role}</b>
            <small>
              {o.company} • {o.title} • {o.location}
              {matchedSkillsCount > 0 ? ` • ${matchedSkillsCount} skill match${matchedSkillsCount > 1 ? 'es' : ''}` : ''}
            </small>
          </div>
          <span className={`tag ${eligibility.eligible ? 'green' : 'orange'}`}>
            {eligibility.eligible ? o.type : 'Check eligibility'}
          </span>
        </div>
        <p>{o.description || 'Campus placement opportunity published by the Placement Cell.'}</p>
        <div className="op-meta">
          <span>
            <ShieldCheck size={14} /> CGPA {o.minCgpa}+ • Backlogs ≤ {o.maxBacklogs}
          </span>
          <span>
            <Zap size={14} /> {o.mode}
          </span>
          <span>
            <CalendarDays size={14} /> Due {o.deadline}
          </span>
        </div>
        {o.stages.length > 0 && (
          <div className="tag-row" style={{ marginBottom: 10 }}>
            {o.stages.map((s, idx) => (
              <span className="tag" key={`${o.id}-st-${idx}`}>
                {idx + 1}. {s}
              </span>
            ))}
          </div>
        )}
        {!applied && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 10,
              marginBottom: 10,
              fontSize: 12,
              color: '#475569',
            }}
          >
            <label className="upload-link" style={{ position: 'static' }}>
              <FileText size={13} />
              {slotPdf ? `Tailored PDF: ${slotPdf.name}` : 'Upload Tailored Slot PDF (optional)'}
              <input type="file" accept=".pdf,application/pdf" onChange={handleSelectSlotPdf} />
            </label>
            {!slotPdf && (
              <span>
                {profile?.resumeUrl
                  ? 'If skipped, your Default Profile PDF will be used.'
                  : 'Tip: upload a Default PDF in Profile or attach one here.'}
              </span>
            )}
          </div>
        )}
        <div className="op-footer">
          <strong>{o.package}</strong>
          <StudentButton
            variant={applied ? 'muted' : ''}
            disabled={applied || submitting}
            onClick={() => void handleApply()}
          >
            {applied
              ? `Applied (${existingApp?.status.replace('_', ' ')})`
              : submitting
              ? 'Applying...'
              : 'Apply now'}
          </StudentButton>
        </div>
        {!eligibility.eligible && !applied && (
          <small style={{ color: '#1E3A8A', display: 'block', marginTop: 6 }}>
            Criteria note: {eligibility.reasons.join(' • ')}
          </small>
        )}
        {message && (
          <small style={{ color: isError ? '#b91c1c' : '#1D4ED8', display: 'block', marginTop: 6 }}>
            {message}
          </small>
        )}
      </div>
    </div>
  );
}

function Dashboard() {
  const { profile, opportunities, applications, pipeline, events, notifications, hackathons } =
    useStudentWorkspace();
  const navigate = useNavigate();

  const completion = computeProfileCompletion(profile);
  const firstName = (profile?.fullName || 'Student').split(' ')[0];
  const eligibleCount = profile
    ? opportunities.filter(
        (o) =>
          evaluateDriveForStudent(o, {
            cgpa: profile.cgpa,
            activeBacklogs: profile.activeBacklogs,
            batch: profile.batch,
            department: profile.department || profile.branch,
            tenthPercent: profile.tenthPercent,
            twelfthPercent: profile.twelfthPercent,
            placementStatus: profile.placementStatus,
          }).eligible
      ).length
    : 0;

  return (
    <>
      <PageHeader
        kicker="STUDENT DASHBOARD"
        title={`Welcome, ${firstName}`}
        description="Live placement slots, round progression, and campus schedule."
        action={
          <StudentButton onClick={() => navigate('/profile')}>
            <UserRound size={16} /> Manage profile
          </StudentButton>
        }
      />

      <div className="banner">
        <div className="banner-icon">
          <Sparkles size={22} />
        </div>
        <div>
          <b>
            {completion >= 90
              ? 'Your placement profile is complete'
              : `Profile completion: ${completion}%`}
          </b>
          <p>
            Verification status: <b>{profile?.verificationStatus ?? 'pending'}</b>
            {profile?.verificationStatus === 'pending' ? ' (awaiting Admin approval)' : ''} • Placement status:{' '}
            <b>{(profile?.placementStatus ?? 'unplaced').replace('_', ' ')}</b>
          </p>
        </div>
        <div className="progress-wrap">
          <strong>{completion}%</strong>
          <div className="progress">
            <span style={{ width: `${completion}%` }} />
          </div>
          <small>Profile readiness</small>
        </div>
      </div>

      <section className="stats-grid">
        <Stat
          icon={BriefcaseBusiness}
          label="My Applications"
          value={applications.filter((a) => a.status !== 'withdrawn').length}
          meta={`${pipeline.length} in active rounds`}
          tone="blue"
        />
        <Stat
          icon={CheckCircle2}
          label="Eligible Slots"
          value={eligibleCount}
          meta={`Out of ${opportunities.length} open drives`}
          tone="green"
        />
        <Stat
          icon={CalendarDays}
          label="Scheduled Events"
          value={events.length}
          meta="Tests, interviews & talks"
          tone="purple"
        />
        <Stat
          icon={Zap}
          label="Open Hackathons"
          value={hackathons.filter((h) => h.status !== 'completed').length}
          meta="Campus & partner sprints"
          tone="orange"
        />
      </section>

      <div className="dashboard-grid">
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Upcoming schedule</h2>
              <p>Live events from the Placement Cell.</p>
            </div>
            <NavLink to="/calendar" className="text-link">
              View calendar <ChevronRight size={15} />
            </NavLink>
          </div>
          {events.length === 0 ? (
            <Empty title="No events scheduled" text="Scheduled drives and workshops will appear here." />
          ) : (
            events.slice(0, 4).map((e) => (
              <div
                className="event-row"
                key={e.id}
                role="button"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => navigate('/calendar')}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') navigate('/calendar');
                }}
              >
                <div className={`date-box ${e.color}`}>
                  <b>{new Date(e.date).toLocaleDateString('en-IN', { day: '2-digit' })}</b>
                  <small>{new Date(e.date).toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()}</small>
                </div>
                <div>
                  <b>{e.title}</b>
                  <small>
                    {e.kind} • {e.time} • {e.locationOrLink}
                  </small>
                </div>
                <ChevronRight size={17} />
              </div>
            ))
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h2>Recent notifications</h2>
              <p>Real-time updates on your applications and rounds.</p>
            </div>
            <NavLink to="/calendar" className="text-link">
              See all <ChevronRight size={15} />
            </NavLink>
          </div>
          {notifications.length === 0 ? (
            <Empty title="No notifications yet" text="Application and round updates will appear here." />
          ) : (
            notifications.slice(0, 4).map((n) => (
              <div className="notice-row" key={n.id}>
                <span className={`notice-dot ${!n.isRead ? 'unread' : ''}`} />
                <div>
                  <b>{n.title}</b>
                  <small>
                    {new Date(n.createdAt).toLocaleDateString('en-IN')} • {n.category}
                  </small>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="section-title">
        <div>
          <h2>Open company slots</h2>
          <p>Live placement and internship drives.</p>
        </div>
        <NavLink to="/opportunities" className="text-link">
          Explore all <ChevronRight size={15} />
        </NavLink>
      </div>
      {opportunities.length === 0 ? (
        <Empty title="No open placement drives yet" text="Check back once the Placement Cell opens new slots." />
      ) : (
        <div className="opportunity-grid">
          {opportunities.slice(0, 4).map((o) => (
            <OpportunityCard key={o.id} opportunity={o} />
          ))}
        </div>
      )}
    </>
  );
}

function Opportunities() {
  const { opportunities, applications, pipeline, hackathons, achievements, reload } = useStudentWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSwitch = searchParams.get('tab');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('Internships');
  const [achCategory, setAchCategory] = useState('All');
  const [tab, setTab] = useState<'browse' | 'mine'>('browse');
  const [catalogSwitch, setCatalogSwitch] = useState<'internships' | 'hackathons' | 'achievements'>(
    initialSwitch === 'hackathons' || initialSwitch === 'achievements' ? initialSwitch : 'internships'
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const [previewPdf, setPreviewPdf] = useState<{ title: string; fileName?: string; url: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'withdraw'; id: string; company: string }
    | { kind: 'decline'; id: string; company: string }
    | null
  >(null);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'hackathons' || t === 'achievements' || t === 'internships') {
      setCatalogSwitch(t);
    }
  }, [searchParams]);

  const switchSection = (next: 'internships' | 'hackathons' | 'achievements') => {
    setCatalogSwitch(next);
    setSearchParams({ tab: next }, { replace: true });
  };

  const internshipOpportunities = opportunities.filter(
    (o) => o.type === 'Internship' || o.type === 'PPO + Intern'
  );

  const filteredOpportunities = opportunities.filter((o) => {
    const matchSearch = (o.role + o.company + o.title).toLowerCase().includes(query.toLowerCase());
    if (!matchSearch) return false;
    if (type === 'Internships') return o.type === 'Internship' || o.type === 'PPO + Intern';
    if (type === 'Full-time') return o.type === 'Full-time';
    return true;
  });

  const filteredHackathons = hackathons.filter((h) =>
    (h.title + h.org + h.tags.join(' ') + h.description).toLowerCase().includes(query.toLowerCase())
  );

  const achievementCategories = ['All', ...Array.from(new Set(achievements.map((a) => a.category).filter(Boolean)))];
  const filteredAchievements = achievements.filter((a) => {
    const matchText = (a.title + a.studentName + a.studentRollNumber + a.description + a.badgeLabel)
      .toLowerCase()
      .includes(query.toLowerCase());
    return matchText && (achCategory === 'All' || a.category === achCategory);
  });

  const handleWithdraw = async (appId: string) => {
    setBusyId(appId);
    setFeedback('');
    setFeedbackIsError(false);
    try {
      await withdrawStudentApplication(appId);
      setFeedback('Application withdrawn.');
      await reload();
    } catch (err) {
      setFeedbackIsError(true);
      setFeedback(err instanceof Error ? err.message : 'Unable to withdraw application');
    } finally {
      setBusyId(null);
      setConfirmAction(null);
    }
  };

  const handleOfferResponse = async (pipelineId: string, action: 'offer_accepted' | 'offer_declined') => {
    setBusyId(pipelineId);
    setFeedback('');
    setFeedbackIsError(false);
    try {
      await respondStudentOffer(pipelineId, action);
      setFeedback(action === 'offer_accepted' ? 'Offer accepted!' : 'Offer declined.');
      await reload();
    } catch (err) {
      setFeedbackIsError(true);
      setFeedback(err instanceof Error ? err.message : 'Unable to submit offer response');
    } finally {
      setBusyId(null);
      setConfirmAction(null);
    }
  };

  return (
    <>
      <PageHeader
        kicker="PLACEMENT CENTER"
        title="Opportunities & Hub"
        description=""
        action={
          <div className="segmented">
            <button
              type="button"
              className={tab === 'browse' ? 'selected' : ''}
              onClick={() => setTab('browse')}
            >
              Opportunities Feed ({opportunities.length + hackathons.length + achievements.length})
            </button>
            <button
              type="button"
              className={tab === 'mine' ? 'selected' : ''}
              onClick={() => setTab('mine')}
            >
              My Applications ({applications.length})
            </button>
          </div>
        }
      />

      {feedback && (
        <div
          className={`toast ${feedbackIsError ? 'error' : ''}`}
          style={{ position: 'static', marginBottom: 14 }}
        >
          <CheckCircle2 size={16} /> {feedback}
        </div>
      )}

      {tab === 'browse' ? (
        <>
          <div
            className="card"
            style={{
              padding: '10px 14px',
              marginBottom: 14,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div className="segmented" role="group" aria-label="Switch between Internships, Hackathons, and Achievements">
              <button
                type="button"
                className={catalogSwitch === 'internships' ? 'selected' : ''}
                onClick={() => switchSection('internships')}
              >
                Internship Opportunities ({internshipOpportunities.length})
              </button>
              <button
                type="button"
                className={catalogSwitch === 'hackathons' ? 'selected' : ''}
                onClick={() => switchSection('hackathons')}
              >
                Hackathons ({hackathons.length})
              </button>
              <button
                type="button"
                className={catalogSwitch === 'achievements' ? 'selected' : ''}
                onClick={() => switchSection('achievements')}
              >
                Achievements ({achievements.length})
              </button>
            </div>
            <span style={{ fontSize: 12, color: '#64748B' }}>
              {catalogSwitch === 'internships'
                ? 'Active internship & placement slots'
                : catalogSwitch === 'hackathons'
                ? 'Active sprints (auto-close on end date)'
                : 'Permanent campus & student achievements'}
            </span>
          </div>

          <div className="filterbar">
            <div className="searchbox">
              <Search size={18} />
              <input
                placeholder={
                  catalogSwitch === 'hackathons'
                    ? 'Search hackathons, organizers, or tracks'
                    : catalogSwitch === 'achievements'
                    ? 'Search achievements by student, title, or batch'
                    : 'Search roles, companies, or slots'
                }
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {catalogSwitch === 'internships' && (
              <select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="Internships">Internships &amp; PPO</option>
                <option value="All">All Slots (incl. Full-Time)</option>
                <option value="Full-time">Full-time Only</option>
              </select>
            )}
            {catalogSwitch === 'achievements' && (
              <select value={achCategory} onChange={(e) => setAchCategory(e.target.value)}>
                {achievementCategories.map((cat) => (
                  <option key={cat}>{cat}</option>
                ))}
              </select>
            )}
          </div>

          {catalogSwitch === 'hackathons' ? (
            <>
              <div className="results-line">
                <span>{filteredHackathons.length} active hackathons</span>
              </div>
              <HackathonCardsGrid list={filteredHackathons} />
            </>
          ) : catalogSwitch === 'achievements' ? (
            <AchievementsCarousel list={filteredAchievements} />
          ) : (
            <>
              <div className="results-line">
                <span>{filteredOpportunities.length} matching placement/internship slots</span>
              </div>
              <div className="list-stack">
                {filteredOpportunities.map((o) => (
                  <OpportunityCard key={o.id} opportunity={o} />
                ))}
                {!filteredOpportunities.length && (
                  <Empty
                    title="No matching slots"
                    text="Try switching the filter to All Slots or explore Hackathons and Achievements above."
                  />
                )}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="list-stack">
          {applications.length === 0 ? (
            <Empty title="No applications yet" text="Apply to an open slot to start tracking your rounds." />
          ) : (
            applications.map((app) => {
              const pipe = pipeline.find((p) => p.applicationId === app.id);
              const canWithdraw = ['applied', 'eligible', 'ineligible'].includes(app.status);
              const canRespondOffer = pipe?.overallStatus === 'offer_released';
              return (
                <div className="card" key={app.id} style={{ padding: 18 }}>
                  <div className="op-title">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <CompanyLogoBadge name={app.companyName} logoUrl={app.companyLogoUrl} />
                      <div>
                        <b>
                          {app.companyName} — {app.driveTitle}
                        </b>
                        <small>
                          Applied {new Date(app.appliedAt).toLocaleDateString('en-IN')} • Current Round:{' '}
                          <b>{pipe?.currentStageName || app.currentRound}</b>
                        </small>
                      </div>
                    </div>
                    <span className="tag green">{(pipe?.stageStatus || app.status).replace(/_/g, ' ')}</span>
                  </div>
                  {app.eligibilityFailReason && (
                    <p style={{ color: '#1E3A8A', fontSize: 13, marginTop: 6 }}>
                      Eligibility note: {app.eligibilityFailReason}
                    </p>
                  )}
                  {pipe?.stageHistory && pipe.stageHistory.length > 0 && (
                    <div className="tag-row" style={{ marginTop: 10 }}>
                      {pipe.stageHistory.map((h) => (
                        <span className="tag" key={h.historyId}>
                          {h.stageName}: {h.status.replace(/_/g, ' ')}
                          {h.score !== undefined ? ` (${h.score}/100)` : ''}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="op-footer" style={{ marginTop: 12, flexWrap: 'wrap', gap: 10 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                      <small>
                        {pipe?.offerCtcLpa ? `Offer CTC: ${pipe.offerCtcLpa} LPA` : `CGPA submitted: ${app.studentCgpa}`}
                      </small>
                      {isSafeHttpPdfUrl(app.resumeVersionUrl) ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewPdf({
                                title: `${app.companyName} — Resume`,
                                fileName:
                                  app.resumeSource === 'slot_custom'
                                    ? `${app.companyName}_custom_resume.pdf`
                                    : 'default_profile_resume.pdf',
                                url: app.resumeVersionUrl!,
                              })
                            }
                            className="text-link"
                            style={{ fontSize: 12, background: 'none', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          >
                            <Eye size={13} />
                            {app.resumeSource === 'slot_custom'
                              ? 'Preview Custom Slot PDF'
                              : 'Preview Default Profile PDF'}
                          </button>
                          <a
                            href={app.resumeVersionUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-link"
                            style={{ fontSize: 11.5 }}
                          >
                            Open Tab
                          </a>
                        </div>
                      ) : (
                        <small style={{ color: '#475569' }}>No PDF linked yet</small>
                      )}
                      {app.status !== 'withdrawn' && (
                        <label className="upload-link" style={{ fontSize: 11, padding: '4px 9px' }}>
                          {busyId === `res-${app.id}` ? 'Uploading...' : 'Upload Slot PDF'}
                          <input
                            type="file"
                            accept=".pdf,application/pdf"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
                                setFeedbackIsError(true);
                                setFeedback('Only PDF (.pdf) resumes are allowed.');
                                return;
                              }
                              if (file.size > 10 * 1024 * 1024) {
                                setFeedbackIsError(true);
                                setFeedback('Slot PDF resume exceeds the 10 MB size limit.');
                                return;
                              }
                              setBusyId(`res-${app.id}`);
                              setFeedbackIsError(false);
                              void uploadSlotApplicationResume(app.id, file)
                                .then(() => {
                                  setFeedback('Slot-specific PDF resume updated.');
                                  return reload();
                                })
                                .catch((err) => {
                                  setFeedbackIsError(true);
                                  setFeedback(err instanceof Error ? err.message : 'Failed to upload slot PDF');
                                })
                                .finally(() => setBusyId(null));
                            }}
                          />
                        </label>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {canWithdraw && (
                        <StudentButton
                          variant="outline"
                          disabled={busyId === app.id}
                          onClick={() =>
                            setConfirmAction({ kind: 'withdraw', id: app.id, company: app.companyName })
                          }
                        >
                          Withdraw
                        </StudentButton>
                      )}
                      {canRespondOffer && pipe && (
                        <>
                          <StudentButton
                            disabled={busyId === pipe.id}
                            onClick={() => void handleOfferResponse(pipe.id, 'offer_accepted')}
                          >
                            Accept Offer
                          </StudentButton>
                          <StudentButton
                            variant="outline"
                            disabled={busyId === pipe.id}
                            onClick={() =>
                              setConfirmAction({ kind: 'decline', id: pipe.id, company: app.companyName })
                            }
                          >
                            Decline
                          </StudentButton>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      <PdfPreviewModal
        open={Boolean(previewPdf)}
        onClose={() => setPreviewPdf(null)}
        title={previewPdf?.title || 'Resume PDF'}
        fileName={previewPdf?.fileName}
        url={previewPdf?.url}
      />

      <ConfirmModal
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        loading={Boolean(confirmAction && busyId === confirmAction.id)}
        title={confirmAction?.kind === 'withdraw' ? 'Withdraw Application' : 'Decline Placement Offer'}
        message={
          confirmAction?.kind === 'withdraw'
            ? `Are you sure you want to withdraw your application for ${confirmAction.company}?`
            : `Are you sure you want to decline the offer from ${confirmAction?.company ?? ''}? This cannot be undone.`
        }
        confirmLabel={confirmAction?.kind === 'withdraw' ? 'Withdraw' : 'Decline Offer'}
        onConfirm={() => {
          if (!confirmAction) return;
          if (confirmAction.kind === 'withdraw') return handleWithdraw(confirmAction.id);
          return handleOfferResponse(confirmAction.id, 'offer_declined');
        }}
      />
    </>
  );
}

function Calendar() {
  const { events, notifications, markRead } = useStudentWorkspace();
  const [view, setView] = useState<'Month' | 'List'>('Month');
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const monthLabel = useMemo(
    () => new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    [cursor]
  );

  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const firstDayOffset = (new Date(cursor.year, cursor.month, 1).getDay() + 6) % 7; // Mon=0

  const prevMonth = () =>
    setCursor((c) => (c.month === 0 ? { year: c.year - 1, month: 11 } : { year: c.year, month: c.month - 1 }));
  const nextMonth = () =>
    setCursor((c) => (c.month === 11 ? { year: c.year + 1, month: 0 } : { year: c.year, month: c.month + 1 }));

  return (
    <>
      <PageHeader
        kicker="STAY ORGANIZED"
        title="Calendar & notifications"
        description="Live interview schedules, pre-placement talks, and placement alerts."
        action={
          <div className="segmented">
            {(['Month', 'List'] as const).map((x) => (
              <button
                type="button"
                className={view === x ? 'selected' : ''}
                onClick={() => setView(x)}
                key={x}
              >
                {x}
              </button>
            ))}
          </div>
        }
      />
      <div className="calendar-layout">
        <div className="card calendar-card">
          <div className="calendar-head">
            <div>
              <h2>{monthLabel}</h2>
              <p>
                {view} view • {events.length} total scheduled events
              </p>
            </div>
            <div className="calendar-arrows">
              <button type="button" onClick={prevMonth} aria-label="Previous month">
                ‹
              </button>
              <button type="button" onClick={nextMonth} aria-label="Next month">
                ›
              </button>
            </div>
          </div>
          {view === 'Month' ? (
            <>
              <div className="weekdays">
                {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </div>
              <div className="calendar-grid">
                {Array.from({ length: firstDayOffset }).map((_, idx) => (
                  <div key={`pad-${idx}`} className="calendar-day muted" />
                ))}
                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                  const iso = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}-${String(day).padStart(
                    2,
                    '0'
                  )}`;
                  const dayEvents = events.filter((e) => e.date === iso);
                  return (
                    <div
                      key={iso}
                      className={`calendar-day ${dayEvents.length > 0 ? 'has-event' : ''}`}
                      title={dayEvents.map((ev) => `${ev.time} ${ev.title}`).join(' | ')}
                    >
                      <span>{day}</span>
                      {dayEvents.length > 0 && (
                        <div style={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
                          {dayEvents.slice(0, 3).map((ev) => (
                            <i key={ev.id} className={ev.color} />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="week-view">
              {events.length === 0 ? (
                <Empty title="No scheduled events" text="Upcoming tests and interviews will show up here." />
              ) : (
                events.map((e) => (
                  <div className="week-event" key={e.id}>
                    <b>{new Date(e.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</b>
                    <span className={e.color}>{e.title}</span>
                    <small>
                      {e.time} • {e.locationOrLink}
                    </small>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <div className="card notification-card">
          <div className="card-head">
            <div>
              <h2>Notifications</h2>
              <p>Live automated updates</p>
            </div>
            <span className="unread-label">{notifications.filter((x) => !x.isRead).length} unread</span>
          </div>
          {notifications.length === 0 ? (
            <Empty title="No notifications" text="You're all caught up." />
          ) : (
            notifications.map((n) => (
              <button
                type="button"
                className={`notification ${!n.isRead ? 'new' : ''}`}
                key={n.id}
                onClick={() => void markRead(n.id)}
              >
                <div className="notification-icon opportunity">
                  <Bell size={16} />
                </div>
                <div>
                  <b>{n.title}</b>
                  <p>{n.message}</p>
                  <small>
                    {new Date(n.createdAt).toLocaleString('en-IN')} • {n.category}
                  </small>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </>
  );
}

function AchievementsCarousel({ list }: { list: Achievement[] }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<Achievement | null>(null);

  useEffect(() => {
    if (activeIdx >= list.length && list.length > 0) {
      setActiveIdx(0);
    }
  }, [activeIdx, list.length]);

  useEffect(() => {
    if (list.length <= 1 || paused || selected) return;
    const id = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % list.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [list.length, paused, selected]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  if (list.length === 0) {
    return (
      <Empty
        title="No achievements published yet"
        text="Placement honors and competition wins added in Admin Settings appear here permanently."
      />
    );
  }

  const current = list[activeIdx % list.length];

  return (
    <>
      <div
        className="ach-showcase-stage"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div className="ach-stage-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="tag green">
              <Award size={13} /> {current.badgeLabel || current.category}
            </span>
            {current.batch && <span className="tag">{current.batch}</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#64748B' }}>
              {(activeIdx % list.length) + 1} / {list.length}
            </span>
            {list.length > 1 && (
              <button
                type="button"
                className="ach-icon-ctrl"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Resume rotation' : 'Pause rotation'}
                title={paused ? 'Resume rotation' : 'Pause rotation'}
              >
                {paused ? <Play size={14} /> : <Pause size={14} />}
              </button>
            )}
          </div>
        </div>

        <div className="ach-image-frame-wrap">
          {list.length > 1 && (
            <button
              type="button"
              className="ach-nav-arrow left"
              onClick={() => setActiveIdx((prev) => (prev - 1 + list.length) % list.length)}
              aria-label="Previous achievement"
            >
              <ChevronLeft size={18} />
            </button>
          )}

          <button
            type="button"
            className="ach-image-btn"
            onClick={() => setSelected(current)}
            aria-label={`Inspect achievement: ${current.title}`}
          >
            {current.imageUrl ? (
              <img src={current.imageUrl} alt={current.title} className="ach-image-el" />
            ) : (
              <div className="ach-image-fallback">
                <Award size={44} />
                <strong>{current.title}</strong>
                <span>{current.studentName || 'Universal AI University'}</span>
              </div>
            )}
            <span className="ach-click-hint">Click image for full details</span>
          </button>

          {list.length > 1 && (
            <button
              type="button"
              className="ach-nav-arrow right"
              onClick={() => setActiveIdx((prev) => (prev + 1) % list.length)}
              aria-label="Next achievement"
            >
              <ChevronRight size={18} />
            </button>
          )}
        </div>

        <div className="ach-caption-bar">
          <div className="ach-caption-meta">
            <div>
              <h3>{current.title}</h3>
              {(current.studentName || current.studentRollNumber) && (
                <span className="ach-student-line">
                  {current.studentName}
                  {current.studentRollNumber ? ` • ${current.studentRollNumber}` : ''}
                </span>
              )}
            </div>
            <small>{new Date(current.awardedDate).toLocaleDateString('en-IN')}</small>
          </div>
          {current.description && <p className="ach-short-desc">{current.description}</p>}
          {list.length > 1 && (
            <div className="ach-dots" role="tablist" aria-label="Achievement slides">
              {list.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeIdx % list.length}
                  aria-label={item.title}
                  className={idx === activeIdx % list.length ? 'active' : ''}
                  onClick={() => setActiveIdx(idx)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {selected && (
        <div
          className="ach-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ach-modal-title"
          onClick={() => setSelected(null)}
        >
          <div className="ach-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="ach-modal-top">
              <span className="tag green">
                <Award size={13} /> {selected.badgeLabel || selected.category}
              </span>
              <button
                type="button"
                className="ach-icon-ctrl"
                onClick={() => setSelected(null)}
                aria-label="Close achievement details"
              >
                <X size={16} />
              </button>
            </div>
            {selected.imageUrl && (
              <div className="ach-modal-img-wrap">
                <img src={selected.imageUrl} alt={selected.title} />
              </div>
            )}
            <h2 id="ach-modal-title">{selected.title}</h2>
            <div className="ach-modal-sub">
              <span>
                <b>{selected.studentName || 'Campus Honor'}</b>
                {selected.studentRollNumber ? ` (${selected.studentRollNumber})` : ''}
                {selected.batch ? ` • ${selected.batch}` : ''}
              </span>
              <span>Awarded {new Date(selected.awardedDate).toLocaleDateString('en-IN')}</span>
            </div>
            <p>{selected.description || 'Recognized for excellence by the ConnectX Placement Cell.'}</p>
          </div>
        </div>
      )}
    </>
  );
}

function HackathonCardsGrid({ list }: { list: StudentHackathon[] }) {
  const { hackathonRegs, profile, reload } = useStudentWorkspace();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [teamDrafts, setTeamDrafts] = useState<Record<string, string>>({});
  const [trackDrafts, setTrackDrafts] = useState<Record<string, string>>({});

  const handleRegister = async (h: StudentHackathon) => {
    setBusyId(h.id);
    setMessage('');
    setIsError(false);
    try {
      const teamName = (teamDrafts[h.id] || '').trim() || `${(profile?.fullName || 'Team').split(' ')[0]}'s Team`;
      const selectedTrack = trackDrafts[h.id] || h.tags[0] || undefined;
      await registerForHackathon(h.id, teamName, selectedTrack);
      setMessage(`Registered team "${teamName}" for ${h.title}!`);
      await reload();
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      {message && (
        <div className={`toast ${isError ? 'error' : ''}`} style={{ position: 'static', marginBottom: 14 }}>
          <CheckCircle2 size={16} /> {message}
        </div>
      )}
      {list.length === 0 ? (
        <Empty title="No hackathons available" text="Hackathons published by the Placement Cell will appear here." />
      ) : (
        <div className="hack-grid">
          {list.map((h) => {
            const isRegistered = hackathonRegs.some((r) => r.hackathonId === h.id);
            const isCompleted = h.status === 'completed';
            const windowLabel = h.endDate
              ? `${h.date}${h.startTime ? ` ${h.startTime}` : ''} → ${h.endDate}${h.endTime ? ` ${h.endTime}` : ''}`
              : h.date;
            return (
              <div className="hack-card" key={h.id}>
                <div className={`hack-banner ${isCompleted ? 'done' : ''} ${h.imageUrl ? 'has-img' : ''}`}>
                  {h.imageUrl && <img src={h.imageUrl} alt={h.title} className="hack-banner-img" />}
                  <span className="tag light" style={{ position: 'relative', zIndex: 1 }}>
                    {h.status}
                  </span>
                  {!h.imageUrl && <Zap size={42} />}
                </div>
                <div className="hack-body">
                  <div className="hack-org">{h.org}</div>
                  <h2>{h.title}</h2>
                  <p>{h.description}</p>
                  <div className="hack-details">
                    <span>
                      <CalendarDays size={15} /> {windowLabel}
                    </span>
                    <span>
                      <Users size={15} /> {h.mode}
                    </span>
                    <span>
                      <ShieldCheck size={15} /> {h.eligibility} • Prize: {h.prizePool}
                    </span>
                  </div>
                  <div className="tag-row">
                    {h.tags.map((t, tIdx) => (
                      <span className="tag" key={`${h.id}-tag-${tIdx}`}>
                        {t}
                      </span>
                    ))}
                  </div>
                  {!isCompleted && !isRegistered && (
                    <>
                      <input
                        placeholder="Team name (optional)"
                        value={teamDrafts[h.id] ?? ''}
                        onChange={(e) => setTeamDrafts((prev) => ({ ...prev, [h.id]: e.target.value }))}
                        style={{
                          width: '100%',
                          marginTop: 10,
                          padding: '8px 10px',
                          borderRadius: 7,
                          border: '1px solid #d5e2ee',
                          fontSize: 12,
                        }}
                      />
                      {h.tags.length > 0 && (
                        <select
                          value={trackDrafts[h.id] ?? h.tags[0]}
                          onChange={(e) => setTrackDrafts((prev) => ({ ...prev, [h.id]: e.target.value }))}
                          aria-label={`Select track for ${h.title}`}
                          style={{
                            width: '100%',
                            marginTop: 6,
                            padding: '7px 36px 7px 10px',
                            borderRadius: 7,
                            border: '1px solid #d5e2ee',
                            fontSize: 12,
                            backgroundColor: '#fff',
                          }}
                        >
                          {h.tags.map((t, tIdx) => (
                            <option key={`${h.id}-opt-${tIdx}`} value={t}>
                              Track: {t}
                            </option>
                          ))}
                        </select>
                      )}
                    </>
                  )}
                  <div className="hack-footer">
                    <small>
                      Register by <b>{h.deadline}</b>
                    </small>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {h.externalLink && /^https?:\/\//i.test(h.externalLink) && (
                        <a
                          href={h.externalLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn muted"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        >
                          <ExternalLink size={13} /> Form / Link
                        </a>
                      )}
                      <StudentButton
                        variant={isCompleted || isRegistered ? 'muted' : ''}
                        disabled={isCompleted || isRegistered || busyId === h.id}
                        onClick={() => void handleRegister(h)}
                      >
                        {isCompleted
                          ? 'Completed'
                          : isRegistered
                          ? 'Registered'
                          : busyId === h.id
                          ? 'Registering...'
                          : 'Register now'}
                      </StudentButton>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function Eligibility() {
  const { profile, opportunities } = useStudentWorkspace();
  const { batches } = useSystemConfig();
  const navigate = useNavigate();
  const [cgpa, setCgpa] = useState(profile?.cgpa ?? 0);
  const [batch, setBatch] = useState<string>(profile?.batch ?? batches[0] ?? '1st Year');
  const [backlogs, setBacklogs] = useState(profile?.activeBacklogs ?? 0);
  const [tenth, setTenth] = useState(profile?.tenthPercent ?? 0);
  const [twelfth, setTwelfth] = useState(profile?.twelfthPercent ?? 0);

  useEffect(() => {
    if (profile) {
      setCgpa(profile.cgpa);
      setBatch(profile.batch);
      setBacklogs(profile.activeBacklogs);
      setTenth(profile.tenthPercent);
      setTwelfth(profile.twelfthPercent);
    }
  }, [profile]);

  const evaluated = opportunities.map((o) => ({
    opportunity: o,
    ...evaluateDriveForStudent(o, {
      cgpa,
      activeBacklogs: backlogs,
      batch,
      department: profile?.department || profile?.branch,
      tenthPercent: tenth,
      twelfthPercent: twelfth,
      placementStatus: profile?.placementStatus,
    }),
  }));

  const eligibleCount = evaluated.filter((e) => e.eligible).length;
  const anyEligible = eligibleCount > 0;

  return (
    <>
      <PageHeader
        kicker="KNOW YOUR FIT"
        title="Eligibility checker"
        description="Dynamically evaluated against every live company slot criteria."
        action={
          <StudentButton onClick={() => navigate('/opportunities')}>
            <BriefcaseBusiness size={16} /> View open slots
          </StudentButton>
        }
      />
      <div className="eligibility-layout">
        <div className="card form-card">
          <div className="card-head">
            <div>
              <h2>Simulation inputs</h2>
              <p>Pre-filled from your verified student record.</p>
            </div>
            <span className="verified">
              <CheckCircle2 size={15} /> {profile?.verificationStatus ?? 'pending'}
            </span>
          </div>
          <label>
            Current CGPA
            <input
              type="number"
              min="0"
              max="10"
              step="0.01"
              value={cgpa}
              onChange={(e) => setCgpa(Number(e.target.value))}
            />
          </label>
          <label>
            Academic batch
            <select value={batch} onChange={(e) => setBatch(e.target.value)}>
              {batch && !batches.includes(batch) && <option value={batch}>{batch}</option>}
              {batches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
          <label>
            Active backlogs
            <input
              type="number"
              min="0"
              value={backlogs}
              onChange={(e) => setBacklogs(Number(e.target.value))}
            />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label>
              10th %
              <input
                type="number"
                min="0"
                max="100"
                value={tenth}
                onChange={(e) => setTenth(Number(e.target.value))}
              />
            </label>
            <label>
              12th %
              <input
                type="number"
                min="0"
                max="100"
                value={twelfth}
                onChange={(e) => setTwelfth(Number(e.target.value))}
              />
            </label>
          </div>
        </div>

        <div className={`card result-card ${anyEligible ? 'eligible' : 'not-eligible'}`}>
          <div className="result-icon">{anyEligible ? <CheckCircle2 size={29} /> : <CircleHelp size={29} />}</div>
          <span className="kicker">LIVE MATCH SUMMARY</span>
          <h2>
            Eligible for {eligibleCount} of {opportunities.length} active slots
          </h2>
          <p>
            {opportunities.length === 0
              ? 'No open company slots have been published yet.'
              : anyEligible
              ? 'Your academic metrics satisfy the criteria for the slots highlighted below.'
              : 'Adjust inputs or improve academic metrics to unlock active slots.'}
          </p>
        </div>
      </div>

      <div className="card drive-table">
        <div className="card-head">
          <div>
            <h2>Live slot criteria breakdown</h2>
            <p>Evaluated directly against each drive's CGPA, backlog, percentage, and batch rules.</p>
          </div>
        </div>
        {evaluated.length === 0 ? (
          <Empty title="No active drives" text="Published company slots will appear here." />
        ) : (
          evaluated.map(({ opportunity: o, eligible, reasons }) => (
            <div className="drive-row" key={o.id}>
              <CompanyLogoBadge name={o.company} logoUrl={o.companyLogoUrl} />
              <div>
                <b>
                  {o.role} — {o.company}
                </b>
                <small>
                  Min CGPA {o.minCgpa} • Max Backlogs {o.maxBacklogs} • Batches {o.allowedBatches.join(', ')}
                  {!eligible && reasons.length > 0 ? ` • Missing: ${reasons.join(', ')}` : ''}
                </small>
              </div>
              <span className={`tag ${eligible ? 'green' : 'orange'}`}>
                {eligible ? 'Eligible' : 'Not Eligible'}
              </span>
            </div>
          ))
        )}
      </div>
    </>
  );
}

function Profile() {
  const { profile, setProfile, reload } = useStudentWorkspace();
  const { studentProfileFields } = useSystemConfig();
  const [form, setForm] = useState<StudentRecord | null>(profile);
  const [skillsInput, setSkillsInput] = useState(profile?.skills.join(', ') ?? '');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewResumeOpen, setPreviewResumeOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    if (!statusMsg) return;
    const t = setTimeout(() => setStatusMsg(''), 3500);
    return () => clearTimeout(t);
  }, [statusMsg]);

  useEffect(() => {
    if (profile) {
      setForm(profile);
      setSkillsInput(profile.skills.join(', '));
      const initialCustom: Record<string, string> = {};
      for (const f of studentProfileFields) {
        if (f.key === 'githubUrl') initialCustom[f.key] = profile.githubUrl || '';
        else if (f.key === 'linkedinUrl') initialCustom[f.key] = profile.linkedinUrl || '';
        else initialCustom[f.key] = String(profile.customFields?.[f.key] ?? '');
      }
      setCustomValues(initialCustom);
    }
  }, [profile, studentProfileFields]);

  const enabledFieldsBySection = useMemo(() => {
    const map = new Map<string, typeof studentProfileFields>();
    for (const f of studentProfileFields.filter((item) => item.enabled)) {
      const sec = f.section || 'Coding & Developer Profiles';
      const arr = map.get(sec) ?? [];
      arr.push(f);
      map.set(sec, arr);
    }
    return Array.from(map.entries());
  }, [studentProfileFields]);

  if (!form) {
    return <Empty title="Loading profile..." text="Fetching your student record from Supabase." />;
  }

  const initials = form.fullName
    .split(/\s+/)
    .filter(Boolean)
    .map((x) => x[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const completion = computeProfileCompletion(form);

  const handleField = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setForm((prev) =>
      prev
        ? {
            ...prev,
            [name]:
              name === 'cgpa' ||
              name === 'activeBacklogs' ||
              name === 'tenthPercent' ||
              name === 'twelfthPercent' ||
              name === 'projectsCount' ||
              name === 'certificationsCount'
                ? Number(value)
                : value,
          }
        : prev
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setStatusMsg('');
    try {
      const { githubUrl, linkedinUrl, ...extraCustom } = customValues;
      const updated = await updateStudentProfile({
        fullName: form.fullName,
        phone: form.phone,
        section: form.section,
        degree: form.degree,
        university: form.university,
        cgpa: Number(form.cgpa),
        activeBacklogs: Number(form.activeBacklogs),
        tenthPercent: Number(form.tenthPercent),
        twelfthPercent: Number(form.twelfthPercent),
        projectsCount: Number(form.projectsCount ?? 0),
        certificationsCount: Number(form.certificationsCount ?? 0),
        skills: skillsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        linkedinUrl: linkedinUrl ?? form.linkedinUrl,
        githubUrl: githubUrl ?? form.githubUrl,
        customFields: extraCustom,
      });
      setProfile(updated);
      setIsError(false);
      setStatusMsg('Profile saved to database.');
      await reload();
    } catch (err) {
      setIsError(true);
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const handleResumeUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setIsError(true);
      setStatusMsg('Only PDF (.pdf) resume files are allowed.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setIsError(true);
      setStatusMsg('Resume PDF exceeds the 10 MB maximum file size.');
      return;
    }
    setUploading(true);
    setStatusMsg('');
    setIsError(false);
    try {
      const updated = await uploadStudentResume(file);
      setProfile(updated);
      setForm(updated);
      setStatusMsg('Default PDF resume uploaded to Supabase Storage.');
    } catch (err) {
      setIsError(true);
      setStatusMsg(err instanceof Error ? err.message : 'Resume upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <PageHeader
        kicker="YOUR ACCOUNT"
        title="Profile & resume"
        description="Synced directly with the Placement Cell database."
        action={
          <StudentButton type="submit" form="profile-form" disabled={saving}>
            <CheckCircle2 size={16} /> {saving ? 'Saving...' : 'Save changes'}
          </StudentButton>
        }
      />
      <form id="profile-form" onSubmit={(e) => void handleSave(e)}>
        <div className="profile-grid">
          <div className="card profile-card">
            <div className="profile-hero">
              <div className="avatar large">{initials}</div>
              <div>
                <h2>{form.fullName}</h2>
                <p>
                  {form.rollNumber} • {form.branch || 'Student'} • {form.batch}
                </p>
                <span className="verified">
                  <CheckCircle2 size={14} /> Verification: {form.verificationStatus}
                </span>
              </div>
            </div>
            <div className="form-section">
              <h3>Personal information</h3>
              <div className="input-grid">
                <label>
                  Full name
                  <input name="fullName" value={form.fullName} onChange={handleField} />
                </label>
                <label>
                  Roll number
                  <input value={form.rollNumber} disabled />
                </label>
                <label>
                  Email address
                  <input value={form.email} disabled />
                </label>
                <label>
                  Phone number
                  <input name="phone" value={form.phone} onChange={handleField} />
                </label>
              </div>
            </div>
            <div className="form-section">
              <h3>Academic information</h3>
              <div className="input-grid">
                <label>
                  University
                  <input name="university" value={form.university ?? ''} onChange={handleField} />
                </label>
                <label>
                  Degree
                  <input name="degree" value={form.degree ?? ''} onChange={handleField} />
                </label>
                <label>
                  Department / Stream (Admin-Assigned)
                  <input
                    value={form.department || form.branch || 'Not assigned yet'}
                    disabled
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed' }}
                  />
                </label>
                <label>
                  Section
                  <input name="section" value={form.section ?? ''} onChange={handleField} placeholder="e.g., A" />
                </label>
                <label>
                  Academic Batch / Cohort (Admin-Assigned)
                  <input
                    value={form.batch || 'Not assigned yet'}
                    disabled
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed' }}
                  />
                </label>
                <label>
                  CGPA
                  <input name="cgpa" type="number" step="0.01" min="0" max="10" value={form.cgpa} onChange={handleField} />
                </label>
                <label>
                  Active backlogs
                  <input
                    name="activeBacklogs"
                    type="number"
                    min="0"
                    value={form.activeBacklogs}
                    onChange={handleField}
                  />
                </label>
                <label>
                  10th %
                  <input
                    name="tenthPercent"
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={form.tenthPercent}
                    onChange={handleField}
                  />
                </label>
                <label>
                  12th %
                  <input
                    name="twelfthPercent"
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={form.twelfthPercent}
                    onChange={handleField}
                  />
                </label>
                <label>
                  Projects Completed
                  <input
                    name="projectsCount"
                    type="number"
                    min="0"
                    value={form.projectsCount ?? 0}
                    onChange={handleField}
                  />
                </label>
                <label>
                  Certifications
                  <input
                    name="certificationsCount"
                    type="number"
                    min="0"
                    value={form.certificationsCount ?? 0}
                    onChange={handleField}
                  />
                </label>
              </div>
            </div>
            <div className="form-section">
              <h3>Skills &amp; Competencies</h3>
              <div className="input-grid">
                <label style={{ gridColumn: '1 / -1' }}>
                  Skills (comma-separated)
                  <input
                    value={skillsInput}
                    onChange={(e) => setSkillsInput(e.target.value)}
                    placeholder="React, TypeScript, Python, SQL"
                  />
                </label>
              </div>
            </div>
            {enabledFieldsBySection.map(([sectionTitle, sectionFields]) => (
              <div className="form-section" key={sectionTitle}>
                <h3>{sectionTitle}</h3>
                <div className="input-grid">
                  {sectionFields.map((field) => (
                    <label key={field.key}>
                      {field.label}
                      {field.required ? ' *' : ''}
                      <input
                        type={field.fieldType === 'number' ? 'number' : 'text'}
                        required={field.required}
                        value={customValues[field.key] ?? ''}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        placeholder={field.placeholder || `Enter ${field.label}`}
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="profile-side">
            <div className="card completion-card">
              <h2>Profile strength</h2>
              <div
                className="donut"
                style={{ background: `conic-gradient(#1D4ED8 ${completion}%, #DBEAFE 0)` }}
              >
                <strong>{completion}%</strong>
              </div>
              <p>Keep academic scores and resume updated for recruiter slot matching.</p>
              <div className="strength-line">
                <span>Placement status</span>
                <b>{form.placementStatus.replace('_', ' ')}</b>
              </div>
              <div className="strength-line">
                <span>Verification</span>
                <b>{form.verificationStatus}</b>
              </div>
            </div>

            <div className="card resume-card">
              <div className="file-icon">
                <FileText size={22} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2>Your resume</h2>
                <p style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {uploading ? 'Uploading...' : form.resumeStoragePath || form.resumeUrl || 'No resume uploaded'}
                </p>
                {isSafeHttpPdfUrl(form.resumeUrl) && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 4 }}>
                    <button
                      type="button"
                      className="text-link"
                      style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      onClick={() => setPreviewResumeOpen(true)}
                    >
                      <Eye size={13} /> Preview PDF
                    </button>
                    <a href={form.resumeUrl} target="_blank" rel="noreferrer" className="text-link">
                      Open in new tab
                    </a>
                  </div>
                )}
              </div>
              <label className="upload-link">
                {uploading ? 'Uploading...' : 'Upload PDF'}
                <input type="file" accept=".pdf,application/pdf" onChange={(e) => void handleResumeUpload(e)} />
              </label>
            </div>
          </div>
        </div>
      </form>
      <PdfPreviewModal
        open={previewResumeOpen}
        onClose={() => setPreviewResumeOpen(false)}
        title="Default Profile Resume PDF"
        fileName="default_profile_resume.pdf"
        url={form.resumeUrl}
      />
      {statusMsg && (
        <div className={`toast ${isError ? 'error' : ''}`}>
          <CheckCircle2 size={18} /> {statusMsg}
        </div>
      )}
    </>
  );
}

const BENCHMARK_SKILLS = [
  'Python',
  'JavaScript',
  'TypeScript',
  'React',
  'Node.js',
  'SQL',
  'Java',
  'Data Structures',
  'Machine Learning',
  'Docker',
  'AWS',
  'Git',
];

const PREP_TRACKS = [
  {
    id: 'dsa_arrays_graphs',
    title: 'DSA & Competitive Coding Sprint',
    focus: 'Arrays, Trees, Graphs, Dynamic Programming & Time Complexity',
  },
  {
    id: 'sql_db_design',
    title: 'SQL, DBMS & Schema Modeling',
    focus: 'Joins, Window Functions, Indexing, Normalization & Transactions',
  },
  {
    id: 'system_design_api',
    title: 'System Design & REST / Microservices Architecture',
    focus: 'Scalability, Caching, Auth JWT/RBAC & API Reliability Patterns',
  },
  {
    id: 'resume_ats_audit',
    title: 'ATS Resume Tailoring & Portfolio Review',
    focus: 'Quantified Impact Bullets, GitHub READMEs & Role-Specific PDFs',
  },
  {
    id: 'hr_star_mock',
    title: 'Behavioral Interviews (STAR Method & GD)',
    focus: 'Project Deep-Dives, Conflict Resolution & Salary Discussion Readiness',
  },
];

function Preparation() {
  const { guidelines, profile, opportunities, setProfile } = useStudentWorkspace();
  const [savingTrack, setSavingTrack] = useState(false);
  const [previewGuideline, setPreviewGuideline] = useState<PlacementGuideline | null>(null);
  const publishedGuidelines = useMemo(
    () => guidelines.filter((g) => g.isPublishedToStudents),
    [guidelines]
  );

  const studentSkills = profile?.skills ?? [];
  const studentSkillsSet = new Set(studentSkills.map((s) => s.trim().toLowerCase()));

  const marketBlob = opportunities
    .map((o) => `${o.role} ${o.title} ${o.description ?? ''}`)
    .join(' ')
    .toLowerCase();

  const demandedSkills = BENCHMARK_SKILLS.filter(
    (skill) => marketBlob.includes(skill.toLowerCase()) || opportunities.length === 0
  );
  const matchedSkills = demandedSkills.filter((sk) => studentSkillsSet.has(sk.toLowerCase()));
  const missingSkills = demandedSkills.filter((sk) => !studentSkillsSet.has(sk.toLowerCase()));

  const rawProgress = (profile?.customFields as Record<string, unknown> | undefined)?.prepProgress;
  const completedTracks: string[] = Array.isArray(rawProgress)
    ? rawProgress.map((item) => String(item))
    : [];

  const profileReadyScore = profile
    ? [
        Boolean(profile.resumeStoragePath || profile.resumeUrl),
        Number(profile.cgpa ?? 0) > 0,
        studentSkills.length >= 3,
        Number(profile.projectsCount ?? 0) >= 1,
        Boolean(profile.githubUrl || profile.linkedinUrl),
      ].filter(Boolean).length * 20
    : 0;

  const [trackError, setTrackError] = useState('');

  const toggleTrack = async (trackId: string) => {
    if (!profile || savingTrack) return;
    setSavingTrack(true);
    setTrackError('');
    const next = completedTracks.includes(trackId)
      ? completedTracks.filter((id) => id !== trackId)
      : [...completedTracks, trackId];
    try {
      const updated = await updateStudentProfile({
        customFields: {
          ...(profile.customFields ?? {}),
          prepProgress: next,
        },
      });
      setProfile(updated);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Unable to save prep track progress');
    } finally {
      setSavingTrack(false);
    }
  };

  return (
    <>
      <PageHeader
        kicker="CAREER READINESS & POLICIES"
        title="Placement Readiness, Skill-Gap & Policies"
        description="Industry-aligned placement readiness index, live skill-gap signals against open drives, and official Placement Cell guidelines."
      />

      <div className="dashboard-grid" style={{ marginBottom: 22 }}>
        <div className="card" style={{ padding: 20 }}>
          <div className="card-head" style={{ marginBottom: 12 }}>
            <div>
              <h2>Placement Readiness &amp; Skill-Gap</h2>
              <p>Live readiness score + demand signals matched against open campus slots.</p>
            </div>
            <span className="tag green">{profileReadyScore}% Ready</span>
          </div>
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#0f172a', marginBottom: 6 }}>
              Matched In-Demand Skills ({matchedSkills.length}/{demandedSkills.length})
            </div>
            <div className="tag-row">
              {matchedSkills.length > 0 ? (
                matchedSkills.map((s) => (
                  <span key={s} className="tag green">
                    ✓ {s}
                  </span>
                ))
              ) : (
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  Add verified skills on your Profile page to unlock slot matching.
                </span>
              )}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: '#0f172a', marginBottom: 6 }}>
              Recommended Upskilling Gaps ({missingSkills.length})
            </div>
            <div className="tag-row">
              {missingSkills.slice(0, 8).map((s) => (
                <span key={s} className="tag orange">
                  + {s}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: 20 }}>
          <div className="card-head" style={{ marginBottom: 12 }}>
            <div>
              <h2>Career Academy Prep Tracks</h2>
              <p>Saved directly to your Placement Profile ({completedTracks.length}/{PREP_TRACKS.length} done).</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {trackError && (
              <small style={{ color: '#b91c1c', display: 'block' }}>{trackError}</small>
            )}
            {PREP_TRACKS.map((track) => {
              const checked = completedTracks.includes(track.id);
              return (
                <label
                  key={track.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: checked ? '1px solid #93C5FD' : '1px solid #e2e8f0',
                    background: checked ? '#EFF6FF' : '#ffffff',
                    cursor: savingTrack ? 'wait' : 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={savingTrack}
                    onChange={() => void toggleTrack(track.id)}
                    style={{ marginTop: 3 }}
                  />
                  <div>
                    <b style={{ fontSize: 13, color: '#0f172a', display: 'block' }}>{track.title}</b>
                    <span style={{ fontSize: 12, color: '#64748b' }}>{track.focus}</span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {publishedGuidelines.length === 0 ? (
        <Empty
          title="No placement guidelines uploaded yet"
          text="Official Placement Cell policies and guideline PDFs will appear here once published by Admin."
        />
      ) : (
        <div className="list-stack">
          {publishedGuidelines.map((g) => {
            const hasSafePdf = isSafeHttpPdfUrl(g.attachmentUrl);
            return (
              <div className="card" key={g.id} style={{ padding: 20 }}>
                <div className="op-title">
                  <div>
                    <b>{g.title}</b>
                    <small>
                      {g.category.replace(/_/g, ' ')} • {g.version} • Updated{' '}
                      {new Date(g.updatedAt).toLocaleDateString('en-IN')}
                    </small>
                  </div>
                  <span className="tag green">Published</span>
                </div>
                <p style={{ marginTop: 8 }}>{g.summary}</p>
                <pre
                  style={{
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'inherit',
                    fontSize: 13.5,
                    color: '#334155',
                    marginTop: 10,
                  }}
                >
                  {g.content}
                </pre>
                {g.attachmentFileName && (
                  <div
                    style={{
                      marginTop: 12,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: '#EFF6FF',
                      border: '1px solid #BFDBFE',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: '#1E3A8A' }}>
                      <FileText size={15} /> {g.attachmentFileName}
                    </span>
                    {hasSafePdf && (
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <StudentButton onClick={() => setPreviewGuideline(g)}>
                          <Eye size={14} /> View Guideline PDF
                        </StudentButton>
                        <a
                          href={g.attachmentUrl}
                          download={g.attachmentFileName}
                          className="btn outline sm"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5, textDecoration: 'none' }}
                        >
                          <Download size={14} /> Download PDF
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <PdfPreviewModal
        open={Boolean(previewGuideline)}
        onClose={() => setPreviewGuideline(null)}
        title={previewGuideline?.title || 'Placement Guideline PDF'}
        fileName={previewGuideline?.attachmentFileName}
        url={previewGuideline?.attachmentUrl}
      />
    </>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <Search size={26} />
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}

function PendingApprovalGate({
  profile,
  onRefresh,
  onSignOut,
}: {
  profile: StudentRecord;
  onRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const [checking, setChecking] = useState(false);

  return (
    <div style={{ minHeight: '72vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div
        className="card"
        style={{
          maxWidth: 520,
          width: '100%',
          padding: 28,
          textAlign: 'center',
          borderTop: '4px solid #1D4ED8',
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 14,
            background: '#EFF6FF',
            color: '#1D4ED8',
            display: 'grid',
            placeItems: 'center',
            margin: '0 auto 14px',
          }}
        >
          <ShieldCheck size={26} />
        </div>
        <span className="tag green">Awaiting Admin Approval</span>
        <h2 style={{ margin: '12px 0 6px', fontSize: 20, color: '#0B1E3D' }}>
          Enrollment Request Submitted
        </h2>
        <p style={{ margin: '0 0 18px', fontSize: 13.5, color: '#475569', lineHeight: 1.55 }}>
          Your account has been registered under your cohort enrollment key and sent to the Placement Cell Admin.
          Once Admin clicks <b>Approve</b>, full Student Portal access unlocks automatically.
        </p>

        <div
          style={{
            textAlign: 'left',
            background: '#F8FAFC',
            border: '1px solid #E2E8F0',
            borderRadius: 10,
            padding: 14,
            fontSize: 12.5,
            display: 'grid',
            gap: 6,
            marginBottom: 18,
          }}
        >
          <div>
            <b>Student:</b> {profile.fullName} ({profile.rollNumber})
          </div>
          <div>
            <b>Email:</b> {profile.email}
          </div>
          <div>
            <b>Assigned Batch:</b> {profile.batch}
          </div>
          <div>
            <b>Assigned Stream / Dept:</b> {profile.department || profile.branch}
          </div>
          <div>
            <b>Degree &amp; University:</b> {profile.degree} • {profile.university}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <StudentButton
            onClick={async () => {
              setChecking(true);
              try {
                await onRefresh();
              } finally {
                setChecking(false);
              }
            }}
            disabled={checking}
          >
            {checking ? 'Checking...' : 'Check Approval Status'}
          </StudentButton>
          <StudentButton variant="muted" onClick={() => void onSignOut()}>
            Sign Out
          </StudentButton>
        </div>
      </div>
    </div>
  );
}

export function StudentPortalApp() {
  const { logout } = useAuth();
  const [profile, setProfile] = useState<StudentRecord | null>(null);
  const [opportunities, setOpportunities] = useState<StudentOpportunity[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [pipeline, setPipeline] = useState<CandidatePipelineItem[]>([]);
  const [events, setEvents] = useState<StudentEvent[]>([]);
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [hackathons, setHackathons] = useState<StudentHackathon[]>([]);
  const [hackathonRegs, setHackathonRegs] = useState<HackathonRegistration[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [guidelines, setGuidelines] = useState<PlacementGuideline[]>([]);
  const { lastRealtimeTick } = useSystemConfig();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const results = await Promise.allSettled([
        fetchStudentProfile(),
        fetchStudentOpportunities(),
        fetchStudentApplications(),
        fetchStudentPipeline(),
        fetchStudentEvents(),
        fetchStudentNotifications(),
        fetchStudentHackathons(),
        fetchMyHackathonRegistrations(),
        fetchStudentAchievements(),
        fetchPublishedGuidelines(),
      ]);
      const [profR, opsR, appsR, pipeR, evtsR, notifsR, hacksR, regsR, achsR, guidesR] = results;
      if (profR.status === 'fulfilled') setProfile(profR.value);
      if (opsR.status === 'fulfilled') setOpportunities(opsR.value);
      if (appsR.status === 'fulfilled') setApplications(appsR.value);
      if (pipeR.status === 'fulfilled') setPipeline(pipeR.value);
      if (evtsR.status === 'fulfilled') setEvents(evtsR.value);
      if (notifsR.status === 'fulfilled') setNotifications(notifsR.value);
      if (hacksR.status === 'fulfilled') setHackathons(hacksR.value);
      if (regsR.status === 'fulfilled') setHackathonRegs(regsR.value);
      if (achsR.status === 'fulfilled') setAchievements(achsR.value);
      if (guidesR.status === 'fulfilled') setGuidelines(guidesR.value);

      if (profR.status === 'rejected') {
        const msg = profR.reason instanceof Error ? profR.reason.message : 'Failed to load student profile';
        setError(msg);
      } else {
        const firstSecondaryErr = [opsR, appsR, pipeR, evtsR, hacksR, guidesR].find(
          (r) => r.status === 'rejected'
        ) as PromiseRejectedResult | undefined;
        if (firstSecondaryErr) {
          setError(
            firstSecondaryErr.reason instanceof Error
              ? firstSecondaryErr.reason.message
              : 'Some portal feeds failed to refresh. Please retry.'
          );
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Student Portal data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload, lastRealtimeTick]);

  const markRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    try {
      await markStudentNotificationRead(id);
    } catch {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: false } : n)));
    }
  }, []);

  const ctxValue: StudentWorkspaceContextValue = {
    profile,
    opportunities,
    applications,
    pipeline,
    events,
    notifications,
    hackathons,
    hackathonRegs,
    achievements,
    guidelines,
    loading,
    error,
    reload,
    setProfile,
    markRead,
  };

  return (
    <StudentContext.Provider value={ctxValue}>
      <div className="student-portal-scope">
        <Shell>
          {error && (
            <div className="card" style={{ padding: 14, marginBottom: 16, borderColor: '#fca5a5', color: '#991b1b' }}>
              {error}
            </div>
          )}
          {profile && profile.verificationStatus === 'pending' ? (
            <PendingApprovalGate profile={profile} onRefresh={reload} onSignOut={logout} />
          ) : (
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/login" element={<Navigate to="/" replace />} />
              <Route path="/opportunities" element={<Opportunities />} />
              <Route path="/calendar" element={<Calendar />} />
              <Route path="/hackathons" element={<Navigate to="/opportunities?tab=hackathons" replace />} />
              <Route path="/achievements" element={<Navigate to="/opportunities?tab=achievements" replace />} />
              <Route path="/eligibility" element={<Eligibility />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/preparation" element={<Preparation />} />
              <Route path="*" element={<NotFoundPage homePath="/" homeLabel="Back to Student Portal" />} />
            </Routes>
          )}
        </Shell>
      </div>
    </StudentContext.Provider>
  );
}
