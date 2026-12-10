export type MemberStatus = 'active' | 'inactive';
export type EmailStatus = 'pending' | 'sent' | 'failed';
export type PaymentStatus = 'under_review' | 'verified' | 'rejected';
export type MembershipStatus = 'pending_approval' | 'approved' | 'rejected';
export type RenewalStatus = 'none' | 'pending_review' | 'rejected';
export type Gender = 'Male' | 'Female' | 'Other';

export interface Member {
  id: string;
  application_id: string | null;
  member_id: string | null;
  full_name: string;
  gender: Gender | string;
  age: number;
  relation: string;
  mobile_number: string;
  email: string;
  address: string;
  any_query: string | null;
  hospital_name?: string | null;
  doctor_name?: string | null;
  aadhar_path: string | null;
  selfie_path: string | null;
  payment_screenshot_path: string | null;
  card_pdf_path: string | null;
  payment_amount: number | null;
  membership_duration_years: number | null;
  payment_status: PaymentStatus;
  membership_status: MembershipStatus;
  rejection_reason: string | null;
  status: MemberStatus;
  email_status: EmailStatus;
  email_error: string | null;
  verified_at: string | null;
  approved_at: string | null;
  rejected_at: string | null;
  issued_at: string | null;
  expires_at: string | null;
  verified_by: string | null;
  renewal_status?: RenewalStatus | null;
  renewal_plan_years?: number | null;
  renewal_amount?: number | null;
  renewal_payment_path?: string | null;
  renewal_requested_at?: string | null;
  renewal_rejection_reason?: string | null;
  last_renewed_at?: string | null;
  renewal_count?: number | null;
  renewal_reminder_30d_sent_at?: string | null;
  renewal_reminder_expired_sent_at?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface MemberUpdate {
  full_name: string;
  gender: string;
  age: number | null;
  mobile_number: string;
  email: string;
  relation: string;
  status: MemberStatus;
  address: string;
  any_query: string | null;
  hospital_name?: string | null;
  doctor_name?: string | null;
  updated_at: string;
}
