import { useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Code2,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  fetchStudentEvents,
  fetchStudentHackathons,
  fetchStudentOpportunities,
  getApplications,
  getMergedEvents,
  getMergedHackathons,
  getMergedOpportunities,
  getProfile,
  notifications,
  resources,
  saveProfile,
  submitStudentApplication,
  type StudentEvent,
  type StudentHackathon,
  type StudentOpportunity,
} from './studentMockApi';
import './student-portal.css';

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/opportunities', label: 'Opportunities', icon: BriefcaseBusiness },
  { to: '/calendar', label: 'Calendar & alerts', icon: CalendarDays },
  { to: '/hackathons', label: 'Hackathons Hub', icon: Zap },
  { to: '/eligibility', label: 'Eligibility checker', icon: ShieldCheck },
  { to: '/preparation', label: 'Interview prep', icon: BookOpen },
];

function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, switchDemoRole } = useAuth();
  const profile = getProfile();
  const current = nav.find((x) => x.to === location.pathname)?.label || 'My profile';

  const initials = profile.name
    .split(' ')
    .map((p: string) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="app-shell">
      <aside className={open ? 'sidebar open' : 'sidebar'}>
        <div className="brand">
          <div className="brand-mark">
            CX<span />
          </div>
          <div>
            <strong>ConnectX</strong>
            <small>Student Portal</small>
          </div>
          <button type="button" className="icon-btn mobile-close" onClick={() => setOpen(false)}>
            <X size={18} />
          </button>
        </div>

        <div className="student-chip">
          <div className="avatar">{initials}</div>
          <div>
            <b>{profile.name}</b>
            <small>{profile.branch}</small>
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
              <b>Need help?</b>
              <small>Ask the placement cell</small>
            </div>
          </div>
          <small>ConnectX v1.0 • UAI</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button type="button" className="icon-btn mobile-menu" onClick={() => setOpen(true)}>
            <Menu size={20} />
          </button>
          <div>
            <span className="eyebrow">Universal AI University</span>
            <b className="crumb">/ {current}</b>
          </div>
          <div className="top-actions">
            <span className="status-dot">
              <span /> Student mode
            </span>
            <button
              type="button"
              className="switch-portal-btn"
              onClick={() => {
                void switchDemoRole('super_admin').then(() => navigate('/dashboard'));
              }}
              title="Switch to Admin Portal view"
            >
              <ArrowLeftRight size={14} /> Admin Portal
            </button>
            <button type="button" className="icon-btn" aria-label="Notifications">
              <Bell size={19} />
              <i>2</i>
            </button>
            <NavLink to="/profile" className="top-profile">
              <div className="avatar small">{initials}</div>
              <span>{profile.name.split(' ')[0]}</span>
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
}: {
  children: ReactNode;
  variant?: string;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  form?: string;
}) {
  return (
    <button type={type} form={form} className={`btn ${variant}`} onClick={onClick}>
      {children}
    </button>
  );
}

