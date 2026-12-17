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
  ArrowLeft,
  Award,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Pause,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  Video,
  X,
  Zap,
} from 'lucide-react';
import { ConfirmModal, NotFoundPage, PdfPreviewModal, isSafeHttpPdfUrl } from '@/components/ui';
import { downloadPdfFile, withoutPdfSidebarUrl } from '@/components/ui/PdfPreviewModal';
import { isValidHttpUrl, isValidPhone, validateNumberBounds } from '@/utils/validation';
import { useAuth } from '@/context/AuthContext';
import { useNotificationCenter } from '@/context/NotificationCenterContext';
import { useSystemConfig } from '@/context/SystemConfigContext';
import type {
  Achievement,
  Application,
  CandidatePipelineItem,
  HackathonRegistration,
  PlacementGuideline,
  StudentInterviewItem,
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
  fetchStudentInterviews,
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
  uploadStudentCertificate,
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
  interviews: StudentInterviewItem[];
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
  { to: '/opportunities', label: 'Opportunities', icon: BriefcaseBusiness },
  { to: '/interviews', label: 'Interviews', icon: Users },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/eligibility', label: 'Eligibility Checker', icon: ShieldCheck },
  { to: '/preparation', label: 'Placement Guidelines', icon: BookOpen },
];

function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { branding, placementCellEmail } = useSystemConfig();
  const { profile, notifications } = useStudentWorkspace();
  const { unreadCount: sessionUnreadCount } = useNotificationCenter();
  const current =
    location.pathname === '/opportunities'
      ? 'Opportunities Hub'
      : location.pathname === '/notifications'
      ? 'Notifications'
      : nav.find((x) => x.to === location.pathname)?.label || 'Profile & Resume';

  const displayName = profile?.fullName || user?.fullName || 'Student';
  const branchText = profile?.branch || user?.department || 'Student Cohort';
  const unreadCount = notifications.filter((n) => !n.isRead).length + sessionUnreadCount;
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
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/connectx-logo.jpeg';
              }}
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

        <NavLink
          to="/profile"
          onClick={() => setOpen(false)}
          className={({ isActive }) => `student-chip ${isActive ? 'active' : ''}`}
          title="Open your profile & resume"
          aria-label="Open profile"
        >
          <div className="avatar">{initials}</div>
          <div>
            <b>{displayName}</b>
            <small>{branchText}</small>
          </div>
        </NavLink>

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

        <div className="sidebar-footer">
          <div className="help-card">
            <CircleHelp size={18} />
            <div>
              <b>Placement Cell</b>
              <small>{placementCellEmail || 'placements@universalai.in'}</small>
            </div>
          </div>
          <small>{branding.shortName || 'ConnectX'} Portal • Live</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="icon-btn mobile-menu"
              aria-label="Open navigation menu"
              onClick={() => setOpen(true)}
            >
              <Menu size={20} />
            </button>
            {location.pathname !== '/' && (
              <button
                type="button"
                className="back-pill"
                aria-label="Go back"
                onClick={() => {
                  if (window.history.length > 1) navigate(-1);
                  else navigate('/');
                }}
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <span className="eyebrow">{branding.fullName || 'Universal AI University'}</span>
              <b className="crumb">/ {current}</b>
            </div>
          </div>
          <div className="top-actions">
            <span className="status-dot">
              <span /> Live Portal
            </span>
            <button
              type="button"
              className="icon-btn"
              aria-label="Notifications"
              onClick={() => navigate('/notifications')}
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
  const [detailsOpen, setDetailsOpen] = useState(false);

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
          ? 'Applied with your uploaded resume PDF.'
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
    <>
      <div className="op-card">
        <CompanyLogoBadge name={o.company} logoUrl={o.companyLogoUrl} />
        <div className="op-main">
          <div className="op-title">
            <div>
              <b>{o.company}</b>
              <small>
                {o.role}
                {matchedSkillsCount > 0 ? ` • ${matchedSkillsCount} skill match${matchedSkillsCount > 1 ? 'es' : ''}` : ''}
              </small>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className={`tag ${eligibility.eligible ? 'green' : 'orange'}`}>
                {eligibility.eligible ? o.type : 'Check eligibility'}
              </span>
              <StudentButton variant="outline" onClick={() => setDetailsOpen(true)}>
                View More
              </StudentButton>
            </div>
          </div>
          <div className="op-meta" style={{ marginTop: 6 }}>
            <span>
              <MapPin size={14} /> {o.location}
            </span>
            <span>
              <Zap size={14} /> {o.mode}
            </span>
            <span>
              <ShieldCheck size={14} /> CGPA {o.minCgpa}+ • Backlogs ≤ {o.maxBacklogs}
            </span>
            <span>
              <CalendarDays size={14} /> Due {o.deadline}
            </span>
          </div>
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
                {slotPdf ? `Resume: ${slotPdf.name}` : 'Upload Resume (optional)'}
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

      {detailsOpen && (
        <div
          className="ach-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`op-modal-${o.id}`}
          onClick={() => setDetailsOpen(false)}
        >
          <div className="ach-modal-card" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
            <div className="ach-modal-top">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <CompanyLogoBadge name={o.company} logoUrl={o.companyLogoUrl} />
                <div>
                  <h2 id={`op-modal-${o.id}`} style={{ margin: 0, fontSize: 18 }}>
                    {o.company} — {o.role}
                  </h2>
                  <small style={{ color: '#64748b' }}>
                    {o.title} • {o.location} • {o.mode}
                  </small>
                </div>
              </div>
              <button
                type="button"
                className="ach-icon-ctrl"
                onClick={() => setDetailsOpen(false)}
                aria-label="Close opportunity details"
              >
                <X size={16} />
              </button>
            </div>
            <div className="tag-row" style={{ marginTop: 12 }}>
              <span className="tag blue">{o.type}</span>
              <span className="tag">{o.package}</span>
              <span className="tag">Drive: {o.driveDate}</span>
              <span className="tag">Due: {o.deadline}</span>
            </div>
            <p style={{ marginTop: 14, color: '#334155', lineHeight: 1.6 }}>
              {o.description || 'Campus placement opportunity published by the Placement Cell.'}
            </p>
            <div
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 10,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                fontSize: 12.5,
              }}
            >
              <strong style={{ display: 'block', marginBottom: 4, color: '#0b1e3d' }}>
                Eligibility &amp; Shortlisting Criteria
              </strong>
              <div>
                Min CGPA: <b>{o.minCgpa}+</b> • Max Active Backlogs: <b>{o.maxBacklogs}</b>
                {o.minTenthPercent ? ` • 10th: ${o.minTenthPercent}%+` : ''}
                {o.minTwelfthPercent ? ` • 12th: ${o.minTwelfthPercent}%+` : ''}
              </div>
              {o.allowedBatches.length > 0 && (
                <div style={{ marginTop: 4 }}>Batches: {o.allowedBatches.join(', ')}</div>
              )}
              {!eligibility.eligible && (
                <div style={{ marginTop: 6, color: '#b45309', fontWeight: 600 }}>
                  Criteria Note: {eligibility.reasons.join(' • ')}
                </div>
              )}
            </div>
            {o.stages.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <strong style={{ display: 'block', fontSize: 12.5, marginBottom: 6, color: '#0b1e3d' }}>
                  Selection Rounds
                </strong>
                <div className="tag-row">
                  {o.stages.map((s, idx) => (
                    <span className="tag" key={`${o.id}-modal-st-${idx}`}>
                      {idx + 1}. {s}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <div className="op-footer" style={{ marginTop: 16, flexWrap: 'wrap', gap: 10 }}>
              {!applied ? (
                <label className="upload-link" style={{ position: 'static' }}>
                  <FileText size={13} />
                  {slotPdf ? `Resume: ${slotPdf.name}` : 'Upload Resume (optional)'}
                  <input type="file" accept=".pdf,application/pdf" onChange={handleSelectSlotPdf} />
                </label>
              ) : (
                <span className="tag green">Already Applied ({existingApp?.status.replace('_', ' ')})</span>
              )}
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
          </div>
        </div>
      )}
    </>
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
            <NavLink to="/notifications" className="text-link">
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

type OpportunitiesHubTab = 'hackathons' | 'internships' | 'opportunities' | 'achievements' | 'applied';

function parseHubTab(raw: string | null): OpportunitiesHubTab {
  if (raw === 'hackathons' || raw === 'internships' || raw === 'achievements' || raw === 'applied') {
    return raw;
  }
  return 'opportunities';
}

function Opportunities() {
  const { opportunities, applications, pipeline, hackathons, achievements, reload } = useStudentWorkspace();
  const { maxOffersPerStudent } = useSystemConfig();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [slotFilter, setSlotFilter] = useState<'all' | 'placements' | 'internships' | 'applied'>('all');
  const [achCategory, setAchCategory] = useState('All');
  const [hubTab, setHubTab] = useState<OpportunitiesHubTab>(() => parseHubTab(searchParams.get('tab')));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [feedbackIsError, setFeedbackIsError] = useState(false);
  const { notify: pushNotification } = useNotificationCenter();

  useEffect(() => {
    if (!feedback) return;
    pushNotification({
      title: feedbackIsError ? 'Application Notice' : 'Opportunities',
      message: feedback,
      module: 'Student Opportunities',
      variant: feedbackIsError ? 'error' : 'success',
    });
    const t = window.setTimeout(() => setFeedback(''), 3000);
    return () => window.clearTimeout(t);
  }, [feedback, feedbackIsError, pushNotification]);
  const [previewPdf, setPreviewPdf] = useState<{ title: string; fileName?: string; url: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'withdraw'; id: string; company: string }
    | { kind: 'decline'; id: string; company: string }
    | null
  >(null);

  useEffect(() => {
    setHubTab(parseHubTab(searchParams.get('tab')));
  }, [searchParams]);

  const switchSection = (next: OpportunitiesHubTab) => {
    setHubTab(next);
    setSearchParams(next === 'opportunities' ? {} : { tab: next }, { replace: true });
  };

  const activeApplications = useMemo(
    () => applications.filter((a) => a.status !== 'withdrawn'),
    [applications]
  );
  const appliedDriveIds = useMemo(
    () => new Set(activeApplications.map((a) => a.driveId)),
    [activeApplications]
  );
  const acceptedOffersCount = useMemo(
    () => pipeline.filter((p) => ['selected', 'offer_accepted'].includes(p.overallStatus)).length,
    [pipeline]
  );

  const internshipOpportunities = useMemo(
    () => opportunities.filter((o) => o.type === 'Internship' || o.type === 'PPO + Intern'),
    [opportunities]
  );
  const fullTimeOpportunities = useMemo(
    () => opportunities.filter((o) => o.type === 'Full-time'),
    [opportunities]
  );

  const filteredOpportunities = useMemo(
    () =>
      opportunities.filter((o) => {
        const matchSearch = (o.role + o.company + o.title + o.location)
          .toLowerCase()
          .includes(query.toLowerCase());
        if (!matchSearch) return false;
        if (hubTab === 'internships') {
          return o.type === 'Internship' || o.type === 'PPO + Intern';
        }
        if (slotFilter === 'internships') {
          return o.type === 'Internship' || o.type === 'PPO + Intern';
        }
        if (slotFilter === 'placements') {
          return o.type === 'Full-time';
        }
        if (slotFilter === 'applied') {
          return appliedDriveIds.has(o.id);
        }
        return true;
      }),
    [opportunities, query, hubTab, slotFilter, appliedDriveIds]
  );

  const filteredHackathons = useMemo(
    () =>
      hackathons.filter((h) =>
        (h.title + h.org + h.tags.join(' ') + h.description).toLowerCase().includes(query.toLowerCase())
      ),
    [hackathons, query]
  );

  const filteredApplications = useMemo(
    () =>
      applications.filter((a) =>
        (a.companyName + a.driveTitle + a.currentRound + a.status).toLowerCase().includes(query.toLowerCase())
      ),
    [applications, query]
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

  const showMyApplicationsList =
    hubTab === 'applied' || (hubTab === 'opportunities' && slotFilter === 'applied');

  const renderApplicationsList = () => (
    <div className="list-stack hub-view-panel" key="applications-list">
      {filteredApplications.length === 0 ? (
        <Empty
          title="No applications yet"
          text="Apply to an open placement or internship slot in Opportunities to start tracking your rounds and resume submissions."
        />
      ) : (
        filteredApplications.map((app) => {
          const pipe = pipeline.find((p) => p.applicationId === app.id);
          const canWithdraw = ['applied', 'eligible', 'ineligible'].includes(app.status);
          const canRespondOffer = pipe?.overallStatus === 'offer_released';
          return (
            <div className="card hub-card-animate" key={app.id} style={{ padding: 18 }}>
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
              {pipe?.stageHistory && pipe.stageHistory.length > 0 && (() => {
                const seen = new Set<string>();
                const uniqueChips = pipe.stageHistory.filter((h) => {
                  const sig = `${h.stageName}|${h.status}|${h.score ?? ''}`;
                  if (seen.has(sig)) return false;
                  seen.add(sig);
                  return true;
                });
                return (
                  <div className="tag-row" style={{ marginTop: 10 }}>
                    {uniqueChips.map((h) => (
                      <span className="tag" key={h.historyId}>
                        {h.stageName}: {h.status.replace(/_/g, ' ')}
                        {h.score !== undefined ? ` (${h.score}/100)` : ''}
                      </span>
                    ))}
                  </div>
                );
              })()}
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
                        style={{
                          fontSize: 12,
                          background: 'none',
                          border: 0,
                          padding: 0,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                      >
                        <Eye size={13} />
                        {app.resumeSource === 'slot_custom'
                          ? 'Preview Uploaded Resume'
                          : 'Preview Default Resume'}
                      </button>
                      <a
                        href={withoutPdfSidebarUrl(app.resumeVersionUrl!)}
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
                      {busyId === `res-${app.id}` ? 'Uploading...' : 'Upload Resume'}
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
                            setFeedback('Resume PDF exceeds the 10 MB size limit.');
                            return;
                          }
                          setBusyId(`res-${app.id}`);
                          setFeedbackIsError(false);
                          void uploadSlotApplicationResume(app.id, file)
                            .then(() => {
                              setFeedback('Resume PDF updated for this application.');
                              return reload();
                            })
                            .catch((err) => {
                              setFeedbackIsError(true);
                              setFeedback(err instanceof Error ? err.message : 'Failed to upload resume PDF');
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
  );

  return (
    <>
      <section className="hub-hero-banner" aria-label="Opportunities Hub Header">
        <span className="hub-hero-kicker">CAMPUS PLACEMENT &amp; GROWTH HUB</span>
        <h1 className="hub-hero-title">
          Hackathons, Opportunities, Achievements &amp; Internships
        </h1>
        <p className="hub-hero-subtitle">
          Explore live placements and internships, join hackathons, celebrate campus milestones, and track what you have applied for.
          {` Offer Policy Cap: ${acceptedOffersCount}/${maxOffersPerStudent} offer${maxOffersPerStudent === 1 ? '' : 's'} held.`}
        </p>

        <div
          className="hub-center-tabs"
          role="tablist"
          aria-label="Switch between Hackathons, Internships, Opportunities, Achievements, and Applied drives"
        >
          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'hackathons'}
            className={`hub-tab-btn ${hubTab === 'hackathons' ? 'active' : ''}`}
            onClick={() => switchSection('hackathons')}
          >
            <Zap size={15} />
            <span>Hackathons</span>
            <em className="hub-tab-count">{hackathons.length}</em>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'internships'}
            className={`hub-tab-btn ${hubTab === 'internships' ? 'active' : ''}`}
            onClick={() => switchSection('internships')}
          >
            <BriefcaseBusiness size={15} />
            <span>Internships</span>
            <em className="hub-tab-count">{internshipOpportunities.length}</em>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'opportunities'}
            className={`hub-tab-btn hub-tab-center ${hubTab === 'opportunities' ? 'active' : ''}`}
            onClick={() => switchSection('opportunities')}
          >
            <Sparkles size={15} />
            <span>Opportunities</span>
            <em className="hub-tab-count">{opportunities.length}</em>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'achievements'}
            className={`hub-tab-btn ${hubTab === 'achievements' ? 'active' : ''}`}
            onClick={() => switchSection('achievements')}
          >
            <Award size={15} />
            <span>Achievements</span>
            <em className="hub-tab-count">{achievements.length}</em>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'applied'}
            className={`hub-tab-btn ${hubTab === 'applied' ? 'active' : ''}`}
            onClick={() => switchSection('applied')}
          >
            <CheckCircle2 size={15} />
            <span>My Applications</span>
            <em className="hub-tab-count">{applications.length}</em>
          </button>
        </div>
      </section>

      {feedback && (
        <div
          className={`toast ${feedbackIsError ? 'error' : ''}`}
          style={{ position: 'static', marginBottom: 14 }}
        >
          <CheckCircle2 size={16} /> {feedback}
        </div>
      )}

      {hubTab === 'opportunities' && (
        <div className="hub-substrip">
          <div className="segmented" role="group" aria-label="Filter Opportunities view">
            <button
              type="button"
              className={slotFilter === 'all' ? 'selected' : ''}
              onClick={() => setSlotFilter('all')}
            >
              All Slots ({opportunities.length})
            </button>
            <button
              type="button"
              className={slotFilter === 'placements' ? 'selected' : ''}
              onClick={() => setSlotFilter('placements')}
            >
              Placements ({fullTimeOpportunities.length})
            </button>
            <button
              type="button"
              className={slotFilter === 'internships' ? 'selected' : ''}
              onClick={() => setSlotFilter('internships')}
            >
              Internships &amp; PPO ({internshipOpportunities.length})
            </button>
            <button
              type="button"
              className={slotFilter === 'applied' ? 'selected' : ''}
              onClick={() => setSlotFilter('applied')}
            >
              Applied by Me ({applications.length})
            </button>
          </div>
          <span className="hub-substrip-note">
            Default view combines Placements, Internships &amp; your Applied drives in one place
          </span>
        </div>
      )}

      {hubTab !== 'achievements' && (
        <div className="filterbar">
          <div className="searchbox" style={{ maxWidth: '100%' }}>
            <Search size={18} />
            <input
              placeholder={
                hubTab === 'hackathons'
                  ? 'Search hackathons, organizers, or tracks'
                  : hubTab === 'internships'
                  ? 'Search internship roles, companies, or locations'
                  : showMyApplicationsList
                  ? 'Search your applied companies, rounds, or status'
                  : 'Search placement roles, internships, or companies'
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
      )}

      {hubTab === 'achievements' && achievements.length > 0 && (
        <div className="filterbar" style={{ justifyContent: 'center' }}>
          <div className="searchbox" style={{ maxWidth: 400 }}>
            <Search size={18} />
            <input
              placeholder="Search achievements by student, title, or batch"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select value={achCategory} onChange={(e) => setAchCategory(e.target.value)}>
            {achievementCategories.map((cat) => (
              <option key={cat}>{cat}</option>
            ))}
          </select>
        </div>
      )}

      {hubTab === 'hackathons' ? (
        <div className="hub-view-panel" key="view-hackathons">
          <div className="results-line">
            <span>{filteredHackathons.length} active hackathons</span>
          </div>
          <HackathonCardsGrid list={filteredHackathons} />
        </div>
      ) : hubTab === 'achievements' ? (
        <div className="hub-view-panel" key="view-achievements">
          <AchievementsCarousel list={filteredAchievements} />
        </div>
      ) : showMyApplicationsList ? (
        renderApplicationsList()
      ) : (
        <div className="hub-view-panel" key={`view-${hubTab}-${slotFilter}`}>
          <div className="results-line">
            <span>
              {filteredOpportunities.length}{' '}
              {hubTab === 'internships' ? 'matching internship & PPO slots' : 'matching placement & internship slots'}
            </span>
          </div>
          <div className="list-stack">
            {filteredOpportunities.map((o) => (
              <OpportunityCard key={o.id} opportunity={o} />
            ))}
            {!filteredOpportunities.length && (
              <Empty
                title="No matching slots"
                text="Try switching filters or exploring Hackathons and Achievements above."
              />
            )}
          </div>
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

function Interviews() {
  const { interviews } = useStudentWorkspace();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | 'scheduled' | 'cleared' | 'closed'>('all');

  const filtered = useMemo(() => {
    return interviews.filter((item) => {
      if (filter === 'scheduled') {
        return ['pending', 'scheduled', 'in_progress'].includes(item.stageStatus);
      }
      if (filter === 'cleared') {
        return ['passed', 'selected', 'offer_released', 'offer_accepted'].includes(item.stageStatus);
      }
      if (filter === 'closed') {
        return ['failed', 'rejected', 'on_hold', 'offer_declined'].includes(item.stageStatus);
      }
      return true;
    });
  }, [interviews, filter]);

  const counts = useMemo(() => {
    const active = interviews.filter((i) => ['pending', 'scheduled', 'in_progress'].includes(i.stageStatus)).length;
    const cleared = interviews.filter((i) =>
      ['passed', 'selected', 'offer_released', 'offer_accepted'].includes(i.stageStatus)
    ).length;
    const avgScoreItems = interviews.filter((i) => typeof i.score === 'number');
    const avgScore =
      avgScoreItems.length > 0
        ? Math.round(avgScoreItems.reduce((acc, i) => acc + (i.score ?? 0), 0) / avgScoreItems.length)
        : null;
    return { total: interviews.length, active, cleared, avgScore };
  }, [interviews]);

  const stageStatusBadge = (status: string) => {
    if (['selected', 'passed', 'offer_released', 'offer_accepted'].includes(status)) return 'green';
    if (['failed', 'rejected', 'offer_declined'].includes(status)) return 'orange';
    return 'blue';
  };

  return (
    <>
      <section className="stats-grid">
        <Stat
          icon={Users}
          label="Tracked Interviews"
          value={counts.total}
          meta="Auto-linked to drive rounds"
          tone="blue"
        />
        <Stat
          icon={Clock}
          label="Active / Upcoming"
          value={counts.active}
          meta="Awaiting or in progress"
          tone="purple"
        />
        <Stat
          icon={CheckCircle2}
          label="Cleared / Selected"
          value={counts.cleared}
          meta="Passed or offer stage"
          tone="green"
        />
        <Stat
          icon={Award}
          label="Average Round Score"
          value={counts.avgScore !== null ? `${counts.avgScore}/100` : '—'}
          meta="Evaluated by panel"
          tone="blue"
        />
      </section>

      <div className="toolbar" style={{ justifyContent: 'space-between' }}>
        <div className="segmented">
          {(
            [
              { id: 'all', label: `All (${interviews.length})` },
              { id: 'scheduled', label: 'Scheduled / Active' },
              { id: 'cleared', label: 'Cleared / Selected' },
              { id: 'closed', label: 'On Hold / Closed' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={filter === tab.id ? 'selected' : ''}
              onClick={() => setFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <StudentButton variant="outline" onClick={() => navigate('/calendar')}>
          <CalendarDays size={15} /> Open Calendar Schedule
        </StudentButton>
      </div>

      {filtered.length === 0 ? (
        <Empty
          title="No drive interviews found"
          text="Once you are shortlisted into a company's placement drive round, your live interview schedule and round progress appear here automatically."
        />
      ) : (
        <div className="interview-grid">
          {filtered.map((item) => {
            const isUrl = Boolean(item.venueOrLink && /^https?:\/\//i.test(item.venueOrLink.trim()));
            return (
              <div className="card interview-card" key={item.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <CompanyLogoBadge name={item.companyName} logoUrl={item.companyLogoUrl} />
                    <div style={{ minWidth: 0 }}>
                      <b style={{ display: 'block', fontSize: 15, color: '#0b1e3d' }}>
                        {item.companyName || item.driveTitle}
                      </b>
                      <small style={{ color: '#475569' }}>
                        {item.roleName} • Round {item.stageOrder}: {item.currentStageName}
                      </small>
                    </div>
                  </div>
                  <span className={`tag ${stageStatusBadge(item.stageStatus)}`}>
                    {item.stageStatus.replace(/_/g, ' ')}
                  </span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 8,
                    padding: 10,
                    borderRadius: 10,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1e293b' }}>
                    <CalendarDays size={14} color="#1d4ed8" />
                    <span>{item.scheduleDate || 'Date TBA'}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1e293b' }}>
                    <Clock size={14} color="#1d4ed8" />
                    <span>
                      {item.startTime && item.endTime ? `${item.startTime} – ${item.endTime}` : 'Time TBA'}
                    </span>
                  </div>
                  <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#334155', minWidth: 0 }}>
                      {isUrl ? <Video size={14} color="#1d4ed8" /> : <MapPin size={14} color="#1d4ed8" />}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.venueOrLink || 'Venue / Link announced via Placement Cell'}
                      </span>
                    </span>
                    {isUrl && (
                      <a
                        href={item.venueOrLink}
                        target="_blank"
                        rel="noreferrer"
                        className="text-link"
                        style={{ fontSize: 12, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      >
                        Join <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                </div>

                {(typeof item.score === 'number' || item.interviewerNotes) && (
                  <div style={{ fontSize: 12.5, color: '#334155' }}>
                    {typeof item.score === 'number' && (
                      <span className="tag blue" style={{ marginRight: 8 }}>
                        Score: {item.score}/100
                      </span>
                    )}
                    {item.interviewerNotes && <span>Feedback: {item.interviewerNotes}</span>}
                  </div>
                )}

                {item.stages.length > 0 && (
                  <div className="stage-stepper">
                    {item.stages.map((st) => {
                      const isCurrent = st.stageId === item.currentStageId || st.stageName === item.currentStageName;
                      const isDone = st.stageOrder < item.stageOrder;
                      return (
                        <span
                          key={st.stageId}
                          className={`stage-pill ${isCurrent ? 'active' : isDone ? 'done' : ''}`}
                        >
                          {st.stageOrder}. {st.stageName}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function Calendar() {
  const { events, interviews } = useStudentWorkspace();
  const [view, setView] = useState<'Month' | 'List'>('Month');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'interview' | 'online_test' | 'pre_placement_talk' | 'hackathon' | 'deadline'>('ALL');
  const [selectedDay, setSelectedDay] = useState<string>('');
  const [activeEvent, setActiveEvent] = useState<StudentEvent | null>(null);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate()
  ).padStart(2, '0')}`;

  // Combine campus calendar events with drive-linked interview rounds scheduled on dates
  const mergedEvents = useMemo<StudentEvent[]>(() => {
    const list: StudentEvent[] = [...events];
    for (const iv of interviews) {
      if (!iv.scheduleDate) continue;
      const alreadyOnCalendar = events.some(
        (e) =>
          e.date === iv.scheduleDate &&
          ((iv.driveId && e.driveId === iv.driveId) ||
            e.title.toLowerCase().includes(iv.companyName.toLowerCase()))
      );
      if (!alreadyOnCalendar) {
        list.push({
          id: `iv-${iv.id}`,
          date: iv.scheduleDate,
          title: `${iv.companyName} — ${iv.currentStageName}`,
          kind: 'interview',
          eventType: 'technical_interview',
          status: iv.calendarStatus ?? 'scheduled',
          driveId: iv.driveId,
          companyName: iv.companyName,
          startTime: iv.startTime,
          endTime: iv.endTime,
          time: iv.startTime && iv.endTime ? `${iv.startTime} - ${iv.endTime}` : 'Scheduled Round',
          locationOrLink: iv.venueOrLink || 'Venue TBA',
          color: 'blue',
          source: 'interview',
        });
      }
    }
    return list
      .filter((ev) => {
        if (typeFilter === 'ALL') return true;
        if (typeFilter === 'interview') {
          return ev.source === 'interview' || ev.eventType === 'technical_interview' || ev.eventType === 'hr_interview';
        }
        return ev.eventType === typeFilter;
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [events, interviews, typeFilter]);

  const agendaEvents = useMemo(
    () => (selectedDay ? mergedEvents.filter((e) => e.date === selectedDay) : mergedEvents),
    [mergedEvents, selectedDay]
  );

  const monthLabel = useMemo(
    () => new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    [cursor]
  );

  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const firstDayOffset = (new Date(cursor.year, cursor.month, 1).getDay() + 6) % 7;

  const prevMonth = () =>
    setCursor((c) => (c.month === 0 ? { year: c.year - 1, month: 11 } : { year: c.year, month: c.month - 1 }));
  const nextMonth = () =>
    setCursor((c) => (c.month === 11 ? { year: c.year + 1, month: 0 } : { year: c.year, month: c.month + 1 }));

  return (
    <>
      <div className="toolbar" style={{ justifyContent: 'space-between' }}>
        <div className="segmented">
          {(
            [
              { id: 'ALL', label: 'All Work' },
              { id: 'interview', label: 'Interviews' },
              { id: 'online_test', label: 'Tests' },
              { id: 'pre_placement_talk', label: 'Talks' },
              { id: 'hackathon', label: 'Hackathons' },
              { id: 'deadline', label: 'Deadlines' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              className={typeFilter === f.id ? 'selected' : ''}
              onClick={() => setTypeFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <StudentButton
            variant="outline"
            onClick={() => {
              setCursor({ year: today.getFullYear(), month: today.getMonth() });
              setSelectedDay('');
            }}
          >
            Today
          </StudentButton>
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
        </div>
      </div>

      <div className="calendar-layout">
        <div className="card calendar-card">
          <div className="calendar-head">
            <div>
              <h2>{monthLabel}</h2>
              <p>
                {mergedEvents.length} scheduled item{mergedEvents.length === 1 ? '' : 's'}
                {selectedDay ? ` • Filtering ${selectedDay}` : ''}
              </p>
            </div>
            <div className="calendar-arrows" style={{ display: 'flex', gap: 6 }}>
              {selectedDay && (
                <StudentButton variant="outline" onClick={() => setSelectedDay('')}>
                  All Dates
                </StudentButton>
              )}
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
                  const dayEvents = mergedEvents.filter((e) => e.date === iso);
                  const isToday = iso === todayIso;
                  const isSelected = iso === selectedDay;
                  return (
                    <button
                      type="button"
                      key={iso}
                      onClick={() => setSelectedDay((prev) => (prev === iso ? '' : iso))}
                      className={`calendar-day ${dayEvents.length > 0 ? 'has-event' : ''} ${
                        isToday ? 'is-today' : ''
                      } ${isSelected ? 'is-selected' : ''}`}
                    >
                      <span className="cal-day-num">{day}</span>
                      {dayEvents.length > 0 && (
                        <div className="cal-day-pills">
                          {dayEvents.slice(0, 2).map((ev) => (
                            <span
                              key={ev.id}
                              className={`cal-event-pill ${
                                ev.status === 'rescheduled'
                                  ? 'rescheduled'
                                  : ev.source === 'interview' || ev.eventType?.includes('interview')
                                  ? 'interview'
                                  : ''
                              }`}
                              title={`${ev.time} ${ev.title}`}
                            >
                              {ev.title}
                            </span>
                          ))}
                          {dayEvents.length > 2 && (
                            <span style={{ fontSize: 10, fontWeight: 700, color: '#1d4ed8' }}>
                              +{dayEvents.length - 2} more
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="week-view">
              {agendaEvents.length === 0 ? (
                <Empty title="No scheduled events" text="Assigned tests, interviews, and campus talks appear here." />
              ) : (
                agendaEvents.map((e) => (
                  <div
                    className="week-event"
                    key={e.id}
                    onClick={() => setActiveEvent(e)}
                    style={{ cursor: 'pointer' }}
                  >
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
              <h2>{selectedDay ? `Schedule for ${selectedDay}` : 'Scheduled Work & Interviews'}</h2>
              <p>Tests, interviews, and drive rounds synced to your calendar</p>
            </div>
            <span className="tag blue">{agendaEvents.length}</span>
          </div>
          {agendaEvents.length === 0 ? (
            <Empty
              title={selectedDay ? 'No work scheduled on this day' : 'No upcoming work scheduled'}
              text="Interviews, online assessments, and placement talks assigned to you appear here."
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {agendaEvents.map((ev) => {
                const isUrl = /^https?:\/\//i.test(ev.locationOrLink || '');
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setActiveEvent(ev)}
                    style={{
                      textAlign: 'left',
                      width: '100%',
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid #e2e8f0',
                      background: '#f8fafc',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <b style={{ fontSize: 13.5, color: '#0b1e3d' }}>{ev.title}</b>
                      <span className={`tag ${ev.status === 'rescheduled' ? 'orange' : 'blue'}`}>
                        {ev.status || ev.kind}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: '#475569', marginTop: 4 }}>
                      {ev.date} • {ev.time}
                    </div>
                    <div style={{ fontSize: 12, color: '#1d4ed8', marginTop: 2, display: 'flex', alignItems: 'center', gap: 5 }}>
                      {isUrl ? <Video size={13} /> : <MapPin size={13} />}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ev.locationOrLink}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {activeEvent && (
        <div
          className="ach-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveEvent(null)}
        >
          <div className="ach-modal-card" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="ach-modal-top">
              <span className={`tag ${activeEvent.status === 'rescheduled' ? 'orange' : 'blue'}`}>
                {activeEvent.status || activeEvent.kind}
              </span>
              <button
                type="button"
                className="ach-icon-ctrl"
                onClick={() => setActiveEvent(null)}
                aria-label="Close event details"
              >
                <X size={16} />
              </button>
            </div>
            <h2 style={{ marginTop: 10 }}>{activeEvent.title}</h2>
            {activeEvent.companyName && (
              <p style={{ margin: '4px 0 0', color: '#475569', fontSize: 13 }}>{activeEvent.companyName}</p>
            )}
            <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
              <div>
                <CalendarDays size={14} style={{ display: 'inline', marginRight: 6 }} />
                <b>Date:</b> {activeEvent.date}
              </div>
              <div>
                <Clock size={14} style={{ display: 'inline', marginRight: 6 }} />
                <b>Time:</b> {activeEvent.time}
              </div>
              <div>
                <MapPin size={14} style={{ display: 'inline', marginRight: 6 }} />
                <b>Venue / Link:</b>{' '}
                {/^https?:\/\//i.test(activeEvent.locationOrLink) ? (
                  <a href={activeEvent.locationOrLink} target="_blank" rel="noreferrer" className="text-link">
                    {activeEvent.locationOrLink}
                  </a>
                ) : (
                  activeEvent.locationOrLink
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function AchievementsCarousel({ list }: { list: Achievement[] }) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [slideDir, setSlideDir] = useState<'next' | 'prev'>('next');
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
      setSlideDir('next');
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

  const currentIdx = activeIdx % list.length;
  const current = list[currentIdx];

  const goPrev = () => {
    setSlideDir('prev');
    setActiveIdx((prev) => (prev - 1 + list.length) % list.length);
  };

  const goNext = () => {
    setSlideDir('next');
    setActiveIdx((prev) => (prev + 1) % list.length);
  };

  const goTo = (idx: number) => {
    setSlideDir(idx >= currentIdx ? 'next' : 'prev');
    setActiveIdx(idx);
  };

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
              {currentIdx + 1} / {list.length}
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
              onClick={goPrev}
              aria-label="Previous achievement"
            >
              <ChevronLeft size={18} />
            </button>
          )}

          <button
            key={`${current.id}-${currentIdx}`}
            type="button"
            className={`ach-image-btn ach-slide-${slideDir}`}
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
              onClick={goNext}
              aria-label="Next achievement"
            >
              <ChevronRight size={18} />
            </button>
          )}

          {list.length > 1 && (
            <div className="ach-progress-track" aria-hidden="true">
              <span
                key={`prog-${currentIdx}`}
                className={`ach-progress-fill ${paused || selected ? 'paused' : ''}`}
              />
            </div>
          )}
        </div>

        <div key={`cap-${current.id}-${currentIdx}`} className="ach-caption-bar ach-caption-enter">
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
                  aria-selected={idx === currentIdx}
                  aria-label={item.title}
                  className={idx === currentIdx ? 'active' : ''}
                  onClick={() => goTo(idx)}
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
  const { notify: pushNotification } = useNotificationCenter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    if (!message) return;
    pushNotification({
      title: isError ? 'Hackathon Notice' : 'Hackathons',
      message,
      module: 'Hackathons',
      variant: isError ? 'error' : 'success',
    });
    const t = window.setTimeout(() => setMessage(''), 3000);
    return () => window.clearTimeout(t);
  }, [message, isError, pushNotification]);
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
  const navigate = useNavigate();

  const cgpa = profile?.cgpa ?? 0;
  const batch = profile?.batch ?? 'Not assigned';
  const department = profile?.department || profile?.branch || 'Not assigned';
  const backlogs = profile?.activeBacklogs ?? 0;
  const tenth = profile?.tenthPercent ?? 0;
  const twelfth = profile?.twelfthPercent ?? 0;

  const evaluated = opportunities.map((o) => ({
    opportunity: o,
    ...evaluateDriveForStudent(o, {
      cgpa,
      activeBacklogs: backlogs,
      batch,
      department,
      tenthPercent: tenth,
      twelfthPercent: twelfth,
      placementStatus: profile?.placementStatus,
    }),
  }));

  const eligibleCount = evaluated.filter((e) => e.eligible).length;
  const anyEligible = eligibleCount > 0;
  const lockedStyle = {
    backgroundColor: '#f1f5f9',
    color: '#475569',
    cursor: 'not-allowed',
  } as const;

  return (
    <>
      <PageHeader
        kicker="KNOW YOUR FIT"
        title="Eligibility checker"
        description="Evaluated automatically against every live company slot using your Admin-verified record."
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
              <h2>Verified Academic Record (Admin-Managed)</h2>
              <p>Read-only metrics maintained by the Placement Cell Admin.</p>
            </div>
            <span className="verified">
              <CheckCircle2 size={15} /> {profile?.verificationStatus ?? 'pending'}
            </span>
          </div>
          <label>
            Current CGPA (Admin-Managed)
            <input value={cgpa} disabled style={lockedStyle} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label>
              Academic batch (Admin-Assigned)
              <input value={batch} disabled style={lockedStyle} />
            </label>
            <label>
              Department (Admin-Assigned)
              <input value={department} disabled style={lockedStyle} />
            </label>
          </div>
          <label>
            Active backlogs (Admin-Managed)
            <input value={backlogs} disabled style={lockedStyle} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label>
              10th % (Admin-Managed)
              <input value={`${tenth}%`} disabled style={lockedStyle} />
            </label>
            <label>
              12th % (Admin-Managed)
              <input value={`${twelfth}%`} disabled style={lockedStyle} />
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
              ? 'Your verified academic metrics satisfy the criteria for the slots highlighted below.'
              : 'Your verified academic metrics do not currently satisfy the open slot thresholds.'}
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
  const { notify: pushNotification } = useNotificationCenter();
  const [form, setForm] = useState<StudentRecord | null>(profile);
  const [skillsInput, setSkillsInput] = useState(profile?.skills.join(', ') ?? '');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [certUploading, setCertUploading] = useState<'tenth' | 'twelfth' | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; fileName: string; url: string } | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    if (!statusMsg) return;
    pushNotification({
      title: isError ? 'Profile Error' : 'Profile Updated',
      message: statusMsg,
      module: 'Student Profile',
      variant: isError ? 'error' : 'success',
    });
    const t = setTimeout(() => setStatusMsg(''), 3000);
    return () => clearTimeout(t);
  }, [statusMsg, isError, pushNotification]);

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
              name === 'projectsCount' || name === 'certificationsCount' ? Number(value) : value,
          }
        : prev
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form || saving) return;
    setStatusMsg('');
    setIsError(false);

    const { githubUrl, linkedinUrl, ...extraCustom } = customValues;
    const effectiveLinkedin = (linkedinUrl ?? form.linkedinUrl ?? '').trim();
    const effectiveGithub = (githubUrl ?? form.githubUrl ?? '').trim();

    const validationErr =
      (form.phone.trim() && !isValidPhone(form.phone)
        ? 'Phone number must contain 7 to 15 digits.'
        : null) ||
      validateNumberBounds(Number(form.projectsCount ?? 0), 'Projects count', 0, 100, { integer: true }) ||
      validateNumberBounds(Number(form.certificationsCount ?? 0), 'Certifications count', 0, 100, {
        integer: true,
      }) ||
      (effectiveLinkedin && !isValidHttpUrl(effectiveLinkedin)
        ? 'LinkedIn URL must start with http:// or https://.'
        : null) ||
      (effectiveGithub && !isValidHttpUrl(effectiveGithub)
        ? 'GitHub URL must start with http:// or https://.'
        : null);

    if (validationErr) {
      setIsError(true);
      setStatusMsg(validationErr);
      return;
    }

    setSaving(true);
    try {
      const updated = await updateStudentProfile({
        phone: (form.phone ?? '').trim(),
        section: (form.section ?? '').trim(),
        degree: (form.degree ?? '').trim(),
        university: (form.university ?? '').trim(),
        projectsCount: Number(form.projectsCount ?? 0),
        certificationsCount: Number(form.certificationsCount ?? 0),
        skills: skillsInput
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        linkedinUrl: effectiveLinkedin,
        githubUrl: effectiveGithub,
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

  const handleCertUpload = async (kind: 'tenth' | 'twelfth', e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setIsError(true);
      setStatusMsg('Only PDF (.pdf) certificate files are accepted.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setIsError(true);
      setStatusMsg('Certificate PDF exceeds the 10 MB maximum file size.');
      return;
    }
    setCertUploading(kind);
    setStatusMsg('');
    setIsError(false);
    try {
      const updated = await uploadStudentCertificate(kind, file);
      setProfile(updated);
      setForm(updated);
      setStatusMsg(`${kind === 'tenth' ? '10th' : '12th'} marksheet PDF uploaded.`);
    } catch (err) {
      setIsError(true);
      setStatusMsg(err instanceof Error ? err.message : 'Certificate upload failed');
    } finally {
      setCertUploading(null);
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
                  Full name (Admin-Assigned)
                  <input
                    value={form.fullName}
                    disabled
                    title="Full name is maintained by the Placement Cell Admin."
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed' }}
                  />
                </label>
                <label>
                  UAI ID / Roll Number (Admin-Assigned)
                  <input
                    value={form.rollNumber}
                    disabled
                    title="UAI ID / Roll Number is maintained by the Placement Cell Admin."
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed' }}
                  />
                </label>
                <label>
                  Email address
                  <input
                    value={form.email}
                    disabled
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed' }}
                  />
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
                  CGPA (Admin-Managed)
                  <input
                    value={form.cgpa}
                    disabled
                    title="CGPA is verified and updated exclusively by the Placement Cell Admin."
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed' }}
                  />
                </label>
                <label>
                  Active backlogs (Admin-Managed)
                  <input
                    value={form.activeBacklogs}
                    disabled
                    title="Active backlogs are verified and updated exclusively by the Placement Cell Admin."
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed' }}
                  />
                </label>
                <label>
                  10th % (Admin-Managed)
                  <input
                    value={form.tenthPercent}
                    disabled
                    title="10th percentage is verified and updated exclusively by the Placement Cell Admin."
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed' }}
                  />
                </label>
                <label>
                  12th % (Admin-Managed)
                  <input
                    value={form.twelfthPercent}
                    disabled
                    title="12th percentage is verified and updated exclusively by the Placement Cell Admin."
                    style={{ backgroundColor: '#f1f5f9', color: '#475569', cursor: 'not-allowed' }}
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
              <p>Keep academic scores, certificates, and resume updated for recruiter slot matching.</p>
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
                      onClick={() =>
                        setPreviewDoc({
                          title: 'Default Profile Resume PDF',
                          fileName: `${form.rollNumber || 'student'}_resume.pdf`,
                          url: form.resumeUrl!,
                        })
                      }
                    >
                      <Eye size={13} /> Preview PDF
                    </button>
                    <button
                      type="button"
                      className="text-link"
                      style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                      onClick={() => void downloadPdfFile(form.resumeUrl!, `${form.rollNumber || 'student'}_resume.pdf`)}
                    >
                      <Download size={13} /> Download
                    </button>
                  </div>
                )}
              </div>
              <label className="upload-link">
                {uploading ? 'Uploading...' : 'Upload PDF'}
                <input type="file" accept=".pdf,application/pdf" onChange={(e) => void handleResumeUpload(e)} />
              </label>
            </div>

            <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 15 }}>Academic Certificates (PDF)</h2>
              {(
                [
                  {
                    kind: 'tenth' as const,
                    label: '10th Certificate / Marksheet',
                    url: form.tenthCertificateUrl,
                    path: form.tenthCertificateStoragePath,
                    fileName: `${form.rollNumber || 'student'}_10th_certificate.pdf`,
                  },
                  {
                    kind: 'twelfth' as const,
                    label: '12th Certificate / Marksheet',
                    url: form.twelfthCertificateUrl,
                    path: form.twelfthCertificateStoragePath,
                    fileName: `${form.rollNumber || 'student'}_12th_certificate.pdf`,
                  },
                ]
              ).map((cert) => (
                <div
                  key={cert.kind}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: 10,
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    background: '#f8fafc',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <b style={{ display: 'block', fontSize: 12.5, color: '#0b1e3d' }}>{cert.label}</b>
                    <small
                      style={{
                        display: 'block',
                        color: '#64748b',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {certUploading === cert.kind
                        ? 'Uploading PDF...'
                        : cert.path
                        ? 'PDF uploaded'
                        : 'No certificate uploaded'}
                    </small>
                    {isSafeHttpPdfUrl(cert.url) && (
                      <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                        <button
                          type="button"
                          className="text-link"
                          style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          onClick={() =>
                            setPreviewDoc({
                              title: cert.label,
                              fileName: cert.fileName,
                              url: cert.url!,
                            })
                          }
                        >
                          <Eye size={12} /> View PDF
                        </button>
                        <button
                          type="button"
                          className="text-link"
                          style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', fontSize: 11.5, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                          onClick={() => void downloadPdfFile(cert.url!, cert.fileName)}
                        >
                          <Download size={12} /> Download
                        </button>
                      </div>
                    )}
                  </div>
                  <label className="upload-link" style={{ position: 'static', fontSize: 11, padding: '5px 10px' }}>
                    {certUploading === cert.kind ? 'Uploading...' : 'Upload PDF'}
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={(e) => void handleCertUpload(cert.kind, e)}
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>
      </form>
      <PdfPreviewModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title || 'Document Preview'}
        fileName={previewDoc?.fileName || 'document.pdf'}
        url={previewDoc?.url}
      />
      {statusMsg && (
        <div className={`toast ${isError ? 'error' : ''}`}>
          <CheckCircle2 size={18} /> {statusMsg}
        </div>
      )}
    </>
  );
}

function StudentNotifications() {
  const { notifications, markRead } = useStudentWorkspace();
  const { history, unreadCount: sessionUnread, markRead: markSessionRead, markAllRead: markAllSessionRead } =
    useNotificationCenter();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const combined = useMemo(() => {
    const dbItems = notifications.map((n) => ({
      id: n.id,
      source: 'portal' as const,
      title: n.title,
      message: n.message,
      category: n.category,
      createdAt: n.createdAt,
      isRead: n.isRead,
    }));
    const localItems = history.map((h) => ({
      id: h.id,
      source: 'session' as const,
      title: h.title,
      message: h.message,
      category: h.module || 'Activity',
      createdAt: h.createdAt,
      isRead: h.read,
    }));
    return [...localItems, ...dbItems].sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [notifications, history]);

  const unreadTotal = notifications.filter((n) => !n.isRead).length + sessionUnread;
  const visible = filter === 'unread' ? combined.filter((n) => !n.isRead) : combined;

  const handleMarkAll = async () => {
    markAllSessionRead();
    await Promise.all(notifications.filter((n) => !n.isRead).map((n) => markRead(n.id)));
  };

  return (
    <>
      <PageHeader
        kicker="ALERTS & ACTIVITY"
        title="Notifications History"
        description="Complete archive of placement updates, eligibility invitations, interview alerts, and portal confirmations."
        action={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="segmented">
              <button
                type="button"
                className={filter === 'all' ? 'selected' : ''}
                onClick={() => setFilter('all')}
              >
                All ({combined.length})
              </button>
              <button
                type="button"
                className={filter === 'unread' ? 'selected' : ''}
                onClick={() => setFilter('unread')}
              >
                Unread ({unreadTotal})
              </button>
            </div>
            {unreadTotal > 0 && (
              <StudentButton variant="outline" onClick={() => void handleMarkAll()}>
                Mark all read
              </StudentButton>
            )}
          </div>
        }
      />

      <div className="card notification-card">
        {visible.length === 0 ? (
          <Empty
            title="No notifications yet"
            text="Eligibility invitations, round updates, and interview schedule alerts will remain stored here."
          />
        ) : (
          visible.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`notification ${!item.isRead ? 'new' : ''}`}
              onClick={() => {
                if (item.source === 'portal') void markRead(item.id);
                else markSessionRead(item.id);
              }}
            >
              <div className="notification-icon opportunity">
                <Bell size={16} />
              </div>
              <div>
                <b>{item.title}</b>
                <p>{item.message}</p>
                <small>
                  {new Date(item.createdAt).toLocaleString('en-IN')} • {item.category}
                </small>
              </div>
            </button>
          ))
        )}
      </div>
    </>
  );
}

function Preparation() {
  const { guidelines } = useStudentWorkspace();
  const publishedGuidelines = useMemo(
    () => guidelines.filter((g) => g.isPublishedToStudents),
    [guidelines]
  );
  const activePdfGuidelines = useMemo(
    () => publishedGuidelines.filter((g) => isSafeHttpPdfUrl(g.attachmentUrl)),
    [publishedGuidelines]
  );

  if (publishedGuidelines.length === 0) {
    return (
      <Empty
        title="No placement guidelines PDF uploaded yet"
        text="Official Placement Cell policy guidelines will appear directly on this page once uploaded by Admin."
      />
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {activePdfGuidelines.length > 0 ? (
        activePdfGuidelines.map((g) => (
          <div
            key={g.id}
            className="card"
            style={{
              padding: 0,
              overflow: 'hidden',
              borderRadius: 14,
              border: '1px solid #dbe4f0',
              background: '#f8fafc',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 14px',
                background: '#ffffff',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#0b1e3d' }}>
                <FileText size={15} color="#1d4ed8" />
                {g.attachmentFileName || g.title || 'Placement Guidelines.pdf'}
              </span>
              <StudentButton
                onClick={() =>
                  void downloadPdfFile(
                    g.attachmentUrl!,
                    g.attachmentFileName || `${g.title || 'placement_guidelines'}.pdf`
                  )
                }
              >
                <Download size={14} /> Download PDF
              </StudentButton>
            </div>
            <iframe
              src={withoutPdfSidebarUrl(g.attachmentUrl!)}
              title={g.title || 'Placement Guidelines PDF'}
              style={{
                display: 'block',
                width: '100%',
                height: 'calc(100vh - 190px)',
                minHeight: 600,
                border: 0,
              }}
            />
          </div>
        ))
      ) : (
        publishedGuidelines.map((g) => (
          <div className="card" key={g.id} style={{ padding: 20 }}>
            <pre
              style={{
                whiteSpace: 'pre-wrap',
                fontFamily: 'inherit',
                fontSize: 14,
                lineHeight: 1.65,
                color: '#1e293b',
                margin: 0,
              }}
            >
              {g.content || g.summary}
            </pre>
          </div>
        ))
      )}
    </div>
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
  const [interviews, setInterviews] = useState<StudentInterviewItem[]>([]);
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
        fetchStudentInterviews(),
        fetchStudentEvents(),
        fetchStudentNotifications(),
        fetchStudentHackathons(),
        fetchMyHackathonRegistrations(),
        fetchStudentAchievements(),
        fetchPublishedGuidelines(),
      ]);
      const [profR, opsR, appsR, pipeR, ivR, evtsR, notifsR, hacksR, regsR, achsR, guidesR] = results;
      if (profR.status === 'fulfilled') setProfile(profR.value);
      if (opsR.status === 'fulfilled') setOpportunities(opsR.value);
      if (appsR.status === 'fulfilled') setApplications(appsR.value);
      if (pipeR.status === 'fulfilled') setPipeline(pipeR.value);
      if (ivR.status === 'fulfilled') setInterviews(ivR.value);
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
        const firstSecondaryErr = [opsR, appsR, pipeR, ivR, evtsR, hacksR, guidesR].find(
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
    interviews,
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
              <Route path="/interviews" element={<Interviews />} />
              <Route path="/calendar" element={<Calendar />} />
              <Route path="/notifications" element={<StudentNotifications />} />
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
