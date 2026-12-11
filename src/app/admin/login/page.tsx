'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import {
  getValidAdminToken,
  hasAdminSessionHint,
  loadStoredAdminSession,
  loginAdmin,
} from '@/lib/admin-auth';
import styles from '@/components/admin/AdminDashboard.module.css';

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!loadStoredAdminSession() && !hasAdminSessionHint()) return;
    let active = true;
    getValidAdminToken()
      .then(() => {
        if (active) router.replace('/admin');
      })
      .catch(() => {
        // Not signed in yet
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await loginAdmin(email, password);
      router.replace('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.loginScreen}>
      <form className={styles.loginBox} onSubmit={handleLogin}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/img/cheyutha_logo_sm.webp"
          alt="Cheyutha Foundation Logo"
          width={60}
          height={64}
          decoding="async"
        />
        <h2>Cheyutha Foundation</h2>
        <p>Admin Portal — Sign in to review applications and payments</p>

        <div className={styles.loginField}>
          <label htmlFor="adminEmail">Email Address</label>
          <input
            id="adminEmail"
            type="email"
            autoComplete="email"
            placeholder="admin@cheyuthafoundation.org"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div className={styles.loginField}>
          <label htmlFor="adminPassword">Password</label>
          <div className={styles.passwordWrap}>
            <input
              id="adminPassword"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className={styles.eyeBtn}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>

        <button type="submit" disabled={loading}>
          {loading ? 'Signing In…' : 'Sign In'}
        </button>

        {error && (
          <div className={styles.loginError} role="alert">
            {error}
          </div>
        )}
      </form>
    </div>
  );
}
