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

const BORDER_LIGHT = {
  borderColor: '#CBD5E1',
  borderStyle: 'thin' as const,
};

const HEADER_STYLE = {
  fontWeight: 'bold' as const,
  textColor: '#FFFFFF',
  backgroundColor: '#0B4F5C',
  alignVertical: 'center' as const,
  borderColor: '#083D47',
  borderStyle: 'thin' as const,
};

const SECTION_STYLE = {
  fontWeight: 'bold' as const,
  textColor: '#0B4F5C',
  backgroundColor: '#EBF4F5',
  alignVertical: 'center' as const,
  borderColor: '#C6DFE3',
  borderStyle: 'thin' as const,
};

const TOTAL_STYLE = {
  fontWeight: 'bold' as const,
  textColor: '#0B4F5C',
  backgroundColor: '#EBF4F5',
  alignVertical: 'center' as const,
  borderColor: '#94A3B8',
  borderStyle: 'thin' as const,
};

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

function statusTextColor(status: string | null | undefined): string {
  if (status === 'verified' || status === 'approved') return '#16794F';
  if (status === 'rejected') return '#B91C1C';
  return '#B45309';
}

export async function buildWeeklyReportWorkbook(
  members: Member[],
  options: WeeklyReportOptions
): Promise<Buffer> {
  let approvedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;

  let plan1YearCount = 0;
  let plan1YearVerifiedCount = 0;
  let plan10YearCount = 0;
  let plan10YearVerifiedCount = 0;

  let verifiedRevenue = 0;
  let pendingRevenue = 0;
  let rejectedAmount = 0;

  let medicalInfoCount = 0;
  let supportQueryCount = 0;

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
      verifiedRevenue += amount;
    } else if (m.payment_status === 'rejected') {
      rejectedAmount += amount;
    } else {
      pendingRevenue += amount;
    }

    if ((m.hospital_name || '').trim() || (m.doctor_name || '').trim()) {
      medicalInfoCount++;
    }
    if ((m.any_query || '').trim()) {
      supportQueryCount++;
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

  // =========================================================================
  // SHEET 1: EXECUTIVE SUMMARY
  // =========================================================================
  const filterRows: Row[] =
    options.paymentStatus || options.membershipStatus
      ? [
          [
            {
              value: 'Applied Filters',
              type: String,
              fontWeight: 'bold',
              textColor: '#3E505B',
              ...BORDER_LIGHT,
              backgroundColor: '#F8FAFC',
            },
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
              ...BORDER_LIGHT,
            },
            null,
          ],
        ]
      : [];

  const summaryData: Row[] = [
    [
      {
        value: 'CHEYUTHA FOUNDATION FOR ORGAN TRANSPLANTS',
        type: String,
        fontWeight: 'bold',
        fontSize: 13,
        textColor: '#FFFFFF',
        backgroundColor: '#0B4F5C',
        alignVertical: 'center',
        height: 26,
        columnSpan: 3,
      },
      null,
      null,
    ],
    [
      {
        value: 'Weekly Membership & Payment Verification Report',
        type: String,
        fontWeight: 'bold',
        fontSize: 11,
        textColor: '#0B4F5C',
        backgroundColor: '#EBF4F5',
        alignVertical: 'center',
        height: 22,
        columnSpan: 3,
      },
      null,
      null,
    ],
    [
      {
        value: 'Report Period',
        type: String,
        fontWeight: 'bold',
        textColor: '#3E505B',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
      { value: `${options.rangeLabel} (${periodText})`, type: String, columnSpan: 2, ...BORDER_LIGHT },
      null,
    ],
    [
      {
        value: 'Generated On (IST)',
        type: String,
        fontWeight: 'bold',
        textColor: '#3E505B',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
      {
        value: formatReportTimestamp(options.endDate.toISOString()),
        type: String,
        columnSpan: 2,
        ...BORDER_LIGHT,
      },
      null,
    ],
    ...filterRows,
    [null, null, null],
    [
      { value: 'Metric', type: String, ...HEADER_STYLE, height: 24 },
      { value: 'Count / Amount', type: String, ...HEADER_STYLE, align: 'right', height: 24 },
      { value: 'Details / Breakdown', type: String, ...HEADER_STYLE, align: 'right', height: 24 },
    ],
    [
      { value: '1. APPLICATION REVIEW SUMMARY', type: String, ...SECTION_STYLE, columnSpan: 3, height: 22 },
      null,
      null,
    ],
    [
      { value: 'Approved Memberships', type: String, ...BORDER_LIGHT },
      {
        value: approvedCount,
        type: Number,
        format: '#,##0',
        align: 'right',
        fontWeight: 'bold',
        textColor: '#16794F',
        ...BORDER_LIGHT,
      },
      { value: 'Payment verified & card issued', type: String, align: 'right', textColor: '#56667A', ...BORDER_LIGHT },
    ],
    [
      { value: 'Pending Approval', type: String, backgroundColor: '#F8FAFC', ...BORDER_LIGHT },
      {
        value: pendingCount,
        type: Number,
        format: '#,##0',
        align: 'right',
        fontWeight: 'bold',
        textColor: '#B45309',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
      {
        value: 'Under admin review',
        type: String,
        align: 'right',
        textColor: '#56667A',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
    ],
    [
      { value: 'Rejected Applications', type: String, ...BORDER_LIGHT },
      {
        value: rejectedCount,
        type: Number,
        format: '#,##0',
        align: 'right',
        fontWeight: 'bold',
        textColor: '#B91C1C',
        ...BORDER_LIGHT,
      },
      { value: 'Awaiting payment resubmission', type: String, align: 'right', textColor: '#56667A', ...BORDER_LIGHT },
    ],
    [
      { value: '2. PLANS & PAYMENT REVENUE', type: String, ...SECTION_STYLE, columnSpan: 3, height: 22 },
      null,
      null,
    ],
    [
      { value: '1-Year Plan Applications (₹250)', type: String, ...BORDER_LIGHT },
      { value: plan1YearCount, type: Number, format: '#,##0', align: 'right', ...BORDER_LIGHT },
      { value: `${plan1YearVerifiedCount} verified`, type: String, align: 'right', textColor: '#56667A', ...BORDER_LIGHT },
    ],
    [
      { value: '10-Year Plan Applications (₹1,000)', type: String, backgroundColor: '#F8FAFC', ...BORDER_LIGHT },
      {
        value: plan10YearCount,
        type: Number,
        format: '#,##0',
        align: 'right',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
      {
        value: `${plan10YearVerifiedCount} verified`,
        type: String,
        align: 'right',
        textColor: '#56667A',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
    ],
    [
      { value: 'Verified Revenue', type: String, fontWeight: 'bold', textColor: '#16794F', ...BORDER_LIGHT },
      {
        value: verifiedRevenue,
        type: Number,
        format: '₹#,##0',
        fontWeight: 'bold',
        textColor: '#16794F',
        align: 'right',
        ...BORDER_LIGHT,
      },
      {
        value: `₹${(plan1YearVerifiedCount * 250).toLocaleString('en-IN')} (1Y) + ₹${(
          plan10YearVerifiedCount * 1000
        ).toLocaleString('en-IN')} (10Y)`,
        type: String,
        align: 'right',
        textColor: '#16794F',
        ...BORDER_LIGHT,
      },
    ],
    [
      { value: 'Pending Review Amount', type: String, textColor: '#B45309', backgroundColor: '#F8FAFC', ...BORDER_LIGHT },
      {
        value: pendingRevenue,
        type: Number,
        format: '₹#,##0',
        textColor: '#B45309',
        align: 'right',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
      {
        value: 'Pending admin verification',
        type: String,
        align: 'right',
        textColor: '#56667A',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
    ],
    [
      { value: 'Rejected Payment Amount', type: String, textColor: '#B91C1C', ...BORDER_LIGHT },
      {
        value: rejectedAmount,
        type: Number,
        format: '₹#,##0',
        textColor: '#B91C1C',
        align: 'right',
        ...BORDER_LIGHT,
      },
      { value: 'Rejected payment screenshots', type: String, align: 'right', textColor: '#56667A', ...BORDER_LIGHT },
    ],
    [
      { value: '3. CARE & PATIENT SUPPORT', type: String, ...SECTION_STYLE, columnSpan: 3, height: 22 },
      null,
      null,
    ],
    [
      { value: 'Hospital / Doctor Details Provided', type: String, ...BORDER_LIGHT },
      { value: medicalInfoCount, type: Number, format: '#,##0', align: 'right', ...BORDER_LIGHT },
      { value: 'Applications with hospital or doctor', type: String, align: 'right', textColor: '#56667A', ...BORDER_LIGHT },
    ],
    [
      { value: 'Support / Query Requests', type: String, backgroundColor: '#F8FAFC', ...BORDER_LIGHT },
      {
        value: supportQueryCount,
        type: Number,
        format: '#,##0',
        align: 'right',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
      {
        value: 'Applicants requesting assistance',
        type: String,
        align: 'right',
        textColor: '#56667A',
        backgroundColor: '#F8FAFC',
        ...BORDER_LIGHT,
      },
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
    'Verified Revenue (₹)',
    'Pending Revenue (₹)',
  ].map((h, i) => ({
    ...HEADER_STYLE,
    value: h,
    type: String,
    align: i === 0 ? 'left' : 'right',
    height: 24,
  }));

  const sortedDays = Array.from(dailyMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  const dailyRows: Row[] =
    sortedDays.length > 0
      ? sortedDays.map(([dayKey, d], idx) => {
          const rowBg = idx % 2 === 1 ? { backgroundColor: '#F8FAFC' } : {};
          return [
            { value: formatIstDateDisplay(dayKey), type: String, ...rowBg, ...BORDER_LIGHT },
            { value: d.approved, type: Number, format: '#,##0', align: 'right', textColor: '#16794F', ...rowBg, ...BORDER_LIGHT },
            { value: d.pending, type: Number, format: '#,##0', align: 'right', textColor: '#B45309', ...rowBg, ...BORDER_LIGHT },
            { value: d.rejected, type: Number, format: '#,##0', align: 'right', textColor: '#B91C1C', ...rowBg, ...BORDER_LIGHT },
            { value: d.plan1y, type: Number, format: '#,##0', align: 'right', ...rowBg, ...BORDER_LIGHT },
            { value: d.plan10y, type: Number, format: '#,##0', align: 'right', ...rowBg, ...BORDER_LIGHT },
            { value: d.verifiedRev, type: Number, format: '₹#,##0', align: 'right', fontWeight: 'bold', ...rowBg, ...BORDER_LIGHT },
            { value: d.pendingRev, type: Number, format: '₹#,##0', align: 'right', ...rowBg, ...BORDER_LIGHT },
          ];
        })
      : [
          [
            {
              value: 'No applications recorded in this period.',
              type: String,
              columnSpan: 8,
              align: 'center',
              textColor: '#56667A',
              ...BORDER_LIGHT,
            },
            null,
            null,
            null,
            null,
            null,
            null,
            null,
          ],
        ];

  const dailyTotalsRow: Row = [
    { value: 'WEEKLY TOTAL', type: String, ...TOTAL_STYLE, height: 22 },
    { value: approvedCount, type: Number, format: '#,##0', align: 'right', ...TOTAL_STYLE },
    { value: pendingCount, type: Number, format: '#,##0', align: 'right', ...TOTAL_STYLE },
    { value: rejectedCount, type: Number, format: '#,##0', align: 'right', ...TOTAL_STYLE },
    { value: plan1YearCount, type: Number, format: '#,##0', align: 'right', ...TOTAL_STYLE },
    { value: plan10YearCount, type: Number, format: '#,##0', align: 'right', ...TOTAL_STYLE },
    { value: verifiedRevenue, type: Number, format: '₹#,##0', align: 'right', ...TOTAL_STYLE },
    { value: pendingRevenue, type: Number, format: '₹#,##0', align: 'right', ...TOTAL_STYLE },
  ];

  // =========================================================================
  // SHEET 3: HOSPITALS & DOCTORS
  // =========================================================================
  const hdHeader: Row = [
    'Hospital Name',
    'Doctor Name',
    'Approved',
    'Pending',
    'Rejected',
    'Verified Revenue (₹)',
  ].map((h, i) => ({
    ...HEADER_STYLE,
    value: h,
    type: String,
    align: i < 2 ? 'left' : 'right',
    height: 24,
  }));

  const sortedHd = Array.from(hospitalDoctorMap.values()).sort((a, b) => {
    const aUnset = a.hospital === 'Not Specified' && a.doctor === 'Not Specified' ? 1 : 0;
    const bUnset = b.hospital === 'Not Specified' && b.doctor === 'Not Specified' ? 1 : 0;
    if (aUnset !== bUnset) return aUnset - bUnset;
    return b.approved + b.pending + b.rejected - (a.approved + a.pending + a.rejected);
  });

  const hdRows: Row[] =
    sortedHd.length > 0
      ? sortedHd.map((item, idx) => {
          const rowBg = idx % 2 === 1 ? { backgroundColor: '#F8FAFC' } : {};
          return [
            { value: item.hospital, type: String, ...rowBg, ...BORDER_LIGHT },
            { value: item.doctor, type: String, ...rowBg, ...BORDER_LIGHT },
            { value: item.approved, type: Number, format: '#,##0', align: 'right', textColor: '#16794F', ...rowBg, ...BORDER_LIGHT },
            { value: item.pending, type: Number, format: '#,##0', align: 'right', textColor: '#B45309', ...rowBg, ...BORDER_LIGHT },
            { value: item.rejected, type: Number, format: '#,##0', align: 'right', textColor: '#B91C1C', ...rowBg, ...BORDER_LIGHT },
            { value: item.verifiedRev, type: Number, format: '₹#,##0', align: 'right', fontWeight: 'bold', ...rowBg, ...BORDER_LIGHT },
          ];
        })
      : [
          [
            {
              value: 'No hospital or doctor records in this period.',
              type: String,
              columnSpan: 6,
              align: 'center',
              textColor: '#56667A',
              ...BORDER_LIGHT,
            },
            null,
            null,
            null,
            null,
            null,
          ],
        ];

  const hdTotalsRow: Row = [
    { value: 'TOTAL', type: String, ...TOTAL_STYLE, columnSpan: 2, height: 22 },
    null,
    { value: approvedCount, type: Number, format: '#,##0', align: 'right', ...TOTAL_STYLE },
    { value: pendingCount, type: Number, format: '#,##0', align: 'right', ...TOTAL_STYLE },
    { value: rejectedCount, type: Number, format: '#,##0', align: 'right', ...TOTAL_STYLE },
    { value: verifiedRevenue, type: Number, format: '₹#,##0', align: 'right', ...TOTAL_STYLE },
  ];

  // =========================================================================
  // SHEET 4: APPLICATIONS LEDGER
  // =========================================================================
  const appHeaders = [
    '#',
    'Application ID',
    'Member ID',
    'Applicant Name',
    'Gender',
    'Age',
    'Relation',
    'Mobile Number',
    'Email',
    'Hospital Name',
    'Doctor Name',
    'Plan',
    'Fee (₹)',
    'Payment Status',
    'Membership Status',
    'Verified By',
    'Rejection Reason',
    'Address',
    'Query / Support Needed',
    'Submitted On (IST)',
    'Reviewed On (IST)',
  ];

  const headerRow: Row = appHeaders.map((h, i) => ({
    value: h,
    type: String,
    ...HEADER_STYLE,
    align: i === 0 ? 'center' : i === 12 ? 'right' : 'left',
    height: 26,
  }));

  const bodyRows: Row[] =
    members.length > 0
      ? members.map((m, idx) => {
          const amount = Number(m.payment_amount) === 1000 ? 1000 : 250;
          const years = Number(m.membership_duration_years) === 10 ? 10 : 1;
          const planLabel = `${years} ${years === 1 ? 'Year' : 'Years'}`;
          const rowBg = idx % 2 === 1 ? { backgroundColor: '#F8FAFC' } : {};
          const reviewedIso = m.approved_at || m.rejected_at || m.verified_at;

          return [
            { value: idx + 1, type: Number, format: '0', align: 'center', ...rowBg, ...BORDER_LIGHT },
            { value: m.application_id || '—', type: String, fontWeight: 'bold', textColor: '#0B4F5C', ...rowBg, ...BORDER_LIGHT },
            { value: m.member_id || '—', type: String, ...rowBg, ...BORDER_LIGHT },
            { value: sanitizeExcelText(m.full_name) || '—', type: String, fontWeight: 'bold', ...rowBg, ...BORDER_LIGHT },
            { value: m.gender || '—', type: String, ...rowBg, ...BORDER_LIGHT },
            typeof m.age === 'number' && Number.isFinite(m.age)
              ? { value: m.age, type: Number, format: '0', align: 'center', ...rowBg, ...BORDER_LIGHT }
              : { value: '—', type: String, align: 'center', ...rowBg, ...BORDER_LIGHT },
            { value: m.relation || '—', type: String, ...rowBg, ...BORDER_LIGHT },
            { value: m.mobile_number || '—', type: String, ...rowBg, ...BORDER_LIGHT },
            { value: m.email || '—', type: String, ...rowBg, ...BORDER_LIGHT },
            { value: sanitizeExcelText(m.hospital_name) || '—', type: String, ...rowBg, ...BORDER_LIGHT },
            { value: sanitizeExcelText(m.doctor_name) || '—', type: String, ...rowBg, ...BORDER_LIGHT },
            { value: planLabel, type: String, ...rowBg, ...BORDER_LIGHT },
            { value: amount, type: Number, format: '₹#,##0', align: 'right', ...rowBg, ...BORDER_LIGHT },
            {
              value: formatShortTitle(m.payment_status, 'under_review'),
              type: String,
              fontWeight: 'bold',
              textColor: statusTextColor(m.payment_status),
              ...rowBg,
              ...BORDER_LIGHT,
            },
            {
              value: formatShortTitle(m.membership_status, 'pending_approval'),
              type: String,
              fontWeight: 'bold',
              textColor: statusTextColor(m.membership_status),
              ...rowBg,
              ...BORDER_LIGHT,
            },
            { value: sanitizeExcelText(m.verified_by) || '—', type: String, ...rowBg, ...BORDER_LIGHT },
            { value: sanitizeExcelText(m.rejection_reason) || '—', type: String, wrap: true, ...rowBg, ...BORDER_LIGHT },
            { value: sanitizeExcelText(m.address) || '—', type: String, wrap: true, ...rowBg, ...BORDER_LIGHT },
            { value: sanitizeExcelText(m.any_query) || '—', type: String, wrap: true, ...rowBg, ...BORDER_LIGHT },
            { value: formatReportTimestamp(m.created_at), type: String, ...rowBg, ...BORDER_LIGHT },
            { value: formatReportTimestamp(reviewedIso), type: String, ...rowBg, ...BORDER_LIGHT },
          ];
        })
      : [
          [
            {
              value: 'No applications found for the selected report period.',
              type: String,
              columnSpan: appHeaders.length,
              align: 'center',
              textColor: '#56667A',
              ...BORDER_LIGHT,
            },
            ...Array.from({ length: appHeaders.length - 1 }, () => null),
          ],
        ];

  const sheets: Sheet<FileContent>[] = [
    {
      sheet: 'Executive Summary',
      data: summaryData,
      orientation: 'landscape',
      columns: [{ width: 38 }, { width: 22 }, { width: 36 }],
    },
    {
      sheet: 'Daily Breakdown',
      data: [dailyHeader, ...dailyRows, dailyTotalsRow],
      stickyRowsCount: 1,
      orientation: 'landscape',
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
      data: [hdHeader, ...hdRows, hdTotalsRow],
      stickyRowsCount: 1,
      orientation: 'landscape',
      columns: [
        { width: 28 },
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
      orientation: 'landscape',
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
        { width: 24 },
        { width: 22 },
        { width: 12 },
        { width: 12 },
        { width: 16 },
        { width: 18 },
        { width: 24 },
        { width: 26 },
        { width: 34 },
        { width: 28 },
        { width: 22 },
        { width: 22 },
      ],
    },
  ];

  const result = writeXlsxFile(sheets);
  const arrayBuf = await result.toArrayBuffer();
  return Buffer.from(arrayBuf);
}
