import { randomUUID } from 'crypto';
import { getUploadUrl, verifyS3Credentials } from '../config/s3';

const ALLOWED_CONTENT_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  'audio/ogg',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function appError(message: string, statusCode = 400): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode });
}

function safeExtension(fileName: string): string {
  const match = fileName.toLowerCase().match(/(\.[a-z0-9]{1,8})$/);
  return match?.[1] || '';
}

export async function createLearningUploadUrl(fileName: string, contentType: string) {
  if (!ALLOWED_CONTENT_TYPES.has(contentType.toLowerCase())) {
    throw appError('Unsupported learning media type. Use MP4, MP3/M4A/WAV, PDF, DOCX, TXT, PNG, JPEG or WebP.');
  }
  const extension = safeExtension(fileName);
  const now = new Date();
  const folder = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const key = `learning/${folder}/${randomUUID()}${extension}`;
  // Signing alone can succeed with a stale or invalid key pair.
  await verifyS3Credentials();
  let uploadUrl: string;
  try {
    uploadUrl = await getUploadUrl(key, contentType);
  } catch {
    throw Object.assign(new Error('Learning media upload is unavailable. Check storage credentials and bucket configuration, then retry.'), {
      statusCode: 503, apiCode: 'LEARNING_MEDIA_STORAGE_UNAVAILABLE',
    });
  }
  return { uploadUrl, key, contentType, maxRecommendedBytes: 500 * 1024 * 1024 };
}
