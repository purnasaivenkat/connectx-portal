import { Download, ExternalLink, FileText } from 'lucide-react';
import { Modal } from './Modal';

export function isSafeHttpPdfUrl(url: string | undefined | null): url is string {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

export function withoutPdfSidebarUrl(url: string): string {
  const base = url.split('#')[0];
  return `${base}#toolbar=0&navpanes=0&scrollbar=1&view=FitH`;
}

export async function downloadPdfFile(url: string, fileName = 'document.pdf'): Promise<void> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Download failed');
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objUrl);
  } catch {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    a.target = '_blank';
    a.rel = 'noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

export function PdfPreviewModal({
  open,
  onClose,
  title,
  fileName,
  url,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  fileName?: string;
  url?: string | null;
}) {
  const safeUrl = isSafeHttpPdfUrl(url) ? url : null;
  const viewerUrl = safeUrl ? withoutPdfSidebarUrl(safeUrl) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={fileName || 'Official PDF Document'}
      maxWidth="max-w-4xl"
    >
      {safeUrl && viewerUrl ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <FileText className="h-4 w-4 text-blue-700" />
              {fileName || 'document.pdf'}
            </span>
            <div className="flex items-center gap-2">
              <a
                href={viewerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open in Tab
              </a>
              <button
                type="button"
                onClick={() => void downloadPdfFile(safeUrl, fileName || 'document.pdf')}
                className="inline-flex items-center gap-1 rounded-md bg-blue-700 px-2.5 py-1 font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Download PDF
              </button>
            </div>
          </div>
          <div className="h-[68vh] min-h-[420px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            <iframe
              src={viewerUrl}
              title={title}
              className="h-full w-full border-0"
            />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
          No valid PDF URL is attached to this record yet.
        </div>
      )}
    </Modal>
  );
}
