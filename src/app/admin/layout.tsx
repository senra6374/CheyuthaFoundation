import type { Metadata } from 'next';
import styles from '@/components/admin/AdminDashboard.module.css';

export const metadata: Metadata = {
  title: 'Admin Dashboard — Cheyutha Foundation',
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.adminTheme}>{children}</div>;
}
