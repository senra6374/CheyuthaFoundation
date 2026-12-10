import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  createServiceRoleSupabaseClient,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';

function matchesCronSecret(request: NextRequest): boolean {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (!cronSecret) return false;
  const auth = request.headers.get('authorization') || '';
  if (!auth.toLowerCase().startsWith('bearer ')) return false;
  const provided = auth.slice(7).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(cronSecret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const isCron = matchesCronSecret(request);
  const admin = isCron ? null : await verifyAdminRequest(request);
  if (!isCron && !admin) {
    return NextResponse.json(
      { success: false, message: 'Unauthorized', code: 'INVALID_VERIFICATION' },
      { status: 401 }
    );
  }

  try {
    const supabase = createServiceRoleSupabaseClient();
    const { data, error } = await supabase.rpc('cleanup_expired_otp_records', {
      p_retention_hours: 24,
    });

    if (error) {
      return NextResponse.json(
        {
          success: false,
          message: 'OTP cleanup failed.',
          code: 'SERVER_CONFIGURATION_ERROR',
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Expired OTP and verification records cleaned up safely.',
      data: data || {},
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: 'OTP cleanup failed.',
        code: 'SERVER_CONFIGURATION_ERROR',
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  return POST(request);
}
