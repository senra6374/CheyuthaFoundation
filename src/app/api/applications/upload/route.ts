import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, isSupabaseNetworkError } from '@/lib/server/supabase-admin';
import { checkRateLimit } from '@/lib/server/rate-limit';
import { CONFIG } from '@/lib/config';

const ALLOWED_BUCKETS = new Set<string>([
  CONFIG.BUCKET_AADHAR,
  CONFIG.BUCKET_SELFIE,
  CONFIG.BUCKET_PAYMENTS,
]);

const MAX_BYTES = 10 * 1024 * 1024; // 10MB
const SAFE_PATH_REGEX = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export async function POST(request: NextRequest) {
  const rateLimited = await checkRateLimit(request, {
    keyPrefix: 'applications-upload',
    limit: 15,
    windowMs: 10 * 60 * 1000,
  });
  if (rateLimited) return rateLimited;

  try {
    const formData = await request.formData();
    const bucket = String(formData.get('bucket') || '').trim();
    const path = String(formData.get('path') || '').trim();
    const file = formData.get('file');

    if (!ALLOWED_BUCKETS.has(bucket)) {
      return NextResponse.json({ ok: false, error: 'Invalid storage bucket.' }, { status: 400 });
    }

    if (!path || path.includes('..') || path.startsWith('/') || !SAFE_PATH_REGEX.test(path)) {
      return NextResponse.json({ ok: false, error: 'Invalid storage path.' }, { status: 400 });
    }

    if (!(file instanceof Blob)) {
      return NextResponse.json({ ok: false, error: 'File is required.' }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_BYTES) {
      return NextResponse.json(
        { ok: false, error: 'File size must be between 1 byte and 10MB.' },
        { status: 400 }
      );
    }

    const contentType = (file.type || '').toLowerCase();
    if (contentType && !ALLOWED_MIME_TYPES.has(contentType)) {
      return NextResponse.json(
        { ok: false, error: 'Unsupported file type.' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const uploadType = contentType || (path.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase.storage.from(bucket).upload(path, buffer, {
      contentType: uploadType,
      upsert: true,
      cacheControl: '3600',
    });

    if (error) {
      const detail = isSupabaseNetworkError(error)
        ? `${error.message} — Supabase storage host is unreachable`
        : error.message;
      return NextResponse.json(
        { ok: false, error: `Storage upload failed (${bucket}/${path}): ${detail}` },
        { status: isSupabaseNetworkError(error) ? 502 : 500 }
      );
    }

    return NextResponse.json({ ok: true, path: data.path });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
