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

function formatIstDateKey(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

function formatIstDateDisplay(dateKey: string): string {
  if (dateKey === 'Unknown') return 'Unknown';
  const d = new Date(`${dateKey}T00:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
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
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;

  let verifiedCount = 0;
  let underReviewCount = 0;
  let paymentRejectedCount = 0;

  let plan1YearCount = 0;
  let plan1YearVerifiedCount = 0;
  let plan10YearCount = 0;
  let plan10YearVerifiedCount = 0;

  let verifiedRevenue = 0;
  let pendingRevenue = 0;

  const dailyMap = new Map<
    string,
    {
      approved: number;
      pending: number;
      rejected: number;
      plan1y: number;
      plan10y: number;
      verifiedRev: number;
      pendingRev: number;
    }
  >();

  const hospitalDoctorMap = new Map<
    string,
    {
      hospital: string;
      doctor: string;
      approved: number;
      pending: number;
      rejected: number;
      verifiedRev: number;
    }
  >();

  for (const m of members) {
    const amount = Number(m.payment_amount) === 1000 ? 1000 : 250;
    const years = Number(m.membership_duration_years) === 10 ? 10 : 1;

    if (years === 10) {
      plan10YearCount++;
      if (m.payment_status === 'verified') plan10YearVerifiedCount++;
    } else {
      plan1YearCount++;
      if (m.payment_status === 'verified') plan1YearVerifiedCount++;
    }

    if (m.membership_status === 'approved') approvedCount++;
    else if (m.membership_status === 'rejected') rejectedCount++;
    else pendingCount++;

    if (m.payment_status === 'verified') {
      verifiedCount++;
      verifiedRevenue += amount;
    } else if (m.payment_status === 'rejected') {
      paymentRejectedCount++;
    } else {
      underReviewCount++;
      pendingRevenue += amount;
    }

    // Daily aggregation
    const dayKey = formatIstDateKey(m.created_at);
    const dayBucket = dailyMap.get(dayKey) || {
      approved: 0,
      pending: 0,
      rejected: 0,
      plan1y: 0,
      plan10y: 0,
      verifiedRev: 0,
      pendingRev: 0,
    };
    if (m.membership_status === 'approved') dayBucket.approved++;
    else if (m.membership_status === 'rejected') dayBucket.rejected++;
    else dayBucket.pending++;
    if (years === 10) dayBucket.plan10y++;
    else dayBucket.plan1y++;
    if (m.payment_status === 'verified') dayBucket.verifiedRev += amount;
    else if (m.payment_status !== 'rejected') dayBucket.pendingRev += amount;
    dailyMap.set(dayKey, dayBucket);

    // Hospital & Doctor aggregation
    const hosp = sanitizeExcelText(m.hospital_name) || 'Not Specified';
    const doc = sanitizeExcelText(m.doctor_name) || 'Not Specified';
    const hdKey = `${hosp.toLowerCase()}|||${doc.toLowerCase()}`;
    const hdBucket = hospitalDoctorMap.get(hdKey) || {
      hospital: hosp,
      doctor: doc,
      approved: 0,
      pending: 0,
      rejected: 0,
      verifiedRev: 0,
    };
    if (m.membership_status === 'approved') hdBucket.approved++;
    else if (m.membership_status === 'rejected') hdBucket.rejected++;
    else hdBucket.pending++;
    if (m.payment_status === 'verified') hdBucket.verifiedRev += amount;
    hospitalDoctorMap.set(hdKey, hdBucket);
  }

  const periodText = options.startDate
    ? `${formatReportTimestamp(options.startDate.toISOString())} to ${formatReportTimestamp(
        options.endDate.toISOString()
      )}`
    : `All Time up to ${formatReportTimestamp(options.endDate.toISOString())}`;

  const headerStyle = {
    fontWeight: 'bold' as const,
    textColor: '#FFFFFF',
    backgroundColor: '#0B4F5C',
    alignVertical: 'center' as const,
  };

  const sectionStyle = {
    fontWeight: 'bold' as const,
    textColor: '#0B4F5C',
    backgroundColor: '#EBF4F5',
    alignVertical: 'center' as const,
  };

  // =========================================================================
  // SHEET 1: EXECUTIVE SUMMARY
  // =========================================================================
  const filterRows: Row[] =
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
              columnSpan: 2,
            },
            null,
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
        columnSpan: 3,
      },
      null,
      null,
    ],
    [
      { value: 'Report Window', type: String, fontWeight: 'bold', textColor: '#3E505B' },
      { value: `${options.rangeLabel} (${periodText})`, type: String, columnSpan: 2 },
      null,
    ],
    [
      { value: 'Generated On (IST)', type: String, fontWeight: 'bold', textColor: '#3E505B' },
      { value: formatReportTimestamp(options.endDate.toISOString()), type: String, columnSpan: 2 },
      null,
    ],
    ...filterRows,
    [null, null, null],
    [
      { value: 'Metric', type: String, ...headerStyle, height: 24 },
      { value: 'Count / Amount', type: String, ...headerStyle, align: 'right', height: 24 },
      { value: 'Breakdown', type: String, ...headerStyle, align: 'right', height: 24 },
    ],
    [
      { value: '1. APPLICATION REVIEW SUMMARY', type: String, ...sectionStyle, columnSpan: 3, height: 22 },
      null,
      null,
    ],
    [
      { value: 'Approved Memberships', type: String },
      { value: approvedCount, type: Number, format: '#,##0', align: 'right', textColor: '#16794F' },
      { value: 'Payment verified & card issued', type: String, align: 'right' },
    ],
    [
      { value: 'Pending Approval', type: String },
      { value: pendingCount, type: Number, format: '#,##0', align: 'right', textColor: '#B45309' },
      { value: 'Under admin review', type: String, align: 'right' },
    ],
    [
      { value: 'Rejected Applications', type: String },
      { value: rejectedCount, type: Number, format: '#,##0', align: 'right', textColor: '#B91C1C' },
      { value: 'Payment proof rejected', type: String, align: 'right' },
    ],
    [
      { value: '2. PAYMENTS, PLANS & REVENUE', type: String, ...sectionStyle, columnSpan: 3, height: 22 },
      null,
      null,
    ],
    [
      { value: 'Payments Verified', type: String },
      { value: verifiedCount, type: Number, format: '#,##0', align: 'right' },
      { value: `${plan1YearVerifiedCount} (1Y) | ${plan10YearVerifiedCount} (10Y)`, type: String, align: 'right' },
    ],
    [
      { value: 'Payments Under Review', type: String },
      { value: underReviewCount, type: Number, format: '#,##0', align: 'right' },
      { value: 'Awaiting verification', type: String, align: 'right' },
    ],
    [
      { value: 'Payments Rejected', type: String },
      { value: paymentRejectedCount, type: Number, format: '#,##0', align: 'right' },
      { value: 'Awaiting resubmission', type: String, align: 'right' },
    ],
    [
      { value: '1-Year Plan Applications (₹250)', type: String },
      { value: plan1YearCount, type: Number, format: '#,##0', align: 'right' },
      { value: `${plan1YearVerifiedCount} verified`, type: String, align: 'right' },
    ],
    [
      { value: '10-Year Plan Applications (₹1,000)', type: String },
      { value: plan10YearCount, type: Number, format: '#,##0', align: 'right' },
      { value: `${plan10YearVerifiedCount} verified`, type: String, align: 'right' },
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
      {
        value: `₹${(plan1YearVerifiedCount * 250).toLocaleString('en-IN')} (1Y) + ₹${(
          plan10YearVerifiedCount * 1000
        ).toLocaleString('en-IN')} (10Y)`,
        type: String,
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
      { value: 'Pending verification', type: String, align: 'right' },
    ],
  ];

  // =========================================================================
  // SHEET 2: DAILY BREAKDOWN
  // =========================================================================
  const dailyHeader: Row = [
    'Date (IST)',
    'Approved',
    'Pending',
    'Rejected',
    '1-Year Plans',
    '10-Year Plans',
    'Verified Revenue (INR)',
    'Pending Revenue (INR)',
  ].map((h) => ({ ...headerStyle, value: h, type: String, height: 24 }));

  const sortedDays = Array.from(dailyMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const dailyRows: Row[] = sortedDays.map(([dayKey, d]) => [
    { value: formatIstDateDisplay(dayKey), type: String },
    { value: d.approved, type: Number, format: '#,##0', align: 'right' },
    { value: d.pending, type: Number, format: '#,##0', align: 'right' },
    { value: d.rejected, type: Number, format: '#,##0', align: 'right' },
    { value: d.plan1y, type: Number, format: '#,##0', align: 'right' },
    { value: d.plan10y, type: Number, format: '#,##0', align: 'right' },
    { value: d.verifiedRev, type: Number, format: '#,##0', align: 'right' },
    { value: d.pendingRev, type: Number, format: '#,##0', align: 'right' },
  ]);

  // =========================================================================
  // SHEET 3: HOSPITALS & DOCTORS
  // =========================================================================
  const hdHeader: Row = [
    'Hospital Name',
    'Doctor Name',
    'Approved',
    'Pending',
    'Rejected',
    'Verified Revenue (INR)',
  ].map((h) => ({ ...headerStyle, value: h, type: String, height: 24 }));

  const sortedHd = Array.from(hospitalDoctorMap.values()).sort(
    (a, b) => b.approved + b.pending + b.rejected - (a.approved + a.pending + a.rejected)
  );
  const hdRows: Row[] = sortedHd.map((item) => [
    { value: item.hospital, type: String },
    { value: item.doctor, type: String },
    { value: item.approved, type: Number, format: '#,##0', align: 'right' },
    { value: item.pending, type: Number, format: '#,##0', align: 'right' },
    { value: item.rejected, type: Number, format: '#,##0', align: 'right' },
    { value: item.verifiedRev, type: Number, format: '#,##0', align: 'right' },
  ]);

  // =========================================================================
  // SHEET 4: APPLICATIONS LEDGER
  // =========================================================================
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
    'Rejection Reason',
    'Address',
    'Query / Notes',
    'Submitted On (IST)',
  ];

  const headerRow: Row = appHeaders.map((h) => ({
    value: h,
    type: String,
    ...headerStyle,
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
      { value: sanitizeExcelText(m.rejection_reason) || '—', type: String, wrap: true },
      { value: sanitizeExcelText(m.address) || '—', type: String, wrap: true },
      { value: sanitizeExcelText(m.any_query) || '—', type: String, wrap: true },
      { value: formatReportTimestamp(m.created_at), type: String },
    ];
  });

  const sheets: Sheet<FileContent>[] = [
    {
      sheet: 'Executive Summary',
      data: summaryData,
      columns: [{ width: 38 }, { width: 22 }, { width: 34 }],
    },
    {
      sheet: 'Daily Breakdown',
      data: [dailyHeader, ...dailyRows],
      stickyRowsCount: 1,
      columns: [
        { width: 16 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 14 },
        { width: 14 },
        { width: 22 },
        { width: 22 },
      ],
    },
    {
      sheet: 'Hospitals & Doctors',
      data: [hdHeader, ...hdRows],
      stickyRowsCount: 1,
      columns: [
        { width: 26 },
        { width: 24 },
        { width: 12 },
        { width: 12 },
        { width: 12 },
        { width: 22 },
      ],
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
        { width: 26 },
        { width: 34 },
        { width: 28 },
        { width: 22 },
      ],
    },
  ];

  const result = writeXlsxFile(sheets);
  const arrayBuf = await result.toArrayBuffer();
  return Buffer.from(arrayBuf);
}
