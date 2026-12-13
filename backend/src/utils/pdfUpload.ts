import multer from 'multer';
import { supabaseAdmin } from '../config/supabase.js';
import { badRequest } from './errors.js';

/**
 * Strict PDF-only upload middleware (10 MB limit).
 * Validates MIME type, .pdf extension, and %PDF- magic bytes.
 */
export const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const isPdfMime = file.mimetype === 'application/pdf';
    const isOctetMime = file.mimetype === 'application/octet-stream';
    const isPdfExt = file.originalname.toLowerCase().endsWith('.pdf');
    if (!isPdfExt || (!isPdfMime && !isOctetMime)) {
      cb(badRequest('Only PDF (.pdf) documents are allowed', 'INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

export function assertPdfBuffer(file: Express.Multer.File) {
  const header = file.buffer.subarray(0, 5).toString('utf8');
  if (!header.startsWith('%PDF-')) {
    throw badRequest('Uploaded file is not a valid PDF document', 'INVALID_PDF_CONTENT');
  }
}

export async function signStorageUrl(
  bucket: string,
  storagePath: string | null | undefined,
  expiresSeconds = 3600
): Promise<string | null> {
  if (!storagePath) return null;
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) {
    return storagePath;
  }
  const { data } = await supabaseAdmin.storage.from(bucket).createSignedUrl(storagePath, expiresSeconds);
  return data?.signedUrl ?? null;
}

export async function signStorageMap(
  bucket: string,
  paths: Array<string | null | undefined>,
  expiresSeconds = 3600
): Promise<Map<string, string>> {
  const unique = Array.from(
    new Set(
      paths.filter(
        (p): p is string =>
          Boolean(p) && !String(p).startsWith('http://') && !String(p).startsWith('https://')
      )
    )
  );
  const map = new Map<string, string>();
  if (unique.length === 0) return map;

  const { data } = await supabaseAdmin.storage.from(bucket).createSignedUrls(unique, expiresSeconds);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) {
      map.set(item.path, item.signedUrl);
    }
  }
  return map;
}

export async function signResumeUrl(storagePath: string | null | undefined): Promise<string | null> {
  return signStorageUrl('student-resumes', storagePath);
}

export async function signResumeMap(
  paths: Array<string | null | undefined>
): Promise<Map<string, string>> {
  return signStorageMap('student-resumes', paths);
}

export async function signGuidelineUrl(storagePath: string | null | undefined): Promise<string | null> {
  return signStorageUrl('guideline-attachments', storagePath);
}

export async function signGuidelineMap(
  paths: Array<string | null | undefined>
): Promise<Map<string, string>> {
  return signStorageMap('guideline-attachments', paths);
}
