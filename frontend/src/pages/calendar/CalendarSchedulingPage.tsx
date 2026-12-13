import { useEffect, useState, type FormEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, MapPin, Plus, Users } from 'lucide-react';
import type { CalendarEvent, CalendarEventType } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { calendarService } from '@/services/api';
import { Badge, Button, Card, CardHeader, ConfirmModal, Modal, PageHeader } from '@/components/ui';

export function CalendarSchedulingPage() {
  const { can } = useAuth();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<CalendarEvent | null>(null);
  const [typeFilter, setTypeFilter] = useState<CalendarEventType | 'ALL'>('ALL');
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
    companyName: '',
    date: todayLocal,
    startTime: '10:00',
    endTime: '12:00',
    locationOrLink: '',
    panelMembersText: '',
    assignedStudentsCount: 0,
  });

  useEffect(() => {
    calendarService
      .listEvents()
      .then(setEvents)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load calendar events'));
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await calendarService.createEvent({
        title: form.title,
        eventType: form.eventType,
        companyName: form.companyName || undefined,
        date: form.date,
        startTime: form.startTime,
        endTime: form.endTime,
        locationOrLink: form.locationOrLink,
        panelMembers: form.panelMembersText.split(',').map((s) => s.trim()).filter(Boolean),
        assignedStudentsCount: form.assignedStudentsCount,
      });
      setEvents((prev) => [...prev, created]);
      setCreateOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create event');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: CalendarEvent['status']) => {
    setError(null);
    try {
      const updated = await calendarService.updateEventStatus(id, status);
      setEvents((prev) => prev.map((e) => (e.id === id ? updated : e)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update event status');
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

  const filteredEvents = (typeFilter === 'ALL' ? events : events.filter((e) => e.eventType === typeFilter))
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
                          title={`${ev.title} (${ev.startTime})`}
                          className="truncate rounded bg-uai-royal-tint px-1.5 py-0.5 text-[10px] font-medium text-uai-navy"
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
          <CardHeader title="Scheduled Events Agenda" subtitle={`${filteredEvents.length} upcoming items`} />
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
              filteredEvents.map((evt) => (
              <div key={evt.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold text-uai-navy">{evt.title}</p>
                  {eventTypeBadge(evt.eventType)}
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
                      {evt.assignedStudentsCount} candidates • Panel: {evt.panelMembers.join(', ')}
                    </span>
                  </p>
                </div>
                {can('calendar:write') && (
                  <div className="mt-2.5 flex justify-end">
                    <select
                      aria-label={`Status for ${evt.title}`}
                      value={evt.status}
                      onChange={(e) => {
                        const next = e.target.value as CalendarEvent['status'];
                        if (next === 'cancelled' && evt.status !== 'cancelled') {
                          setCancelTarget(evt);
                        } else {
                          void handleStatusChange(evt.id, next);
                        }
                      }}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-uai-navy"
                    >
                      <option value="scheduled">Scheduled</option>
                      <option value="completed">Completed</option>
                      <option value="rescheduled">Rescheduled</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>
                )}
              </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Schedule Interview Slot or Campus Event"
        subtitle="Syncs calendar invites to Student Portal Notifications & Calendar."
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-sm">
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
              <label className="mb-1 block text-xs font-medium text-slate-700">Company</label>
              <input
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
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
                value={form.assignedStudentsCount}
                onChange={(e) => setForm({ ...form, assignedStudentsCount: Number(e.target.value) })}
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
    </div>
  );
}
