import { useEffect, useState, type FormEvent } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  MapPin,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import type { CalendarEvent, CalendarEventType, PlacementDrive } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useNotificationCenter } from '@/context/NotificationCenterContext';
import { calendarService, drivesService } from '@/services/api';
import { isValidDateStr, parseNumberInput, requireMinText, validateNumberBounds } from '@/utils/validation';
import { Badge, Button, Card, CardHeader, ConfirmModal, Modal, PageHeader } from '@/components/ui';

type EventStatusFilter = CalendarEvent['status'] | 'ALL';

const STATUS_BADGE_META: Record<
  CalendarEvent['status'],
  { label: string; variant: 'info' | 'success' | 'warning' | 'danger' }
> = {
  scheduled: { label: 'Scheduled', variant: 'info' },
  completed: { label: 'Completed', variant: 'success' },
  rescheduled: { label: 'Rescheduled', variant: 'warning' },
  cancelled: { label: 'Cancelled', variant: 'danger' },
};

export function CalendarSchedulingPage() {
  const { can } = useAuth();
  const { notify: pushNotification } = useNotificationCenter();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [drives, setDrives] = useState<PlacementDrive[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<CalendarEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [createModalError, setCreateModalError] = useState<string | null>(null);
  const [editModalError, setEditModalError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<CalendarEventType | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<EventStatusFilter>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const today = new Date();
  const todayLocal = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate()
  ).padStart(2, '0')}`;

  const [form, setForm] = useState({
    title: '',
    eventType: 'technical_interview' as CalendarEventType,
    driveId: '',
    stageId: '',
    companyName: '',
    date: todayLocal,
    startTime: '10:00',
    endTime: '12:00',
    locationOrLink: '',
    panelMembersText: '',
    assignedStudentsCount: 0,
  });

  const [editForm, setEditForm] = useState({
    title: '',
    eventType: 'technical_interview' as CalendarEventType,
    driveId: '',
    stageId: '',
    date: todayLocal,
    startTime: '10:00',
    endTime: '12:00',
    locationOrLink: '',
    panelMembersText: '',
    assignedStudentsCount: 0,
    status: 'scheduled' as CalendarEvent['status'],
    rescheduleReason: '',
  });

  useEffect(() => {
    void Promise.all([
      calendarService.listEvents(),
      drivesService.list().catch(() => [] as PlacementDrive[]),
    ])
      .then(([evtList, driveList]) => {
        setEvents(evtList);
        setDrives(driveList);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load calendar events'));
  }, []);

  useEffect(() => {
    if (!banner) return;
    pushNotification({ title: 'Calendar & Scheduling', message: banner, module: 'Calendar', variant: 'success' });
    const t = window.setTimeout(() => setBanner(null), 3000);
    return () => window.clearTimeout(t);
  }, [banner, pushNotification]);

  useEffect(() => {
    if (!error) return;
    pushNotification({ title: 'Calendar Error', message: error, module: 'Calendar', variant: 'error' });
    const t = window.setTimeout(() => setError(null), 3000);
    return () => window.clearTimeout(t);
  }, [error, pushNotification]);

  const openEditModal = (evt: CalendarEvent, forcedStatus?: CalendarEvent['status']) => {
    setEditModalError(null);
    setEditingEvent(evt);
    setEditForm({
      title: evt.title,
      eventType: evt.eventType,
      driveId: evt.driveId ?? '',
      stageId: evt.stageId ?? '',
      date: evt.date,
      startTime: evt.startTime,
      endTime: evt.endTime,
      locationOrLink: evt.locationOrLink,
      panelMembersText: evt.panelMembers.join(', '),
      assignedStudentsCount: evt.assignedStudentsCount ?? 0,
      status: forcedStatus ?? evt.status,
      rescheduleReason: '',
    });
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setCreateModalError(null);
    const validationErr =
      requireMinText(form.title, 'Event Title', 2) ||
      (!isValidDateStr(form.date) ? 'Event Date must be valid.' : null) ||
      (form.endTime < form.startTime ? 'End time must be after start time.' : null) ||
      requireMinText(form.locationOrLink, 'Venue / Link', 2) ||
      validateNumberBounds(form.assignedStudentsCount, 'Candidates Count', 0, 10000, { integer: true });
    if (validationErr) {
      setCreateModalError(validationErr);
      return;
    }
    setSaving(true);
    setBanner(null);
    const linkedDrive = drives.find((d) => d.id === form.driveId);
    try {
      const created = await calendarService.createEvent({
        title: form.title.trim(),
        eventType: form.eventType,
        driveId: form.driveId || undefined,
        stageId: form.stageId || undefined,
        companyName: linkedDrive?.companyName || form.companyName.trim() || undefined,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
        locationOrLink: form.locationOrLink.trim(),
        panelMembers: form.panelMembersText.split(',').map((s) => s.trim()).filter(Boolean),
        assignedStudentsCount: form.assignedStudentsCount,
      });
      setEvents((prev) => [...prev, created]);
      setCreateOpen(false);
      setBanner(`Scheduled "${created.title}" for ${created.date}.`);
      setForm({
        title: '',
        eventType: 'technical_interview',
        driveId: '',
        stageId: '',
        companyName: '',
        date: todayLocal,
        startTime: '10:00',
        endTime: '12:00',
        locationOrLink: '',
        panelMembersText: '',
        assignedStudentsCount: 0,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create event';
      setCreateModalError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingEvent || saving) return;
    if (editForm.endTime < editForm.startTime) {
      setEditModalError('End time must be after start time.');
      return;
    }
    setEditModalError(null);
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      const updated = await calendarService.updateEvent(editingEvent.id, {
        title: editForm.title.trim(),
        eventType: editForm.eventType,
        driveId: editForm.driveId || undefined,
        stageId: editForm.stageId || undefined,
        date: editForm.date,
        startTime: editForm.startTime,
        endTime: editForm.endTime,
        locationOrLink: editForm.locationOrLink.trim(),
        panelMembers: editForm.panelMembersText.split(',').map((s) => s.trim()).filter(Boolean),
        assignedStudentsCount: editForm.assignedStudentsCount,
        status: editForm.status,
        rescheduleReason: editForm.rescheduleReason.trim() || undefined,
      });
      setEvents((prev) => prev.map((ev) => (ev.id === editingEvent.id ? updated : ev)));
      setEditingEvent(null);
      setBanner(
        updated.status === 'rescheduled'
          ? `Rescheduled "${updated.title}" to ${updated.date} (${updated.startTime}–${updated.endTime}).`
          : `Updated "${updated.title}" (${STATUS_BADGE_META[updated.status].label}).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save event changes';
      setEditModalError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: CalendarEvent['status']) => {
    setError(null);
    setBanner(null);
    try {
      const updated = await calendarService.updateEventStatus(id, status);
      setEvents((prev) => prev.map((e) => (e.id === id ? updated : e)));
      setBanner(`Updated "${updated.title}" status to ${STATUS_BADGE_META[updated.status].label}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update event status');
    }
  };

  const handleDeleteEvent = async () => {
    if (!deleteTarget || saving) return;
    setSaving(true);
    setError(null);
    setBanner(null);
    try {
      await calendarService.deleteEvent(deleteTarget.id);
      setEvents((prev) => prev.filter((e) => e.id !== deleteTarget.id));
      setBanner(`Deleted scheduled event "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete calendar event');
    } finally {
      setSaving(false);
    }
  };

  const eventTypeBadge = (t: CalendarEventType) => {
    switch (t) {
      case 'technical_interview':
      case 'hr_interview':
        return <Badge variant="info">{t.replace('_', ' ')}</Badge>;
      case 'pre_placement_talk':
        return <Badge variant="violet">PPT</Badge>;
      case 'online_test':
        return <Badge variant="warning">Online Test</Badge>;
      case 'hackathon':
        return <Badge variant="success">Hackathon</Badge>;
      default:
        return <Badge variant="danger">Deadline</Badge>;
    }
  };

  const filteredEvents = events
    .filter((e) => (typeFilter === 'ALL' ? true : e.eventType === typeFilter))
    .filter((e) => (statusFilter === 'ALL' ? true : e.status === statusFilter))
    .slice()
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Calendar & Interview Scheduling"
        description="Coordinate interview panels, Pre-Placement Talks, online tests, and drive deadlines via the Scheduling Service."
        actions={
          can('calendar:write') && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Schedule Slot / Event
            </Button>
          )
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}
      {banner && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {banner}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Dynamic Monthly Calendar Grid */}
        <Card className="p-5 lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-uai-royal" />
              <h2 className="text-sm font-bold text-uai-navy">
                {new Date(cursor.year, cursor.month, 1).toLocaleDateString('en-IN', {
                  month: 'long',
                  year: 'numeric',
                })}{' '}
                — Placement Calendar
              </h2>
              <div className="ml-2 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setCursor((c) =>
                      c.month === 0 ? { year: c.year - 1, month: 11 } : { year: c.year, month: c.month - 1 }
                    )
                  }
                  className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-uai-canvas cursor-pointer"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCursor({ year: now.getFullYear(), month: now.getMonth() });
                  }}
                  className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-uai-canvas cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCursor((c) =>
                      c.month === 11 ? { year: c.year + 1, month: 0 } : { year: c.year, month: c.month + 1 }
                    )
                  }
                  className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-uai-canvas cursor-pointer"
                  aria-label="Next month"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as EventStatusFilter)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="scheduled">Scheduled</option>
                <option value="rescheduled">Rescheduled</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as CalendarEventType | 'ALL')}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Event Types</option>
                <option value="technical_interview">Technical Interviews</option>
                <option value="hr_interview">HR Interviews</option>
                <option value="pre_placement_talk">Pre-Placement Talks</option>
                <option value="online_test">Online Tests</option>
                <option value="hackathon">Hackathons</option>
                <option value="deadline">Deadlines</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
          <div className="min-w-[520px]">
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-500">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="py-1.5">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: (new Date(cursor.year, cursor.month, 1).getDay() + 6) % 7 }).map((_, idx) => (
              <div key={`pad-${idx}`} className="min-h-20 rounded-lg bg-uai-canvas/60" />
            ))}
            {Array.from({ length: new Date(cursor.year, cursor.month + 1, 0).getDate() }, (_, i) => i + 1).map(
              (day) => {
                const dateKey = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}-${String(
                  day
                ).padStart(2, '0')}`;
                const dayEvents = filteredEvents.filter((e) => e.date === dateKey);
                const now = new Date();
                const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
                  now.getDate()
                ).padStart(2, '0')}`;
                const isToday = dateKey === todayLocal;
                return (
                  <button
                    type="button"
                    key={dateKey}
                    onClick={() => {
                      if (!can('calendar:write')) return;
                      setForm((prev) => ({ ...prev, date: dateKey }));
                      setCreateOpen(true);
                    }}
                    className={`min-h-20 rounded-lg border p-1.5 text-left transition cursor-pointer ${
                      isToday
                        ? 'border-uai-royal bg-uai-royal-tint/45'
                        : 'border-uai-border bg-white hover:border-uai-royal/50 hover:bg-uai-royal-tint/20'
                    }`}
                  >
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                        isToday ? 'bg-uai-royal text-white' : 'text-uai-navy'
                      }`}
                    >
                      {day}
                    </span>
                    <div className="mt-1 space-y-1">
                      {dayEvents.map((ev) => (
                        <div
                          key={ev.id}
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (can('calendar:write')) openEditModal(ev);
                          }}
                          onKeyDown={(e) => {
                            if ((e.key === 'Enter' || e.key === ' ') && can('calendar:write')) {
                              e.preventDefault();
                              e.stopPropagation();
                              openEditModal(ev);
                            }
                          }}
                          title={`${ev.title} (${ev.startTime}) — ${STATUS_BADGE_META[ev.status].label}`}
                          className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            ev.status === 'cancelled'
                              ? 'bg-rose-100 text-rose-800 line-through'
                              : ev.status === 'rescheduled'
                                ? 'bg-amber-100 text-amber-900'
                                : ev.status === 'completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-uai-royal-tint text-uai-navy'
                          }`}
                        >
                          {ev.startTime} {ev.companyName ?? ev.title}
                        </div>
                      ))}
                    </div>
                  </button>
                );
              }
            )}
          </div>
          </div>
          </div>
        </Card>

        {/* Agenda List */}
        <Card className="flex flex-col">
          <CardHeader title="Scheduled Events Agenda" subtitle={`${filteredEvents.length} matching items`} />
          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {filteredEvents.length === 0 ? (
              <div className="flex flex-col items-center gap-3 p-6 text-center text-xs text-slate-500">
                <p>No scheduled interviews or placement events yet.</p>
                {can('calendar:write') && (
                  <Button size="sm" variant="outline" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    Schedule Slot / Event
                  </Button>
                )}
              </div>
            ) : (
              filteredEvents.map((evt) => {
                const statusMeta = STATUS_BADGE_META[evt.status] ?? STATUS_BADGE_META.scheduled;
                return (
                  <div key={evt.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-uai-navy">{evt.title}</p>
                        {evt.companyName && (
                          <p className="text-[11px] font-medium text-uai-royal">{evt.companyName}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        {eventTypeBadge(evt.eventType)}
                      </div>
                    </div>
                    <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                      <p className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {evt.date} • {evt.startTime}–{evt.endTime}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{evt.locationOrLink}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>
                          {evt.assignedStudentsCount} candidates • Panel:{' '}
                          {evt.panelMembers.length > 0 ? evt.panelMembers.join(', ') : 'TBD'}
                        </span>
                      </p>
                    </div>
                    {can('calendar:write') && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="px-2 py-1 text-[11px]"
                            onClick={() => openEditModal(evt)}
                            title="Edit or reschedule event details"
                          >
                            <Edit3 className="h-3 w-3" /> Edit / Reschedule
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="px-2 py-1 text-rose-600 hover:bg-rose-50"
                            onClick={() => setDeleteTarget(evt)}
                            title="Delete scheduled event"
                            aria-label={`Delete ${evt.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                        <select
                          aria-label={`Status for ${evt.title}`}
                          value={evt.status}
                          onChange={(e) => {
                            const next = e.target.value as CalendarEvent['status'];
                            if (next === evt.status) return;
                            if (next === 'cancelled') {
                              setCancelTarget(evt);
                            } else if (next === 'rescheduled') {
                              openEditModal(evt, 'rescheduled');
                            } else {
                              void handleStatusChange(evt.id, next);
                            }
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-uai-navy"
                        >
                          <option value="scheduled">Scheduled</option>
                          <option value="completed">Completed</option>
                          <option value="rescheduled">Rescheduled...</option>
                          <option value="cancelled">Cancelled</option>
                        </select>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>

      <Modal
        open={createOpen}
        onClose={() => {
          setCreateModalError(null);
          setCreateOpen(false);
        }}
        title="Schedule Interview Slot or Campus Event"
        subtitle="Syncs calendar invites to Student Portal Notifications & Calendar."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-sm">
          {createModalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {createModalError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Event Title</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="e.g., Qualcomm Technical Interview Batch 1"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Event Type</label>
              <select
                value={form.eventType}
                onChange={(e) => setForm({ ...form, eventType: e.target.value as CalendarEventType })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="technical_interview">Technical Interview</option>
                <option value="hr_interview">HR Interview</option>
                <option value="pre_placement_talk">Pre-Placement Talk</option>
                <option value="online_test">Online Test</option>
                <option value="hackathon">Hackathon</option>
                <option value="deadline">Deadline</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Linked Placement Drive (Optional)</label>
              <select
                value={form.driveId}
                onChange={(e) => {
                  const nextDriveId = e.target.value;
                  const match = drives.find((d) => d.id === nextDriveId);
                  setForm({
                    ...form,
                    driveId: nextDriveId,
                    stageId: '',
                    companyName: match ? match.companyName : form.companyName,
                  });
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">General Campus Event</option>
                {drives.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.companyName} — {d.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {form.driveId && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Linked Drive Round / Interview Stage (Optional — auto-links to Student Interviews)
              </label>
              <select
                value={form.stageId}
                onChange={(e) => setForm({ ...form, stageId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All Drive Stages / Auto-Match</option>
                {(drives.find((d) => d.id === form.driveId)?.recruitmentStages ?? [])
                  .filter((st) => st.isActive)
                  .sort((a, b) => a.stageOrder - b.stageOrder)
                  .map((st) => (
                    <option key={st.stageId} value={st.stageId}>
                      Round {st.stageOrder}: {st.stageName}
                    </option>
                  ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Date</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Start</label>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">End</label>
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Room or Video Meeting Link</label>
            <input
              required
              value={form.locationOrLink}
              onChange={(e) => setForm({ ...form, locationOrLink: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Panelists (comma-separated)</label>
              <input
                value={form.panelMembersText}
                onChange={(e) => setForm({ ...form, panelMembersText: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Candidates</label>
              <input
                type="number"
                min={0}
                max={10000}
                step={1}
                value={form.assignedStudentsCount}
                onChange={(e) => setForm({ ...form, assignedStudentsCount: parseNumberInput(e.target.value, 0) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={saving}>
              Create Event
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit / Reschedule Event Modal */}
      <Modal
        open={Boolean(editingEvent)}
        onClose={() => !saving && setEditingEvent(null)}
        title={
          editForm.status === 'rescheduled'
            ? 'Reschedule Interview / Event Slot'
            : 'Edit Scheduled Event Details'
        }
        subtitle={
          editForm.status === 'rescheduled'
            ? 'Enter the revised date, timing, and venue/link. Linked candidates receive an updated alert.'
            : 'Modify schedule details, panelists, or current status.'
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveEdit} className="space-y-3.5 text-sm">
          {editModalError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {editModalError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Event Title</label>
            <input
              required
              value={editForm.title}
              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Event Type</label>
              <select
                value={editForm.eventType}
                onChange={(e) => setEditForm({ ...editForm, eventType: e.target.value as CalendarEventType })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="technical_interview">Technical Interview</option>
                <option value="hr_interview">HR Interview</option>
                <option value="pre_placement_talk">Pre-Placement Talk</option>
                <option value="online_test">Online Test</option>
                <option value="hackathon">Hackathon</option>
                <option value="deadline">Deadline</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Event Status</label>
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value as CalendarEvent['status'] })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="scheduled">Scheduled</option>
                <option value="rescheduled">Rescheduled</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {editForm.status === 'rescheduled' ? 'New Date' : 'Date'}
              </label>
              <input
                type="date"
                required
                value={editForm.date}
                onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {editForm.status === 'rescheduled' ? 'New Start Time' : 'Start Time'}
              </label>
              <input
                type="time"
                required
                value={editForm.startTime}
                onChange={(e) => setEditForm({ ...editForm, startTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {editForm.status === 'rescheduled' ? 'New End Time' : 'End Time'}
              </label>
              <input
                type="time"
                required
                value={editForm.endTime}
                onChange={(e) => setEditForm({ ...editForm, endTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {editForm.status === 'rescheduled' ? 'Updated Room or Meeting Link' : 'Room or Video Meeting Link'}
            </label>
            <input
              required
              value={editForm.locationOrLink}
              onChange={(e) => setEditForm({ ...editForm, locationOrLink: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">Panelists (comma-separated)</label>
              <input
                value={editForm.panelMembersText}
                onChange={(e) => setEditForm({ ...editForm, panelMembersText: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Candidates</label>
              <input
                type="number"
                min={0}
                value={editForm.assignedStudentsCount}
                onChange={(e) => setEditForm({ ...editForm, assignedStudentsCount: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          {editForm.status === 'rescheduled' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Reschedule Reason / Note for Candidates (Optional)
              </label>
              <textarea
                rows={2}
                value={editForm.rescheduleReason}
                onChange={(e) => setEditForm({ ...editForm, rescheduleReason: e.target.value })}
                placeholder="e.g., Panel availability shifted by 2 hours."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setEditingEvent(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={saving}>
              {editForm.status === 'rescheduled' ? 'Confirm Reschedule' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(cancelTarget)}
        onClose={() => !saving && setCancelTarget(null)}
        onConfirm={() => {
          if (!cancelTarget || saving) return;
          const targetId = cancelTarget.id;
          setSaving(true);
          void handleStatusChange(targetId, 'cancelled').finally(() => {
            setSaving(false);
            setCancelTarget(null);
          });
        }}
        title="Cancel Scheduled Event"
        message={
          cancelTarget
            ? `Cancel "${cancelTarget.title}" scheduled for ${cancelTarget.date} (${cancelTarget.startTime}–${cancelTarget.endTime})?`
            : ''
        }
        confirmLabel="Yes, Cancel Event"
        variant="danger"
        loading={saving}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => !saving && setDeleteTarget(null)}
        onConfirm={() => void handleDeleteEvent()}
        title="Delete Scheduled Event"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.title}" (${deleteTarget.date}) from the Placement Calendar?`
            : ''
        }
        confirmLabel="Delete Event"
        variant="danger"
        loading={saving}
      />
    </div>
  );
}
