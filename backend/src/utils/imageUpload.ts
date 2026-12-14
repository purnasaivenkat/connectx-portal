import multer from 'multer';
import { env } from '../config/env.js';
import { supabaseAdmin } from '../config/supabase.js';
import { badRequest } from './errors.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = file.originalname.toLowerCase();
    const okExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].some((e) => ext.endsWith(e));
    if (!okExt || !ALLOWED_IMAGE_MIMES.has(file.mimetype.toLowerCase())) {
      cb(badRequest('Only PNG, JPEG, WEBP, or GIF image files are allowed', 'INVALID_IMAGE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

export function assertImageBuffer(file: Express.Multer.File): string {
  const buf = file.buffer;
  if (buf.length < 12) {
    throw badRequest('Invalid or empty image file', 'INVALID_IMAGE_CONTENT');
  }
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  // GIF
  if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
  // WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  throw badRequest('Uploaded file header is not a valid image', 'INVALID_IMAGE_CONTENT');
}

let mediaBucketReady = false;

export async function uploadPortalImage(params: {
  folder: 'hackathons' | 'achievements' | 'branding' | 'avatars' | 'companies';
  ownerId: string;
  file: Express.Multer.File;
}): Promise<{ storagePath: string; publicUrl: string }> {
  const ext = assertImageBuffer(params.file);
  if (!mediaBucketReady) {
    await supabaseAdmin.storage
      .createBucket('portal-media', {
        public: true,
        fileSizeLimit: MAX_IMAGE_BYTES,
        allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
      })
      .catch(() => undefined);
    mediaBucketReady = true;
  }

  const safeName = params.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.[^.]+$/, '');
  const storagePath = `${params.folder}/${params.ownerId}/${Date.now()}_${safeName || 'img'}.${ext}`;

  const { error: uploadErr } = await supabaseAdmin.storage
    .from('portal-media')
    .upload(storagePath, params.file.buffer, {
      contentType: params.file.mimetype || `image/${ext === 'jpg' ? 'jpeg' : ext}`,
      upsert: true,
    });

  if (uploadErr) {
    throw badRequest(`Image upload failed: ${uploadErr.message}`, 'STORAGE_UPLOAD_FAILED');
  }

  const { data } = supabaseAdmin.storage.from('portal-media').getPublicUrl(storagePath);
  const publicUrl =
    data?.publicUrl || `${env.supabaseUrl}/storage/v1/object/public/portal-media/${storagePath}`;
  return { storagePath, publicUrl };
}
