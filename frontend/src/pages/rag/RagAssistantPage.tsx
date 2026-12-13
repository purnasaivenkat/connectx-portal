import { useEffect, useState, type FormEvent } from 'react';
import { Bot, Database, FilePlus2, Send, Sparkles } from 'lucide-react';
import type { RagChatMessage, RagDocument } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { ragService } from '@/services/api';
import { formatDate } from '@/utils/formatters';
import { Badge, Button, Card, CardHeader, Modal, PageHeader } from '@/components/ui';

const SUGGESTED_PROMPTS = [
  'What is our Dream vs Super Dream offer upgrade policy?',
  'Summarize eligibility rules for Razorpay and Sarvam AI drives.',
  'How should flagged resumes or ERP CGPA mismatches be handled?',
];

export function RagAssistantPage() {
  const { user, can } = useAuth();
  const [docs, setDocs] = useState<RagDocument[]>([]);
  const [messages, setMessages] = useState<RagChatMessage[]>([
    {
      id: 'init-1',
      role: 'assistant',
      content:
        'Hello! I am the ConnectX Admin RAG Assistant connected to the indexed Supabase Vector Store. Ask about placement policies, company JDs, or index new PDF documents below.',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [prompt, setPrompt] = useState('');
  const [thinking, setThinking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [indexOpen, setIndexOpen] = useState(false);
  const [newDoc, setNewDoc] = useState({
    title: '',
    sourceType: 'company_jd' as RagDocument['sourceType'],
  });

  useEffect(() => {
    ragService
      .listDocuments()
      .then(setDocs)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load indexed documents'));
  }, []);

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || thinking) return;

    const userMsg: RagChatMessage = {
      id: `usr-${Date.now()}`,
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setPrompt('');
    setThinking(true);
    setError(null);

    try {
      const reply = await ragService.queryAssistant(trimmed);
      setMessages((prev) => [...prev, reply]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to query RAG assistant');
    } finally {
      setThinking(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendPrompt(prompt);
  };

  const handleIndexDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const created = await ragService.indexDocument({
        ...newDoc,
        uploadedBy: user?.fullName ?? 'Admin',
      });
      setDocs((prev) => [created, ...prev]);
      setIndexOpen(false);
      setNewDoc({ title: '', sourceType: 'company_jd' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to index document');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="RAG Assistant & Knowledge Base (Future Scope)"
        description="Scheduled for the next phase: vector indexing and conversational Q&A over placement policies and company JDs."
        actions={
          can('rag:index') && (
            <Button size="sm" onClick={() => setIndexOpen(true)}>
              <FilePlus2 className="h-4 w-4" />
              Index New Document
            </Button>
          )
        }
      />

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-uai-navy">
        <strong>Future Scope:</strong> The AI RAG Chatbot and pgvector embedding pipeline will be activated in the next milestone. Core placement slots, eligibility engine, student profiles, and SMTP email automation are live now.
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Chat Column */}
        <Card className="flex h-[560px] flex-col lg:col-span-2">
          <CardHeader
            title="Admin Policy & JD Retrieval Assistant"
            subtitle="Connected to RAG Service -> AI Model & Document Retrieval"
            action={<Badge variant="violet"><Sparkles className="h-3 w-3" /> Grounded Citations</Badge>}
          />

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-uai-royal text-white'
                      : 'border border-uai-border bg-uai-canvas text-slate-800'
                  }`}
                >
                  <div className="mb-1 flex items-center gap-1.5 font-semibold">
                    {msg.role === 'assistant' && <Bot className="h-3.5 w-3.5 text-uai-royal" />}
                    <span>{msg.role === 'user' ? 'You' : 'ConnectX RAG'}</span>
                  </div>
                  <p>{msg.content}</p>

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-3 space-y-1.5 border-t border-uai-border pt-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        Retrieved Sources
                      </p>
                      {msg.citations.map((cit) => (
                        <div
                          key={cit.documentId}
                          className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-slate-600 shadow-2xs"
                        >
                          <div className="flex items-center justify-between font-semibold text-uai-royal">
                            <span>{cit.documentTitle}</span>
                            <span className="text-uai-green-dark">{Math.round(cit.similarityScore * 100)}% match</span>
                          </div>
                          <p className="mt-0.5 text-slate-500">{cit.excerpt}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {thinking && (
              <div className="text-xs italic text-slate-400">Searching vector chunks and synthesizing answer...</div>
            )}
          </div>

          {/* Prompt Suggestions & Input */}
          <div className="border-t border-slate-100 p-4">
            <div className="mb-2.5 flex flex-wrap gap-1.5">
              {SUGGESTED_PROMPTS.map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => void sendPrompt(sp)}
                  className="rounded-full border border-uai-border bg-uai-canvas px-2.5 py-1 text-[11px] text-slate-600 hover:border-uai-royal hover:text-uai-royal cursor-pointer"
                >
                  {sp}
                </button>
              ))}
            </div>
            <form onSubmit={handleSubmit} className="flex gap-2">
              <input
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask about eligibility rules, offer limits, or drive JDs..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-uai-royal focus:outline-none"
              />
              <Button type="submit" disabled={thinking || !prompt.trim()}>
                <Send className="h-4 w-4" />
                Ask
              </Button>
            </form>
          </div>
        </Card>

        {/* Indexed Documents Column */}
        <Card className="flex h-[560px] flex-col">
          <CardHeader
            title="Indexed Vector Corpus"
            subtitle={`${docs.length} documents in Supabase Storage`}
          />
          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {docs.length === 0 ? (
              <div className="flex flex-col items-center gap-3 p-6 text-center text-xs text-slate-500">
                <p>No documents indexed yet. Upload placement policies or company JDs to power RAG citations.</p>
                {can('rag:index') && (
                  <Button size="sm" variant="outline" onClick={() => setIndexOpen(true)}>
                    <FilePlus2 className="h-3.5 w-3.5" />
                    Index New Document
                  </Button>
                )}
              </div>
            ) : (
              docs.map((doc) => (
              <div key={doc.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Database className="mt-0.5 h-4 w-4 shrink-0 text-uai-royal" />
                    <div>
                      <p className="text-xs font-semibold text-uai-navy">{doc.title}</p>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {doc.chunkCount} chunks • {formatDate(doc.lastIndexedAt)}
                      </p>
                    </div>
                  </div>
                  <Badge variant={doc.status === 'indexed' ? 'success' : 'warning'}>{doc.status}</Badge>
                </div>
              </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Modal
        open={indexOpen}
        onClose={() => setIndexOpen(false)}
        title="Index Document to RAG Knowledge Base"
        subtitle="Uploads source metadata to Supabase Storage and triggers pgvector chunking."
      >
        <form onSubmit={handleIndexDoc} className="space-y-4 text-sm">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Document Title</label>
            <input
              required
              value={newDoc.title}
              onChange={(e) => setNewDoc({ ...newDoc, title: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              placeholder="e.g., Atlassian SDE Hiring FAQ 2027"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Source Type</label>
            <select
              value={newDoc.sourceType}
              onChange={(e) =>
                setNewDoc({ ...newDoc, sourceType: e.target.value as RagDocument['sourceType'] })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="company_jd">Company JD / Prep Kit</option>
              <option value="placement_policy">Placement Policy</option>
              <option value="guideline">SOP / Guideline</option>
              <option value="faq">Placement FAQ</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setIndexOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={saving}>
              Upload & Index
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
