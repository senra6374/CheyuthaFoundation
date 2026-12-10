import type { NextRequest } from 'next/server';
import { handleVerifyOtpRequest } from '@/lib/server/otp-service';

export async function POST(request: NextRequest) {
  return handleVerifyOtpRequest(request);
}
