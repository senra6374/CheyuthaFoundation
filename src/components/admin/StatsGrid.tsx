import { memo } from 'react';
import { Users, Clock, CheckCircle, XCircle } from 'lucide-react';
import type { Member } from '@/types/member';
import styles from './AdminDashboard.module.css';

interface StatsGridProps {
  members: Member[];
}

export const StatsGrid = memo(function StatsGrid({ members }: StatsGridProps) {
  const total = members.length;
  let underReview = 0;
  let approved = 0;
  let rejected = 0;

  for (const m of members) {
    const payStatus = m.payment_status || 'under_review';
    if (payStatus === 'under_review') underReview++;
    else if (payStatus === 'rejected') rejected++;
    if (m.membership_status === 'approved' || m.status === 'active') approved++;
  }

  return (
    <div className={styles.statsGrid}>
      <div className={styles.statCard}>
        <div className={styles.statIcon}>
          <Users size={22} />
        </div>
        <div>
          <div className={styles.statNum}>{total}</div>
          <div className={styles.statLabel}>Total Applications</div>
        </div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statIcon}>
          <CheckCircle size={22} />
        </div>
        <div>
          <div className={styles.statNum}>{approved}</div>
          <div className={styles.statLabel}>Approved Members</div>
        </div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statIcon}>
          <Clock size={22} />
        </div>
        <div>
          <div className={styles.statNum}>{underReview}</div>
          <div className={styles.statLabel}>Payments Under Review</div>
        </div>
      </div>

      <div className={styles.statCard}>
        <div className={styles.statIcon}>
          <XCircle size={22} />
        </div>
        <div>
          <div className={styles.statNum}>{rejected}</div>
          <div className={styles.statLabel}>Payments Rejected</div>
        </div>
      </div>
    </div>
  );
});
