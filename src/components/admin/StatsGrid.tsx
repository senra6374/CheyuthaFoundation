import { Users, Clock, CheckCircle, XCircle } from 'lucide-react';
import type { Member } from '@/types/member';
import styles from './AdminDashboard.module.css';

interface StatsGridProps {
  members: Member[];
}

export function StatsGrid({ members }: StatsGridProps) {
  const total = members.length;
  const underReview = members.filter(
    (m) => (m.payment_status || 'under_review') === 'under_review'
  ).length;
  const approved = members.filter(
    (m) => m.membership_status === 'approved' || m.status === 'active'
  ).length;
  const rejected = members.filter((m) => m.payment_status === 'rejected').length;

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
}
