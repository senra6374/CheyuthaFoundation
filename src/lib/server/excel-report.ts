import writeXlsxFile, {
  type FileContent,
  type Row,
  type Sheet,
} from 'write-excel-file/universal-single-thread';
import type { Member } from '@/types/member';

export interface WeeklyReportOptions {
  rangeLabel: string;
  startDate: Date | null;
  endDate: Date;
  paymentStatus?: string;
  membershipStatus?: string;
}

function sanitizeExcelText(value: unknown): string {
  const str = String(value ?? '').trim();
  if (!str) return '';
  if (/^[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function formatReportTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

function formatShortTitle(value: string | null | undefined, fallback: string): string {
  const raw = (value || fallback).replace(/_/g, ' ');
  return raw.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export async function buildWeeklyReportWorkbook(
  members: Member[],
  options: WeeklyReportOptions
): Promise<Buffer> {
  const totalCount = members.length;
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;
  let verifiedCount = 0;
  let underReviewCount = 0;
  let plan1YearCount = 0;
  let plan10YearCount = 0;
  let verifiedRevenue = 0;
  let pendingRevenue = 0;

  for (const m of members) {
    const amount = Number(m.payment_amount) === 1000 ? 1000 : 250;
    const years = Number(m.membership_duration_years) === 10 ? 10 : 1;

    if (years === 10) plan10YearCount++;
    else plan1YearCount++;

    if (m.membership_status === 'approved') approvedCount++;
    else if (m.membership_status === 'rejected') rejectedCount++;
    else pendingCount++;

    if (m.payment_status === 'verified') {
      verifiedCount++;
      verifiedRevenue += amount;
    } else if (m.payment_status !== 'rejected') {
      underReviewCount++;
      pendingRevenue += amount;
    }
  }

  const periodText = options.startDate
    ? `${formatReportTimestamp(options.startDate.toISOString())} to ${formatReportTimestamp(
        options.endDate.toISOString()
      )}`
    : `All Time up to ${formatReportTimestamp(options.endDate.toISOString())}`;

  const summaryHeaderStyle = {
    fontWeight: 'bold' as const,
    textColor: '#FFFFFF',
    backgroundColor: '#0B4F5C',
    alignVertical: 'center' as const,
  };

  const filterRow: Row[] =
    options.paymentStatus || options.membershipStatus
      ? [
          [
            { value: 'Applied Filters', type: String, fontWeight: 'bold', textColor: '#3E505B' },
            {
              value: [
                options.paymentStatus
                  ? `Payment: ${formatShortTitle(options.paymentStatus, '')}`
                  : null,
                options.membershipStatus
                  ? `Membership: ${formatShortTitle(options.membershipStatus, '')}`
                  : null,
              ]
                .filter(Boolean)
                .join(' | '),
              type: String,
            },
          ],
        ]
      : [];

  const summaryData: Row[] = [
    [
      {
        value: 'Cheyutha Foundation — Weekly Membership & Payment Report',
        type: String,
        fontWeight: 'bold',
        fontSize: 14,
        textColor: '#0B4F5C',
        columnSpan: 2,
      },
      null,
    ],
    [
      { value: 'Report Window', type: String, fontWeight: 'bold', textColor: '#3E505B' },
      { value: `${options.rangeLabel} (${periodText})`, type: String },
    ],
    [
      { value: 'Generated On (IST)', type: String, fontWeight: 'bold', textColor: '#3E505B' },
      { value: formatReportTimestamp(options.endDate.toISOString()), type: String },
    ],
    ...filterRow,
    [null, null],
    [
      { value: 'Metric', type: String, ...summaryHeaderStyle, height: 24 },
      { value: 'Value', type: String, ...summaryHeaderStyle, align: 'right', height: 24 },
    ],
    [
      { value: 'Total Applications', type: String, fontWeight: 'bold' },
      { value: totalCount, type: Number, format: '#,##0', align: 'right' },
    ],
    [
      { value: 'Approved Memberships', type: String },
      { value: approvedCount, type: Number, format: '#,##0', align: 'right' },
    ],
    [
      { value: 'Pending Approval', type: String },
      { value: pendingCount, type: Number, format: '#,##0', align: 'right' },
    ],
    [
      { value: 'Rejected Applications', type: String },
      { value: rejectedCount, type: Number, format: '#,##0', align: 'right' },
    ],
    [
      { value: 'Payments Verified', type: String },
      { value: verifiedCount, type: Number, format: '#,##0', align: 'right' },
    ],
    [
      { value: 'Payments Under Review', type: String },
      { value: underReviewCount, type: Number, format: '#,##0', align: 'right' },
    ],
    [
      { value: '1-Year Plan Applications (₹250)', type: String },
      { value: plan1YearCount, type: Number, format: '#,##0', align: 'right' },
    ],
    [
      { value: '10-Year Plan Applications (₹1,000)', type: String },
      { value: plan10YearCount, type: Number, format: '#,##0', align: 'right' },
    ],
    [
      { value: 'Verified Revenue (INR)', type: String, fontWeight: 'bold', textColor: '#16794F' },
      {
        value: verifiedRevenue,
        type: Number,
        format: '#,##0',
        fontWeight: 'bold',
        textColor: '#16794F',
        align: 'right',
      },
    ],
    [
      { value: 'Pending Review Amount (INR)', type: String, textColor: '#B45309' },
      {
        value: pendingRevenue,
        type: Number,
        format: '#,##0',
        textColor: '#B45309',
        align: 'right',
      },
    ],
  ];

  const appHeaders = [
    '#',
    'Application ID',
    'Member ID',
    'Full Name',
    'Gender',
    'Age',
    'Relation',
    'Mobile Number',
    'Email',
    'Hospital Name',
    'Doctor Name',
    'Plan',
    'Fee (INR)',
    'Payment Status',
    'Membership Status',
    'Card Status',
    'Email Status',
    'Rejection Reason',
    'Address',
    'Query / Notes',
    'Submitted On',
    'Approved On',
    'Expires On',
  ];

  const headerRow: Row = appHeaders.map((h) => ({
    value: h,
    type: String,
    fontWeight: 'bold' as const,
    textColor: '#FFFFFF',
    backgroundColor: '#0B4F5C',
    alignVertical: 'center' as const,
    height: 26,
  }));

  const bodyRows: Row[] = members.map((m, idx) => {
    const amount = Number(m.payment_amount) === 1000 ? 1000 : 250;
    const years = Number(m.membership_duration_years) === 10 ? 10 : 1;
    const planLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;

    return [
      { value: idx + 1, type: Number, format: '0', align: 'center' as const },
      { value: m.application_id || '—', type: String },
      { value: m.member_id || '—', type: String },
      { value: sanitizeExcelText(m.full_name) || '—', type: String },
      { value: m.gender || '—', type: String },
      typeof m.age === 'number' && Number.isFinite(m.age)
        ? { value: m.age, type: Number, format: '0' }
        : { value: '—', type: String },
      { value: m.relation || '—', type: String },
      { value: m.mobile_number || '—', type: String },
      { value: m.email || '—', type: String },
      { value: sanitizeExcelText(m.hospital_name) || '—', type: String },
      { value: sanitizeExcelText(m.doctor_name) || '—', type: String },
      { value: planLabel, type: String },
      { value: amount, type: Number, format: '#,##0', align: 'right' as const },
      { value: formatShortTitle(m.payment_status, 'under_review'), type: String },
      { value: formatShortTitle(m.membership_status, 'pending_approval'), type: String },
      { value: formatShortTitle(m.status, 'inactive'), type: String },
      { value: formatShortTitle(m.email_status, 'pending'), type: String },
      { value: sanitizeExcelText(m.rejection_reason) || '—', type: String, wrap: true },
      { value: sanitizeExcelText(m.address) || '—', type: String, wrap: true },
      { value: sanitizeExcelText(m.any_query) || '—', type: String, wrap: true },
      { value: formatReportTimestamp(m.created_at), type: String },
      { value: formatReportTimestamp(m.approved_at), type: String },
      { value: formatReportTimestamp(m.expires_at), type: String },
    ];
  });

  const sheets: Sheet<FileContent>[] = [
    {
      sheet: 'Summary',
      data: summaryData,
      columns: [{ width: 34 }, { width: 48 }],
    },
    {
      sheet: 'Applications',
      data: [headerRow, ...bodyRows],
      stickyRowsCount: 1,
      columns: [
        { width: 6 },
        { width: 16 },
        { width: 14 },
        { width: 24 },
        { width: 10 },
        { width: 8 },
        { width: 12 },
        { width: 15 },
        { width: 28 },
        { width: 22 },
        { width: 22 },
        { width: 12 },
        { width: 12 },
        { width: 16 },
        { width: 18 },
        { width: 12 },
        { width: 13 },
        { width: 26 },
        { width: 34 },
        { width: 28 },
        { width: 22 },
        { width: 22 },
        { width: 22 },
      ],
    },
  ];

  const result = await writeXlsxFile(sheets);
  const arrayBuf = await result.toArrayBuffer();
  return Buffer.from(arrayBuf);
}
