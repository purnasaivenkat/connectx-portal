import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, CheckCircle2, Download, Edit3, Eye, FileText, Globe, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import type { GuidelineCategory, PlacementGuideline } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { guidelinesService } from '@/services/api';
import { formatDate } from '@/utils/formatters';
import { Badge, Button, Card, ConfirmModal, EmptyState, Modal, PageHeader, PdfPreviewModal, isSafeHttpPdfUrl } from '@/components/ui';
import { downloadPdfFile } from '@/components/ui/PdfPreviewModal';

const MAX_PDF_BYTES = 10 * 1024 * 1024;

export function PlacementGuidelinesPage() {
  const { user, can } = useAuth();
  const [guidelines, setGuidelines] = useState<PlacementGuideline[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<GuidelineCategory | 'ALL'>('ALL');
  const [createOpen, setCreateOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PlacementGuideline | null>(null);
  const [previewItem, setPreviewItem] = useState<PlacementGuideline | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PlacementGuideline | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: '',
    category: 'eligibility_policy' as GuidelineCategory,
    version: 'v1.0',
    summary: '',
    content: '',
    isPublishedToStudents: true,
    attachmentFileName: '',
  });
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    guidelinesService
      .list()
      .then(setGuidelines)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load guidelines'))
      .finally(() => setLoading(false));
  }, []);

  const resetFormState = () => {
    setForm({
      title: '',
      category: 'eligibility_policy',
      version: 'v1.0',
      summary: '',
      content: '',
      isPublishedToStudents: true,
      attachmentFileName: '',
    });
    setPdfFile(null);
    setEditingItem(null);
  };

  const openCreateModal = () => {
    resetFormState();
    setCreateOpen(true);
  };

  const openEditModal = (item: PlacementGuideline) => {
    setEditingItem(item);
    setForm({
      title: item.title,
      category: item.category,
      version: item.version,
      summary: item.summary,
      content: item.content,
      isPublishedToStudents: item.isPublishedToStudents,
      attachmentFileName: item.attachmentFileName ?? '',
    });
    setPdfFile(null);
    setCreateOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const normalizedSummary =
        form.summary.trim() ||
        (pdfFile || form.attachmentFileName ? 'Official Placement Policy PDF' : '');
      const normalizedContent =
        form.content.trim() ||
        (pdfFile || form.attachmentFileName ? 'Refer to the attached official Placement Guidelines PDF.' : '');
      if (editingItem) {
        const updated = await guidelinesService.update(
          editingItem.id,
          {
            title: form.title,
            category: form.category,
            version: form.version,
            summary: normalizedSummary,
            content: normalizedContent,
            isPublishedToStudents: form.isPublishedToStudents,
          },
          pdfFile ?? undefined
        );
        setGuidelines((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      } else {
        const created = await guidelinesService.create(
          {
            ...form,
            summary: normalizedSummary,
            content: normalizedContent,
            attachmentFileName: pdfFile?.name || form.attachmentFileName || undefined,
            updatedBy: user?.fullName ?? 'Admin',
          },
          pdfFile ?? undefined
        );
        setGuidelines((prev) => [created, ...prev]);
      }
      setCreateOpen(false);
      resetFormState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save guideline');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (id: string) => {
    if (busyId) return;
    setError(null);
    setBusyId(id);
    try {
      const updated = await guidelinesService.togglePublish(id);
      setGuidelines((prev) => prev.map((g) => (g.id === id ? updated : g)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle publication');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || busyId) return;
    setError(null);
    setBusyId(deleteTarget.id);
    try {
      await guidelinesService.remove(deleteTarget.id);
      setGuidelines((prev) => prev.filter((g) => g.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete guideline');
    } finally {
      setBusyId(null);
    }
  };

  const filtered =
    categoryFilter === 'ALL'
      ? guidelines
      : guidelines.filter((g) => g.category === categoryFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Placement Guidelines Management"
        description="Author official campus placement policies, attach PDF documents, publish to the Student Portal, and manage RAG documents."
        actions={
          can('guidelines:write') && (
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Add Policy Guideline
            </Button>
          )
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['ALL', 'All Policies'],
            ['offer_rules', 'Offer Rules'],
            ['eligibility_policy', 'Eligibility Policy'],
            ['interview_etiquette', 'Interview Etiquette'],
            ['internship_policy', 'Internship Policy'],
            ['code_of_conduct', 'Code of Conduct'],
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
        {loading ? (
          <Card className="p-6">
            <div className="space-y-3 animate-pulse">
              <div className="h-5 w-1/3 rounded bg-slate-200" />
              <div className="h-3.5 w-2/3 rounded bg-slate-100" />
              <div className="h-16 w-full rounded bg-slate-100" />
            </div>
          </Card>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="No placement guidelines uploaded yet"
            description="Use the top-right Add Policy Guideline button to upload your official Placement Policy PDF to the Student Portal."
          />
        ) : (
          filtered.map((item) => {
            const hasSafePdf = isSafeHttpPdfUrl(item.attachmentUrl);
            return (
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
                    <p className="rounded-lg bg-uai-canvas p-3 text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">
                      {item.content}
                    </p>
                    <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                      <span>Updated by {item.updatedBy} on {formatDate(item.updatedAt)}</span>
                      {item.attachmentFileName && (
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                          <FileText className="h-3.5 w-3.5 text-uai-royal" />
                          {item.attachmentFileName}
                          {hasSafePdf && (
                            <>
                              <button
                                type="button"
                                onClick={() => setPreviewItem(item)}
                                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
                              >
                                <Eye className="h-3 w-3" /> View PDF
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void downloadPdfFile(
                                    item.attachmentUrl!,
                                    item.attachmentFileName || `${item.title || 'placement_guidelines'}.pdf`
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Download className="h-3 w-3" /> Download
                              </button>
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {can('guidelines:write') && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        variant={item.isPublishedToStudents ? 'outline' : 'primary'}
                        size="sm"
                        loading={busyId === item.id}
                        disabled={busyId !== null}
                        onClick={() => void handleTogglePublish(item.id)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {item.isPublishedToStudents ? 'Unpublish' : 'Publish to Students'}
                      </Button>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-uai-navy cursor-pointer"
                        title="Edit guideline"
                        aria-label={`Edit ${item.title}`}
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="Delete guideline"
                        aria-label={`Delete ${item.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })
        )}
      </div>

      <Modal
        open={createOpen}
        onClose={() => {
          if (saving) return;
          setCreateOpen(false);
          resetFormState();
        }}
        title={editingItem ? 'Edit Placement Guideline' : 'Upload Placement Guideline'}
        subtitle="Attach an official policy PDF (<= 10 MB) so students can preview and download it."
      >
        <form onSubmit={handleSave} className="space-y-3.5 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Policy Title</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
            <label className="mb-1 block text-xs font-medium text-slate-700">Summary (optional when PDF attached)</label>
            <input
              required={!pdfFile && !form.attachmentFileName}
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Policy Highlights / Notes (optional when PDF attached)</label>
            <textarea
              rows={2}
              required={!pdfFile && !form.attachmentFileName}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Official Guideline PDF (optional, max 10 MB)
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-blue-300 bg-blue-50/50 px-3.5 py-2.5 text-xs text-slate-700 hover:bg-blue-50">
              <span className="inline-flex items-center gap-2 truncate font-medium">
                <Upload className="h-4 w-4 shrink-0 text-blue-700" />
                {pdfFile
                  ? `${pdfFile.name} (${(pdfFile.size / (1024 * 1024)).toFixed(2)} MB)`
                  : form.attachmentFileName
                  ? `Current PDF: ${form.attachmentFileName} (click to replace)`
                  : 'Choose a PDF file (.pdf)'}
              </span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  if (!f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf') {
                    setError('Only PDF (.pdf) documents are allowed.');
                    return;
                  }
                  if (f.size > MAX_PDF_BYTES) {
                    setError('PDF exceeds the 10 MB maximum file size.');
                    return;
                  }
                  setError(null);
                  setPdfFile(f);
                  setForm((prev) => ({ ...prev, attachmentFileName: f.name }));
                }}
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={form.isPublishedToStudents}
              onChange={(e) => setForm({ ...form, isPublishedToStudents: e.target.checked })}
            />
            Publish immediately to Student Portal
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => {
                setCreateOpen(false);
                resetFormState();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editingItem ? 'Update Guideline' : 'Save Guideline'}
            </Button>
          </div>
        </form>
      </Modal>

      <PdfPreviewModal
        open={Boolean(previewItem)}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.title || 'Placement Guideline PDF'}
        fileName={previewItem?.attachmentFileName}
        url={previewItem?.attachmentUrl}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        loading={busyId === deleteTarget?.id}
        title="Delete Placement Guideline"
        message={`Are you sure you want to delete "${deleteTarget?.title ?? ''}" and any attached PDF?`}
        confirmLabel="Delete Guideline"
      />
    </div>
  );
}
