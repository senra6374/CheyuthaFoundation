import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  getPublicOrigin,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { sendSingleMemberRenewalReminder } from '@/lib/server/renewal-reminders';
import type { Member } from '@/types/member';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = createServerSupabaseClient(admin.token);

  try {
    const { data: member, error: fetchErr } = await supabase
      .from('members')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr || !member) {
      return NextResponse.json({ ok: false, error: 'Member not found.' }, { status: 404 });
    }

    const result = await sendSingleMemberRenewalReminder({
      supabase,
      member: member as Member,
      origin: getPublicOrigin(request),
    });

    return NextResponse.json({
      ok: true,
      memberId: member.member_id,
      stage: result.stage,
      sentAt: result.sentAt,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