function PageHeader({
  kicker,
  title,
  description,
  action,
}: {
  kicker: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-header">
      <div>
        <div className="kicker">{kicker}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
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

function OpportunityCard({ opportunity: o }: { opportunity: StudentOpportunity }) {
  const [message, setMessage] = useState('');
  const [applied, setApplied] = useState(() => getApplications().includes(o.id));

  return (
    <div className="op-card">
      <div className="company-logo">{o.company.slice(0, 1)}</div>
      <div className="op-main">
        <div className="op-title">
          <div>
            <b>{o.role}</b>
            <small>
              {o.company} • {o.location}
            </small>
          </div>
          <span className="tag green">{o.type}</span>
        </div>
        <p>{o.description}</p>
        <div className="op-meta">
          <span>
            <ShieldCheck size={14} /> CGPA {o.cgpa}+
          </span>
          <span>
            <Zap size={14} /> {o.mode}
          </span>
          <span>
            <CalendarDays size={14} /> Due {o.deadline}
          </span>
        </div>
        <div className="op-footer">
          <strong>{o.package}</strong>
          <StudentButton
            variant={applied ? 'muted' : ''}
            onClick={() => {
              void submitStudentApplication(o).then((res) => {
                setMessage(res.message);
                if (res.ok) setApplied(true);
              });
            }}
          >
            {applied ? 'Applied' : 'Apply now'}
          </StudentButton>
        </div>
        {message && <small className="success-text">{message}</small>}
      </div>
    </div>
  );
}

function Dashboard() {
  const p = getProfile();
  const navigate = useNavigate();
  const [opportunities, setOpportunities] = useState<StudentOpportunity[]>(() => getMergedOpportunities());
  const [events, setEvents] = useState<StudentEvent[]>(() => getMergedEvents());
  const [hackathons, setHackathons] = useState<StudentHackathon[]>(() => getMergedHackathons());
  const appsCount = getApplications().length;

  useEffect(() => {
    void Promise.all([
      fetchStudentOpportunities(),
      fetchStudentEvents(),
      fetchStudentHackathons(),
    ]).then(([ops, evs, hks]) => {
      setOpportunities(ops);
      setEvents(evs);
      setHackathons(hks);
    });
  }, []);

  return (
    <>
      <PageHeader
        kicker="STUDENT DASHBOARD"
        title={`Good morning, ${p.name.split(' ')[0]} 👋`}
        description="Your placement journey, organized in one place."
        action={
          <StudentButton onClick={() => navigate('/profile')}>
            <UserRound size={16} /> Complete profile
          </StudentButton>
        }
      />

      <div className="banner">
        <div className="banner-icon">
          <Sparkles size={22} />
        </div>
        <div>
          <b>Your profile is looking strong</b>
          <p>Complete the last {100 - p.profileCompletion}% to stand out to recruiters and unlock more opportunities.</p>
        </div>
        <div className="progress-wrap">
          <strong>{p.profileCompletion}%</strong>
          <div className="progress">
            <span style={{ width: `${p.profileCompletion}%` }} />
          </div>
          <small>Profile completion</small>
        </div>
      </div>

      <section className="stats-grid">
        <Stat
          icon={BriefcaseBusiness}
          label="Applications"
          value={appsCount}
          meta="Submitted via ConnectX"
          tone="blue"
        />
        <Stat
          icon={CheckCircle2}
          label="Eligible drives"
          value={opportunities.filter((o) => Number(p.cgpa) >= o.cgpa).length}
          meta="Based on your profile"
          tone="green"
        />
        <Stat
          icon={CalendarDays}
          label="Upcoming events"
          value={events.length}
          meta="Placement schedule"
          tone="purple"
        />
        <Stat
          icon={Zap}
          label="Hackathons"
          value={hackathons.filter((h) => h.status !== 'Completed').length}
          meta="Registration open"
          tone="orange"
        />
      </section>

      <div className="dashboard-grid">
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Upcoming schedule</h2>
              <p>Stay ahead of every placement milestone.</p>
            </div>
            <NavLink to="/calendar" className="text-link">
              View calendar <ChevronRight size={15} />
            </NavLink>
          </div>
          {events.slice(0, 3).map((e, idx) => (
            <div className="event-row" key={`${e.date}-${idx}`}>
              <div className={`date-box ${e.color}`}>
                <b>{new Date(e.date).toLocaleDateString('en-IN', { day: '2-digit' })}</b>
                <small>{new Date(e.date).toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()}</small>
              </div>
              <div>
                <b>{e.title}</b>
                <small>
                  {e.kind} • {e.time}
                </small>
              </div>
              <ChevronRight size={17} />
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h2>Recent notifications</h2>
              <p>Updates from your placement cell.</p>
            </div>
            <NavLink to="/calendar" className="text-link">
              See all <ChevronRight size={15} />
            </NavLink>
          </div>
          {notifications.slice(0, 3).map((n) => (
            <div className="notice-row" key={n.id}>
              <span className={`notice-dot ${n.unread ? 'unread' : ''}`} />
              <div>
                <b>{n.title}</b>
                <small>
                  {n.time} • {n.type}
                </small>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="section-title">
        <div>
          <h2>Recommended for you</h2>
          <p>Opportunities matched to your profile.</p>
        </div>
        <NavLink to="/opportunities" className="text-link">
          Explore all <ChevronRight size={15} />
        </NavLink>
      </div>
      <div className="opportunity-grid">
        {opportunities.slice(0, 2).map((o) => (
          <OpportunityCard key={o.id} opportunity={o} />
        ))}
      </div>
    </>
  );
}

function Opportunities() {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('All');
  const [opportunities, setOpportunities] = useState<StudentOpportunity[]>(() => getMergedOpportunities());

  useEffect(() => {
    void fetchStudentOpportunities().then(setOpportunities);
  }, []);

  const filtered = opportunities.filter(
    (o) =>
      (o.role + o.company + o.domain).toLowerCase().includes(query.toLowerCase()) &&
      (type === 'All' || o.type === type)
  );
  const appsCount = getApplications().length;

  return (
    <>
      <PageHeader
        kicker="PLACEMENT CENTER"
        title="Internships & placements"
        description="Discover roles that match your skills, goals, and eligibility."
        action={
          <StudentButton>
            <FileText size={16} /> My applications <span className="count-pill">{appsCount}</span>
          </StudentButton>
        }
      />
      <div className="filterbar">
        <div className="searchbox">
          <Search size={18} />
          <input
            placeholder="Search roles, companies, or domains"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option>All</option>
          <option>Internship</option>
          <option>Full-time</option>
        </select>
        <button type="button" className="filter-button">
          <Settings2 size={17} /> More filters
        </button>
      </div>
      <div className="results-line">
        <span>{filtered.length} opportunities available</span>
        <span>
          Sorted by <b>Recommended</b>
        </span>
      </div>
      <div className="list-stack">
        {filtered.map((o) => (
          <OpportunityCard key={o.id} opportunity={o} />
        ))}
        {!filtered.length && (
          <Empty title="No opportunities found" text="Try a different search or filter." />
        )}
      </div>
    </>
  );
}

function Calendar() {
  const [view, setView] = useState('Month');
  const [read, setRead] = useState(notifications);
  const [events, setEvents] = useState<StudentEvent[]>(() => getMergedEvents());
  const days = Array.from({ length: 35 }, (_, i) => i - 1);

  useEffect(() => {
    void fetchStudentEvents().then(setEvents);
  }, []);

  return (
    <>
      <PageHeader
        kicker="STAY ORGANIZED"
        title="Calendar & notifications"
        description="Never miss a deadline, interview, or placement workshop."
        action={
          <div className="segmented">
            {['Month', 'Week'].map((x) => (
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
              <h2>December 2026</h2>
              <p>
                {view} view • {events.length} upcoming events
              </p>
            </div>
            <div className="calendar-arrows">
              <button type="button">‹</button>
              <button type="button">›</button>
            </div>
          </div>
          <div className="weekdays">
            {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          {view === 'Month' ? (
            <div className="calendar-grid">
              {days.map((d, i) => {
                const date = d < 1 ? 28 + d : d;
                const event = events.find((e) => Number(e.date.slice(-2)) === date);
                return (
                  <div
                    key={i}
                    className={`calendar-day ${d < 1 ? 'muted' : ''}${event ? ' has-event' : ''}`}
                  >
                    <span>{date}</span>
                    {event && <i className={event.color} />}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="week-view">
              {events.slice(0, 4).map((e, idx) => (
                <div className="week-event" key={`${e.date}-${idx}`}>
                  <b>{new Date(e.date).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' })}</b>
                  <span className={e.color}>{e.title}</span>
                  <small>{e.time}</small>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card notification-card">
          <div className="card-head">
            <div>
              <h2>Notifications</h2>
              <p>Placement cell updates</p>
            </div>
            <span className="unread-label">{read.filter((x) => x.unread).length} unread</span>
          </div>
          {read.map((n) => (
            <button
              type="button"
              className={`notification ${n.unread ? 'new' : ''}`}
              key={n.id}
              onClick={() => setRead(read.map((x) => (x.id === n.id ? { ...x, unread: false } : x)))}
            >
              <div className={`notification-icon ${n.type.toLowerCase()}`}>
                <Bell size={16} />
              </div>
              <div>
                <b>{n.title}</b>
                <p>{n.text}</p>
                <small>{n.time}</small>
              </div>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function Hackathons() {
  const [query, setQuery] = useState('');
  const [hackathons, setHackathons] = useState<StudentHackathon[]>(() => getMergedHackathons());

  useEffect(() => {
    void fetchStudentHackathons().then(setHackathons);
  }, []);

  const list = hackathons.filter((h) =>
    (h.title + h.org + h.tags.join(' ')).toLowerCase().includes(query.toLowerCase())
  );

  return (
    <>
      <PageHeader
        kicker="LEARN • BUILD • LEAD"
        title="Hackathons Hub"
        description="Find your next challenge, build with a team, and get noticed."
        action={
          <StudentButton>
            <Zap size={16} /> My registrations
          </StudentButton>
        }
      />
      <div className="feature-strip">
        <div>
          <Sparkles size={19} />
          <b>Build something meaningful</b>
          <span>{hackathons.filter((h) => h.status !== 'Completed').length} hackathons are currently open for registration.</span>
        </div>
        <div className="searchbox">
          <Search size={17} />
          <input placeholder="Search hackathons" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>
      <div className="hack-grid">
        {list.map((h) => (
          <div className="hack-card" key={h.id}>
            <div className={`hack-banner ${h.status === 'Completed' ? 'done' : ''}`}>
              <span className="tag light">{h.status}</span>
              <Zap size={42} />
            </div>
            <div className="hack-body">
              <div className="hack-org">{h.org}</div>
              <h2>{h.title}</h2>
              <p>{h.description}</p>
              <div className="hack-details">
                <span>
                  <CalendarDays size={15} /> {h.date}
                </span>
                <span>
                  <Users size={15} /> {h.mode}
                </span>
                <span>
                  <ShieldCheck size={15} /> {h.eligibility}
                </span>
              </div>
              <div className="tag-row">
                {h.tags.map((t) => (
                  <span className="tag" key={t}>
                    {t}
                  </span>
                ))}
              </div>
              <div className="hack-footer">
                <small>
                  Register by <b>{h.deadline}</b>
                </small>
                <StudentButton variant={h.status === 'Completed' ? 'muted' : ''}>
                  {h.status === 'Completed' ? 'View recap' : 'Register now'}
                </StudentButton>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Eligibility() {
  const p = getProfile();
  const [opportunities, setOpportunities] = useState<StudentOpportunity[]>(() => getMergedOpportunities());
  const [cgpa, setCgpa] = useState(p.cgpa);
  const [batch, setBatch] = useState(p.year || '2023-2027');
  const [backlogs, setBacklogs] = useState(p.backlogs);
  const result = Number(cgpa) >= 8 && Number(backlogs) === 0;

  useEffect(() => {
    void fetchStudentOpportunities().then(setOpportunities);
  }, []);

  return (
    <>
      <PageHeader
        kicker="KNOW YOUR FIT"
        title="Eligibility checker"
        description="Check your profile against active placement and internship drives."
        action={
          <StudentButton>
            <ShieldCheck size={16} /> How it works
          </StudentButton>
        }
      />
      <div className="eligibility-layout">
        <div className="card form-card">
          <div className="card-head">
            <div>
              <h2>Your profile inputs</h2>
              <p>We use these details to calculate eligibility.</p>
            </div>
            <span className="verified">
              <CheckCircle2 size={15} /> Verified
            </span>
          </div>
          <label>
            Current CGPA
            <input
              type="number"
              min="0"
              max="10"
              step="0.1"
              value={cgpa}
              onChange={(e) => setCgpa(Number(e.target.value))}
            />
          </label>
          <label>
            Year batch
            <select value={batch} onChange={(e) => setBatch(e.target.value)}>
              <option value="2023-2027">2023-2027</option>
              <option value="2024-2028">2024-2028</option>
              <option value="2025-2029">2025-2029</option>
            </select>
          </label>
          <label>
            Active backlogs
            <select value={backlogs} onChange={(e) => setBacklogs(Number(e.target.value))}>
              <option value="0">0 backlogs</option>
              <option value="1">1 backlog</option>
              <option value="2">2+ backlogs</option>
            </select>
          </label>
          <p className="form-note">
            <ShieldCheck size={15} /> Results update instantly as you edit your profile.
          </p>
        </div>

        <div className={`card result-card ${result ? 'eligible' : 'not-eligible'}`}>
          <div className="result-icon">{result ? <CheckCircle2 size={29} /> : <CircleHelp size={29} />}</div>
          <span className="kicker">CURRENT RESULT</span>
          <h2>{result ? 'You are eligible' : 'Eligibility needs attention'}</h2>
          <p>
            {result
              ? 'Your profile meets the criteria for active placement drives.'
              : 'One or more profile inputs do not meet the selected drive criteria.'}
          </p>
          <div className="criteria">
            <div className="criterion">
              <CheckCircle2 size={16} />
              <span>CGPA requirement</span>
              <b>{Number(cgpa) >= 8 ? 'Passed' : 'Needs 8.0+'}</b>
            </div>
            <div className="criterion">
              <CheckCircle2 size={16} />
              <span>Batch eligibility ({batch})</span>
              <b>Passed</b>
            </div>
            <div className="criterion">
              <CheckCircle2 size={16} />
              <span>Backlog criteria</span>
              <b>{Number(backlogs) === 0 ? 'Passed' : 'No active backlogs'}</b>
            </div>
          </div>
          <StudentButton variant="outline">View eligible drives</StudentButton>
        </div>
      </div>

      <div className="card drive-table">
        <div className="card-head">
          <div>
            <h2>Active drive criteria</h2>
            <p>Compare yourself against current opportunities.</p>
          </div>
        </div>
        {opportunities.map((o) => (
          <div className="drive-row" key={o.id}>
            <div className="company-logo">{o.company[0]}</div>
            <div>
              <b>{o.role}</b>
              <small>
                {o.company} • Min CGPA {o.cgpa}
              </small>
            </div>
            <span className={`tag ${Number(cgpa) >= o.cgpa ? 'green' : 'orange'}`}>
              {Number(cgpa) >= o.cgpa ? 'Eligible' : 'Improve profile'}
            </span>
            <ChevronRight size={16} />
          </div>
        ))}
      </div>
    </>
  );
}

function Profile() {
  const [p, setP] = useState(getProfile());
  const [saved, setSaved] = useState(false);

  const update = (e: ChangeEvent<HTMLInputElement>) => setP({ ...p, [e.target.name]: e.target.value });
  const save = (e: FormEvent) => {
    e.preventDefault();
    saveProfile(p);
    setSaved(true);
    setTimeout(() => setSaved(false), 2400);
  };

  return (
    <>
      <PageHeader
        kicker="YOUR ACCOUNT"
        title="Profile & resume"
        description="Keep your details current so recruiters see your best work."
        action={
          <StudentButton type="submit" form="profile-form">
            <CheckCircle2 size={16} /> Save changes
          </StudentButton>
        }
      />
      <form id="profile-form" onSubmit={save}>
        <div className="profile-grid">
          <div className="card profile-card">
            <div className="profile-hero">
              <div className="avatar large">AM</div>
              <div>
                <h2>{p.name}</h2>
                <p>
                  {p.id} • {p.branch}
                </p>
                <span className="verified">
                  <CheckCircle2 size={14} /> Profile verified
                </span>
              </div>
            </div>
            <div className="form-section">
              <h3>Personal information</h3>
              <div className="input-grid">
                <label>
                  Full name
                  <input name="name" value={p.name} onChange={update} />
                </label>
                <label>
                  Student ID
                  <input name="id" value={p.id} onChange={update} />
                </label>
                <label>
                  Email address
                  <input name="email" value={p.email} onChange={update} />
                </label>
                <label>
                  Phone number
                  <input name="phone" value={p.phone} onChange={update} />
                </label>
              </div>
            </div>
            <div className="form-section">
              <h3>Academic information</h3>
              <div className="input-grid">
                <label>
                  University
                  <input name="university" value={p.university} onChange={update} />
                </label>
                <label>
                  Degree
                  <input name="degree" value={p.degree} onChange={update} />
                </label>
                <label>
                  CGPA
                  <input name="cgpa" value={p.cgpa} onChange={update} />
                </label>
                <label>
                  Academic batch
                  <input name="year" value={p.year} onChange={update} />
                </label>
              </div>
            </div>
            <div className="form-section">
              <h3>Professional links</h3>
              <div className="input-grid">
                <label>
                  LinkedIn profile
                  <input placeholder="linkedin.com/in/your-name" />
                </label>
                <label>
                  GitHub profile
                  <input placeholder="github.com/your-name" />
                </label>
              </div>
            </div>
          </div>

          <div className="profile-side">
            <div className="card completion-card">
              <h2>Profile strength</h2>
              <div className="donut">
                <strong>{p.profileCompletion}%</strong>
              </div>
              <p>Complete your profile to improve recruiter visibility.</p>
              <div className="strength-line">
                <span>Personal information</span>
                <b>Complete</b>
              </div>
              <div className="strength-line">
                <span>Academic records</span>
                <b>Complete</b>
              </div>
              <div className="strength-line">
                <span>Resume</span>
                <b className="orange-text">Add projects</b>
              </div>
            </div>

            <div className="card resume-card">
              <div className="file-icon">
                <FileText size={22} />
              </div>
              <div>
                <h2>Your resume</h2>
                <p>{p.resume || 'No resume uploaded'}</p>
              </div>
              <button type="button" className="icon-btn">
                <ChevronRight size={17} />
              </button>
              <label className="upload-link">
                Replace
                <input
                  type="file"
                  accept=".pdf"
                  onChange={(e) =>
                    e.target.files?.[0] && setP({ ...p, resume: e.target.files[0].name })
                  }
                />
              </label>
            </div>
          </div>
        </div>
      </form>
      {saved && (
        <div className="toast">
          <CheckCircle2 size={18} /> Profile changes saved
        </div>
      )}
    </>
  );
}

function Preparation() {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <>
      <PageHeader
        kicker="GET READY"
        title="Interview preparation"
        description="Practice with curated questions and resources for every round."
        action={
          <StudentButton>
            <BookOpen size={16} /> My study plan
          </StudentButton>
        }
      />
      <div className="prep-hero">
        <div>
          <span className="tag light">YOUR NEXT STEP</span>
          <h2>Small practice, big confidence.</h2>
          <p>Spend 20 minutes today sharpening the skills recruiters ask about most.</p>
          <StudentButton>
            Start a quick practice <ChevronRight size={16} />
          </StudentButton>
        </div>
        <div className="prep-score">
          <strong>68%</strong>
          <span>Readiness score</span>
          <div className="progress">
            <span style={{ width: '68%' }} />
          </div>
          <small>+12% this week</small>
        </div>
      </div>

      <div className="resource-grid">
        {resources.map((r, i) => (
          <div
            className="card resource-card"
            key={r.title}
            onClick={() => setOpen(open === i ? null : i)}
          >
            <div className={`resource-icon ${r.tone}`}>
              {r.icon === 'code' ? (
                <Code2 size={20} />
              ) : r.icon === 'users' ? (
                <Users size={20} />
              ) : r.icon === 'binary' ? (
                <Zap size={20} />
              ) : (
                <Sparkles size={20} />
              )}
            </div>
            <div>
              <h2>{r.title}</h2>
              <span>{r.count}</span>
            </div>
            <ChevronRight size={18} />
            {open === i && (
              <div className="resource-popover">
                {r.items.map((x) => (
                  <div key={x}>
                    <CheckCircle2 size={14} />
                    {x}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="card tips-card">
        <div>
          <span className="kicker">PLACEMENT CELL PLAYBOOK</span>
          <h2>Three habits that make interviews easier</h2>
        </div>
        <div className="tip">
          <b>01</b>
          <span>
            <strong>Tell a clear story</strong>
            <small>Use context, action, and result when answering behavioural questions.</small>
          </span>
        </div>
        <div className="tip">
          <b>02</b>
          <span>
            <strong>Think out loud</strong>
            <small>Interviewers value your approach even when the final answer changes.</small>
          </span>
        </div>
        <div className="tip">
          <b>03</b>
          <span>
            <strong>Ask thoughtful questions</strong>
            <small>Prepare two questions about the team, role, or learning curve.</small>
          </span>
        </div>
      </div>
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

export function StudentPortalApp() {
  return (
    <div className="student-portal-scope">
      <Shell>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/opportunities" element={<Opportunities />} />
          <Route path="/calendar" element={<Calendar />} />
          <Route path="/hackathons" element={<Hackathons />} />
          <Route path="/eligibility" element={<Eligibility />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/preparation" element={<Preparation />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
    </div>
  );
}
