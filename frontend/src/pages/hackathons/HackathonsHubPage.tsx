import { useEffect, useState, type FormEvent } from 'react';
import { Calendar, Plus, Sparkles, Trash2, Trophy, Users } from 'lucide-react';
import type { Hackathon, HackathonStatus } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { hackathonsService } from '@/services/api';
import { formatDate } from '@/utils/formatters';
import { isValidDateStr, requireMinText } from '@/utils/validation';
import { Badge, Button, Card, ConfirmModal, EmptyState, Modal, PageHeader } from '@/components/ui';

export function HackathonsHubPage() {
  const { can } = useAuth();
  const [hackathons, setHackathons] = useState<Hackathon[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Hackathon | null>(null);

  const [form, setForm] = useState({
    title: '',
    organizer: 'ConnectX Placement Club',
    sponsorCompanyName: '',
    mode: 'hybrid' as 'online' | 'offline' | 'hybrid',
    startDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 16 * 86400_000).toISOString().slice(0, 10),
    registrationDeadline: new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10),
    maxTeamSize: 4,
    prizePool: '₹2,00,000',
    ppoOpportunity: true,
    tracksText: 'AI Agents, FinTech Security, Cloud Tooling',
    description: '',
  });

  useEffect(() => {
    hackathonsService
      .list()
      .then(setHackathons)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load hackathons'));
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setModalError(null);

    const validationErr =
      requireMinText(form.title, 'Hackathon Title', 3) ||
      requireMinText(form.organizer, 'Organizer', 2) ||
      requireMinText(form.prizePool, 'Prize Pool', 2) ||
      requireMinText(form.description, 'Description', 5) ||
      (!isValidDateStr(form.startDate) || !isValidDateStr(form.endDate) || !isValidDateStr(form.registrationDeadline)
        ? 'All hackathon dates must be valid.'
        : null) ||
      (form.endDate < form.startDate ? 'End Date cannot be earlier than Start Date.' : null) ||
      (form.registrationDeadline > form.endDate
        ? 'Registration Deadline cannot be after End Date.'
        : null);

    if (validationErr) {
      setModalError(validationErr);
      return;
    }

    setSaving(true);
    try {
      const created = await hackathonsService.create({
        ...form,
        title: form.title.trim(),
        organizer: form.organizer.trim(),
        sponsorCompanyName: form.sponsorCompanyName.trim(),
        prizePool: form.prizePool.trim(),
        description: form.description.trim(),
        status: 'registration_open',
        tracks: form.tracksText.split(',').map((t) => t.trim()).filter(Boolean),
      });
      setHackathons((prev) => [created, ...prev]);
      setCreateOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create hackathon';
      setModalError(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: HackathonStatus) => {
    setError(null);
    try {
      const updated = await hackathonsService.updateStatus(id, status);
      setHackathons((prev) => prev.map((h) => (h.id === id ? updated : h)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleDelete = async (id: string) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await hackathonsService.remove(id);
      setHackathons((prev) => prev.filter((h) => h.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete hackathon');
    } finally {
      setSaving(false);
      setDeleteTarget(null);
    }
  };

  const statusBadge = (st: HackathonStatus) => {
    switch (st) {
      case 'registration_open':
        return <Badge variant="success">Registration Open</Badge>;
      case 'live':
        return <Badge variant="danger">Live Now</Badge>;
      case 'upcoming':
        return <Badge variant="info">Upcoming</Badge>;
      case 'judging':
        return <Badge variant="violet">Judging</Badge>;
      default:
        return <Badge variant="neutral">Completed</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Hackathons Hub Management"
        description="Coordinate corporate-sponsored hiring hackathons, problem tracks, and PPO fast-track events."
        actions={
          can('hackathons:write') && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create Hackathon
            </Button>
          )
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {hackathons.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-5 w-5" />}
          title="No hackathons scheduled yet"
          description="Use the top-right Create Hackathon button to publish a hackathon to the Student Portal."
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {hackathons.map((hack) => (
          <Card key={hack.id} className="flex flex-col justify-between p-5">
            <div>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-uai-green-tint text-uai-green-dark">
                    <Trophy className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-uai-navy">{hack.title}</h3>
                    <p className="text-xs text-slate-500">{hack.organizer}</p>
                  </div>
                </div>
                {statusBadge(hack.status)}
              </div>

              <p className="mt-3 text-xs text-slate-600">{hack.description}</p>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {hack.tracks.map((tr) => (
                  <Badge key={tr} variant="info">
                    {tr}
                  </Badge>
                ))}
                {hack.ppoOpportunity && (
                  <Badge variant="violet">
                    <Sparkles className="h-3 w-3" /> PPO Fast-Track
                  </Badge>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-uai-canvas p-3 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-slate-500">Prize Pool</p>
                  <p className="mt-0.5 font-semibold text-uai-navy">{hack.prizePool}</p>
                </div>
                <div>
                  <p className="text-slate-500">Dates</p>
                  <p className="mt-0.5 font-semibold text-uai-navy">
                    {formatDate(hack.startDate)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Registered Teams</p>
                  <p className="mt-0.5 inline-flex items-center gap-1 font-semibold text-uai-royal">
                    <Users className="h-3.5 w-3.5" /> {hack.registeredTeamsCount} teams
                  </p>
                </div>
              </div>
            </div>

            {can('hackathons:write') && (
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                <span className="inline-flex items-center gap-1 text-slate-500">
                  <Calendar className="h-3.5 w-3.5" /> Reg deadline: {formatDate(hack.registrationDeadline)}
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={hack.status}
                    onChange={(e) => void handleStatusChange(hack.id, e.target.value as HackathonStatus)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium"
                  >
                    <option value="upcoming">Upcoming</option>
                    <option value="registration_open">Registration Open</option>
                    <option value="live">Live</option>
                    <option value="judging">Judging</option>
                    <option value="completed">Completed</option>
                  </select>
                  <button
                    type="button"
                    aria-label={`Delete hackathon ${hack.title}`}
                    onClick={() => setDeleteTarget(hack)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    title="Delete hackathon"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </Card>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => {
          setModalError(null);
          setCreateOpen(false);
        }}
        title="Launch New Hackathon"
        subtitle="Publishes directly to Student Portal Hackathons Hub."
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-sm">
          {modalError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {modalError}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Hackathon Title</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Organizer</label>
              <input
                required
                value={form.organizer}
                onChange={(e) => setForm({ ...form, organizer: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Sponsor Company</label>
              <input
                value={form.sponsorCompanyName}
                onChange={(e) => setForm({ ...form, sponsorCompanyName: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Start Date</label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">End Date</label>
              <input
                type="date"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Reg Deadline</label>
              <input
                type="date"
                value={form.registrationDeadline}
                onChange={(e) => setForm({ ...form, registrationDeadline: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Prize Pool</label>
              <input
                required
                value={form.prizePool}
                onChange={(e) => setForm({ ...form, prizePool: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Tracks (comma-separated)</label>
              <input
                value={form.tracksText}
                onChange={(e) => setForm({ ...form, tracksText: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <textarea
              rows={2}
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.ppoOpportunity}
              onChange={(e) => setForm({ ...form, ppoOpportunity: e.target.checked })}
            />
            Includes Pre-Placement Offer (PPO) / Interview fast-track
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={saving}>
              Create Hackathon
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => !saving && setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) void handleDelete(deleteTarget.id);
        }}
        title="Delete Hackathon"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.title}" and remove it from Student Portal Hackathons?`
            : ''
        }
        confirmLabel="Delete Hackathon"
        variant="danger"
        loading={saving}
      />
    </div>
  );
}
