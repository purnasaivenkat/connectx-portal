import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  GraduationCap,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  AnalyticsOverview,
  AuditLogEntry,
  CalendarEvent,
  PlacementDrive,
  StudentRecord,
} from '@/types';
import {
  analyticsService,
  calendarService,
  drivesService,
  settingsService,
  studentsService,
} from '@/services/api';
import { formatDate, formatDateTime } from '@/utils/formatters';
import { Badge, Button, Card, CardHeader, PageHeader, StatCard } from '@/components/ui';
import { useAuth } from '@/context/AuthContext';
import { useSystemConfig } from '@/context/SystemConfigContext';

export function DashboardPage() {
  const { can } = useAuth();
  const { academicCycle } = useSystemConfig();
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [pendingStudents, setPendingStudents] = useState<StudentRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      analyticsService.getOverview(),
      drivesService.list(),
      calendarService.listEvents(),
      studentsService.list({ verificationStatus: 'pending' }),
      can('settings:read') ? settingsService.getAuditLogs() : Promise.resolve([]),
    ])
      .then(([an, dr, ev, st, al]) => {
        setAnalytics(an);
        setDrives(dr);
        setEvents(ev);
        setPendingStudents(st);
        setAuditLogs(al);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard overview'));
  }, [can]);

  const activeDrives = drives.filter((d) => d.status === 'open' || d.status === 'ongoing');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Placement Cell Command Center"
        description="Real-time overview of campus recruitment drives, student verification, and offer pipelines."
        actions={
          <>
            <Link to="/students">
              <Button variant="outline" size="sm">
                <Users className="h-3.5 w-3.5" />
                Students
              </Button>
            </Link>
            <Link to="/companies">
              <Button variant="outline" size="sm">
                <Building2 className="h-3.5 w-3.5" />
                Companies
              </Button>
            </Link>
            <Link to="/drives">
              <Button size="sm">
                <Briefcase className="h-3.5 w-3.5" />
                Add / Manage Drives
              </Button>
            </Link>
          </>
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Top KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Placement Rate"
          value={analytics ? `${analytics.placementRatePercent}%` : '—'}
          hint={
            analytics
              ? `${analytics.placedStudents} of ${analytics.eligibleStudents} eligible placed`
              : 'Loading metrics...'
          }
          icon={<GraduationCap className="h-5 w-5" />}
          accentClass="bg-uai-royal-tint text-uai-royal"
        />
        <StatCard
          label="Active Drives"
          value={activeDrives.length}
          hint={`${drives.length} total drives in cycle`}
          icon={<Briefcase className="h-5 w-5" />}
          accentClass="bg-uai-navy/10 text-uai-navy"
        />
        <StatCard
          label="Average Package"
          value={analytics ? `${analytics.avgPackageLpa} LPA` : '—'}
          hint={analytics ? `Highest: ${analytics.highestPackageLpa} LPA` : undefined}
          icon={<TrendingUp className="h-5 w-5" />}
          accentClass="bg-uai-green-tint text-uai-green-dark"
        />
        <StatCard
          label="Pending Verifications"
          value={pendingStudents.length}
          hint="Student academic/resume checks"
          icon={<Users className="h-5 w-5" />}
          accentClass="bg-amber-50 text-amber-700"
        />
      </div>

      {/* Middle Section: Active Drives + Upcoming Schedule */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Active & Ongoing Placement Drives"
            subtitle="Shared with Student Portal Listings & Eligibility Engine"
            action={
              <Link to="/drives" className="inline-flex items-center gap-1 text-xs font-semibold text-uai-royal hover:text-uai-royal-hover">
                All Drives <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-slate-100">
            {activeDrives.length === 0 ? (
              <div className="flex flex-col items-center gap-2.5 px-5 py-8 text-center text-xs text-slate-500">
                <p>No active placement drives yet.</p>
                <Link to="/drives">
                  <Button size="sm" variant="outline">
                    <Briefcase className="h-3.5 w-3.5" /> Create Placement Drive
                  </Button>
                </Link>
              </div>
            ) : (
              activeDrives.map((drive) => (
                <div key={drive.id} className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-uai-navy">{drive.companyName}</span>
                      <Badge variant={drive.status === 'ongoing' ? 'info' : 'success'}>
                        {drive.status === 'ongoing' ? 'Ongoing' : 'Open'}
                      </Badge>
                      <span className="text-xs font-medium text-slate-500">{drive.ctcDisplay}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-600">{drive.title}</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Min CGPA {drive.eligibility.minCgpa} • Batches: {drive.eligibility.allowedBatches.join(', ')} • Deadline {formatDate(drive.applicationDeadline)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-xs">
                    <div className="text-right">
                      <p className="font-semibold text-uai-navy">{drive.applicantsCount}</p>
                      <p className="text-[11px] text-slate-400">Applied</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-uai-royal">{drive.shortlistedCount}</p>
                      <p className="text-[11px] text-slate-400">Shortlisted</p>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Upcoming Schedule"
            subtitle="Interviews, PPTs & deadlines"
            action={
              <Link to="/calendar" className="inline-flex items-center gap-1 text-xs font-semibold text-uai-royal hover:text-uai-royal-hover">
                Calendar <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-slate-100">
            {events.length === 0 ? (
              <div className="flex flex-col items-center gap-2.5 px-5 py-8 text-center text-xs text-slate-500">
                <p>No upcoming scheduled events.</p>
                <Link to="/calendar">
                  <Button size="sm" variant="outline">
                    <CalendarDays className="h-3.5 w-3.5" /> Schedule Event
                  </Button>
                </Link>
              </div>
            ) : (
              events.slice(0, 4).map((evt) => (
                <div key={evt.id} className="px-5 py-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-uai-navy">{evt.title}</p>
                    <Badge variant="neutral">{evt.date}</Badge>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {evt.startTime}–{evt.endTime}
                    </span>
                    <span className="truncate">{evt.locationOrLink}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Bottom Section: Batch Placement Snapshot + Audit Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Batch-wise Placement Progress"
            subtitle={`Academic cycle ${academicCycle}`}
            action={
              <Link to="/analytics" className="inline-flex items-center gap-1 text-xs font-semibold text-uai-royal hover:text-uai-royal-hover">
                Full Report <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="space-y-3.5 p-5">
            {analytics?.batchMetrics.map((bm) => (
              <div key={bm.batch}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-uai-navy">Batch {bm.batch}</span>
                  <span className="text-slate-500">
                    {bm.placedStudents}/{bm.eligibleStudents} placed ({bm.placementRatePercent}%) • Avg {bm.avgCtcLpa} LPA
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-uai-royal transition-all"
                    style={{ width: `${bm.placementRatePercent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Recent Admin Activity"
            subtitle="Logged via shared Authorization & Audit service"
            action={
              <Link to="/settings" className="inline-flex items-center gap-1 text-xs font-semibold text-uai-royal hover:text-uai-royal-hover">
                Audit Logs <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="divide-y divide-slate-100">
            {auditLogs.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">
                No admin activity logged yet.
              </div>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-3 px-5 py-3.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-uai-green-tint text-uai-green-dark">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-800">
                      <span className="font-semibold text-uai-navy">{log.actorName}</span> {log.action.toLowerCase()}{' '}
                      <span className="font-medium text-uai-royal">{log.targetResource}</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{formatDateTime(log.timestamp)}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Quick Module Shortcuts */}
      <Card className="border-uai-navy-deep bg-uai-navy p-5 text-white">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <p className="text-sm font-semibold text-white">Admin Operations Quick Launch</p>
            <p className="mt-0.5 text-xs text-slate-200/85">
              Jump directly to candidate pipeline stages, automated email blasts, or AI RAG policy queries.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/students">
              <Button variant="outline" size="sm" className="border-white/25 bg-uai-olive text-white hover:bg-uai-green hover:border-white">
                <Users className="h-3.5 w-3.5 text-white" /> Add / Verify Students
              </Button>
            </Link>
            <Link to="/companies">
              <Button variant="outline" size="sm" className="border-white/25 bg-uai-olive text-white hover:bg-uai-green hover:border-white">
                <Building2 className="h-3.5 w-3.5 text-white" /> Add Companies
              </Button>
            </Link>
            <Link to="/drives">
              <Button variant="outline" size="sm" className="border-white/25 bg-uai-royal text-white hover:bg-uai-royal-hover hover:border-white">
                <Briefcase className="h-3.5 w-3.5 text-white" /> Create Drive
              </Button>
            </Link>
            <Link to="/calendar">
              <Button variant="outline" size="sm" className="border-white/25 bg-uai-royal text-white hover:bg-uai-royal-hover hover:border-white">
                <CalendarDays className="h-3.5 w-3.5 text-white" /> Schedule Interviews
              </Button>
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}
