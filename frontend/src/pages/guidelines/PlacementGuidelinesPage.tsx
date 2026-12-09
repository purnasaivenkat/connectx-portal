import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, CheckCircle2, FileText, Globe, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { GuidelineCategory, PlacementGuideline } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { guidelinesService } from '@/services/api';
import { formatDate } from '@/utils/formatters';
import { Badge, Button, Card, EmptyState, Modal, PageHeader } from '@/components/ui';

export function PlacementGuidelinesPage() {
  const { user, can } = useAuth();
  const [guidelines, setGuidelines] = useState<PlacementGuideline[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<GuidelineCategory | 'ALL'>('ALL');
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    title: '',
    category: 'eligibility_policy' as GuidelineCategory,
    version: 'v1.0',
    summary: '',
    content: '',
    isPublishedToStudents: true,
    attachmentFileName: '',
  });

  useEffect(() => {
    guidelinesService.list().then(setGuidelines);
  }, []);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const created = await guidelinesService.create({
      ...form,
      updatedBy: user?.fullName ?? 'Admin',
    });
    setGuidelines((prev) => [created, ...prev]);
    setCreateOpen(false);
    setForm({
      title: '',
      category: 'eligibility_policy',
      version: 'v1.0',
      summary: '',
      content: '',
      isPublishedToStudents: true,
      attachmentFileName: '',
    });
  };

  const handleTogglePublish = async (id: string) => {
    const updated = await guidelinesService.togglePublish(id);
    setGuidelines((prev) => prev.map((g) => (g.id === id ? updated : g)));
  };

  const handleDelete = async (id: string) => {
    await guidelinesService.remove(id);
    setGuidelines((prev) => prev.filter((g) => g.id !== id));
  };

  const filtered =
    categoryFilter === 'ALL'
      ? guidelines
      : guidelines.filter((g) => g.category === categoryFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Placement Guidelines Management"
        description="Author official campus placement policies, publish to the Student Portal, and sync to the RAG Knowledge Base."
        actions={
          can('guidelines:write') && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Policy Guideline
            </Button>
          )
        }
      />

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['ALL', 'All Policies'],
            ['offer_rules', 'Offer Rules'],
            ['eligibility_policy', 'Eligibility Policy'],
            ['interview_etiquette', 'Interview Etiquette'],
            ['internship_policy', 'Internship Policy'],
          ] as const
        ).map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => setCategoryFilter(val)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
              categoryFilter === val
                ? 'border-uai-royal bg-uai-royal text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-uai-royal/40 hover:bg-uai-canvas'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="No placement guidelines published yet"
            description="Author university placement policies and publish them to the Student Portal and RAG index."
            action={
              can('guidelines:write') && (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Add Policy Guideline
                </Button>
              )
            }
          />
        ) : (
          filtered.map((item) => (
          <Card key={item.id} className="p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <BookOpen className="h-4 w-4 text-uai-royal" />
                  <h3 className="text-base font-bold text-uai-navy">{item.title}</h3>
                  <Badge variant="neutral">{item.version}</Badge>
                  {item.isPublishedToStudents ? (
                    <Badge variant="success">
                      <Globe className="h-3 w-3" /> Published to Students
                    </Badge>
                  ) : (
                    <Badge variant="warning">Internal Draft</Badge>
                  )}
                  {item.indexedInRag && (
                    <Badge variant="violet">
                      <Sparkles className="h-3 w-3" /> RAG Indexed
                    </Badge>
                  )}
                </div>
                <p className="text-xs font-medium text-slate-700">{item.summary}</p>
                <p className="rounded-lg bg-uai-canvas p-3 text-xs leading-relaxed text-slate-600">
                  {item.content}
                </p>
                <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                  <span>Updated by {item.updatedBy} on {formatDate(item.updatedAt)}</span>
                  {item.attachmentFileName && (
                    <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                      <FileText className="h-3 w-3" /> {item.attachmentFileName}
                    </span>
                  )}
                </div>
              </div>

              {can('guidelines:write') && (
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant={item.isPublishedToStudents ? 'outline' : 'primary'}
                    size="sm"
                    onClick={() => void handleTogglePublish(item.id)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {item.isPublishedToStudents ? 'Unpublish' : 'Publish to Students'}
                  </Button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    title="Delete guideline"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </Card>
          ))
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Placement Guideline"
        subtitle="Published guidelines automatically become eligible for RAG indexing."
      >
        <form onSubmit={handleCreate} className="space-y-3.5 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Policy Title</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as GuidelineCategory })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="offer_rules">Offer Rules</option>
                <option value="eligibility_policy">Eligibility Policy</option>
                <option value="interview_etiquette">Interview Etiquette</option>
                <option value="internship_policy">Internship Policy</option>
                <option value="code_of_conduct">Code of Conduct</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Version</label>
              <input
                required
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Summary</label>
            <input
              required
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Full Policy Text</label>
            <textarea
              rows={3}
              required
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.isPublishedToStudents}
              onChange={(e) => setForm({ ...form, isPublishedToStudents: e.target.checked })}
            />
            Publish immediately to Student Portal & index for RAG
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Guideline</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
