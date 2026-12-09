import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { CONFIG } from '@/lib/config';

const ALLOWED_BUCKETS = new Set<string>([
  CONFIG.BUCKET_AADHAR,
  CONFIG.BUCKET_SELFIE,
  CONFIG.BUCKET_CARDS,
  CONFIG.BUCKET_PAYMENTS,
]);

export async function POST(request: NextRequest) {
  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const bucket = String(body.bucket || '').trim();
    const path = String(body.path || '').trim();
    const expiresIn = Math.min(3600, Math.max(60, Number(body.expiresIn) || 300));

    if (!ALLOWED_BUCKETS.has(bucket) || !path) {
      return NextResponse.json(
        { ok: false, error: 'Valid bucket and path are required.' },
        { status: 400 }
      );
    }

    const supabase = createServerSupabaseClient(admin.token);
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, expiresIn);

    if (error || !data?.signedUrl) {
      return NextResponse.json(
        { ok: false, error: error?.message || 'Could not generate signed URL' },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, signedUrl: data.signedUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
