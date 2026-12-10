import type { NextRequest } from 'next/server';
import { handleIssueOtpRequest } from '@/lib/server/otp-service';

export async function POST(request: NextRequest) {
  return handleIssueOtpRequest(request, false);
}
