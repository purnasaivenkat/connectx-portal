import { Download, ExternalLink, FileText } from 'lucide-react';
import { Modal } from './Modal';

export function isSafeHttpPdfUrl(url: string | undefined | null): url is string {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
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

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle={fileName || 'Official PDF Document'}
      maxWidth="max-w-4xl"
    >
      {safeUrl ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              <FileText className="h-4 w-4 text-blue-700" />
              {fileName || 'document.pdf'}
            </span>
            <div className="flex items-center gap-2">
              <a
                href={safeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open in Tab
              </a>
              <a
                href={safeUrl}
                download={fileName || 'document.pdf'}
                className="inline-flex items-center gap-1 rounded-md bg-blue-700 px-2.5 py-1 font-semibold text-white hover:bg-blue-800"
              >
                <Download className="h-3.5 w-3.5" /> Download PDF
              </a>
            </div>
          </div>
          <div className="h-[68vh] min-h-[420px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            <iframe
              src={safeUrl}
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
