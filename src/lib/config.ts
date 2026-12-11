export const CONFIG = {
  SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
  SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '',
  BUCKET_AADHAR: 'aadhar',
  BUCKET_SELFIE: 'selfie',
  BUCKET_CARDS: 'cards',
  BUCKET_PAYMENTS: process.env.NEXT_PUBLIC_BUCKET_PAYMENTS || 'payment-screenshots',
  FN_CREATE_MEMBER: 'create-member-id',
  FN_SEND_EMAIL: 'send-card-email',
  EMAIL_API_URL: '/api/v1/send-card-email',
  UPI_ID: process.env.NEXT_PUBLIC_UPI_ID || 'cheyuthaorgan@ybl',
  UPI_PAYEE_NAME: process.env.NEXT_PUBLIC_UPI_PAYEE_NAME || 'Cheyutha Foundation',
  UPI_QR_IMAGE_URL: process.env.NEXT_PUBLIC_UPI_QR_IMAGE_URL || '',
  MEMBERSHIP_FEE_INR: 250,
  MEMBERSHIP_DURATION_YEARS: 1,
  YEAR_PREFIX: String(new Date().getFullYear()).slice(-2),
} as const;

export type MembershipPlanId = '1_year' | '10_year';

export interface MembershipPlan {
  id: MembershipPlanId;
  amount: 250 | 1000;
  durationYears: 1 | 10;
  title: string;
  shortLabel: string;
  subtitle: string;
}

export const MEMBERSHIP_PLANS: readonly MembershipPlan[] = [
  {
    id: '1_year',
    amount: 250,
    durationYears: 1,
    title: '1 Year Plan',
    shortLabel: '1 Year',
    subtitle: 'Annual membership validity',
  },
  {
    id: '10_year',
    amount: 1000,
    durationYears: 10,
    title: '10 Years Plan',
    shortLabel: '10 Years',
    subtitle: 'Long-term 10-year validity',
  },
] as const;

export function resolveMembershipPlan(planOrValue?: string | number | null): MembershipPlan {
  if (
    planOrValue === '10_year' ||
    Number(planOrValue) === 10 ||
    Number(planOrValue) === 1000
  ) {
    return MEMBERSHIP_PLANS[1];
  }
  return MEMBERSHIP_PLANS[0];
}
