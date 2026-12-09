import { NextRequest, NextResponse } from 'next/server';
import {
  createServerSupabaseClient,
  verifyAdminRequest,
} from '@/lib/server/supabase-admin';
import { CONFIG } from '@/lib/config';

const ALLOWED_STATUSES = new Set(['active', 'inactive']);
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ ok: false, error: 'Application ID is required.' }, { status: 400 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const fullName = String(body.full_name || '').trim();
    const gender = String(body.gender || '').trim();
    const ageRaw = body.age;
    const age = ageRaw === null || ageRaw === '' || ageRaw === undefined ? null : Number(ageRaw);
    const mobileNumber = String(body.mobile_number || '').trim();
    const email = String(body.email || '').trim();
    const relation = String(body.relation || '').trim();
    const status = String(body.status || '').trim();
    const address = String(body.address || '').trim();
    const anyQuery = body.any_query ? String(body.any_query).trim().slice(0, 500) : null;
    const hospitalName = body.hospital_name ? String(body.hospital_name).trim().slice(0, 150) : null;
    const doctorName = body.doctor_name ? String(body.doctor_name).trim().slice(0, 150) : null;

    if (fullName.length < 2 || !gender || !mobileNumber || !email || !address) {
      return NextResponse.json(
        { ok: false, error: 'Name, gender, mobile, email, and address are required.' },
        { status: 400 }
      );
    }

    if (!MOBILE_REGEX.test(mobileNumber)) {
      return NextResponse.json(
        { ok: false, error: 'Enter a valid 10-digit Indian mobile number.' },
        { status: 400 }
      );
    }

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json({ ok: false, error: 'Enter a valid email address.' }, { status: 400 });
    }

    if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) {
      return NextResponse.json(
        { ok: false, error: 'Age must be an integer between 1 and 120.' },
        { status: 400 }
      );
    }

    if (!ALLOWED_STATUSES.has(status)) {
      return NextResponse.json({ ok: false, error: 'Invalid status value.' }, { status: 400 });
    }

    const supabase = createServerSupabaseClient(admin.token);
    const { data, error } = await supabase
      .from('members')
      .update({
        full_name: fullName,
        gender,
        age,
        mobile_number: mobileNumber,
        email,
        relation,
        status,
        address,
        any_query: anyQuery,
        hospital_name: hospitalName,
        doctor_name: doctorName,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { ok: false, error: `Update failed: ${error.message}` },
        { status: 500 }
      );
    }
    if (!data) {
      return NextResponse.json({ ok: false, error: 'Application not found.' }, { status: 404 });
    }

    return NextResponse.json({ ok: true, member: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await verifyAdminRequest(request);
  if (!admin) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ ok: false, error: 'Application ID is required.' }, { status: 400 });
  }

  try {
    const supabase = createServerSupabaseClient(admin.token);
    const { data: member, error: fetchErr } = await supabase
      .from('members')
      .select('id, aadhar_path, selfie_path, card_pdf_path, payment_screenshot_path')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json(
        { ok: false, error: `Failed to locate application: ${fetchErr.message}` },
        { status: 500 }
      );
    }
    if (!member) {
      return NextResponse.json({ ok: false, error: 'Application not found.' }, { status: 404 });
    }

    const removeFile = async (bucket: string, path: string | null) => {
      if (!path) return;
      await supabase.storage.from(bucket).remove([path]).catch(() => {});
    };

    await Promise.all([
      removeFile(CONFIG.BUCKET_AADHAR, member.aadhar_path),
      removeFile(CONFIG.BUCKET_SELFIE, member.selfie_path),
      removeFile(CONFIG.BUCKET_CARDS, member.card_pdf_path),
      removeFile(CONFIG.BUCKET_PAYMENTS, member.payment_screenshot_path),
    ]);

    const { error: deleteErr } = await supabase.from('members').delete().eq('id', id);
    if (deleteErr) {
      return NextResponse.json(
        { ok: false, error: `Delete failed: ${deleteErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
