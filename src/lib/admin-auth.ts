'use client';

export interface AdminSession {
  access_token: string;
  refresh_token?: string;
  expires_at?: number;
  user?: {
    id: string;
    email: string;
  };
}

const STORAGE_KEY = 'cf_admin_session_v1';

export function hasAdminSessionHint(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split('; ').some((c) => c === 'cf_admin_hint=1');
}

export function loadStoredAdminSession(): AdminSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminSession;
    if (!parsed || typeof parsed.access_token !== 'string' || !parsed.access_token) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredAdminSession(session: AdminSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredAdminSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  if (typeof document !== 'undefined') {
    document.cookie = 'cf_admin_hint=; Path=/; Max-Age=0; SameSite=Lax';
  }
}

export async function loginAdmin(email: string, password: string): Promise<AdminSession> {
  const res = await fetch('/api/v1/admin/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    session?: AdminSession;
    error?: string;
  };

  if (!res.ok || !payload.ok || !payload.session?.access_token) {
    throw new Error(payload.error || 'Sign-in failed. Please try again.');
  }

  saveStoredAdminSession(payload.session);
  return payload.session;
}

export async function logoutAdmin(): Promise<void> {
  clearStoredAdminSession();
  await fetch('/api/v1/admin/auth/logout', { method: 'POST' }).catch(() => {});
}

export async function getValidAdminToken(): Promise<string> {
  const stored = loadStoredAdminSession();
  const nowSec = Math.floor(Date.now() / 1000);

  if (stored?.access_token && (!stored.expires_at || stored.expires_at - 60 > nowSec)) {
    return stored.access_token;
  }

  // Only attempt token refresh if we have a stored refresh_token or a session hint cookie
  if (stored?.refresh_token || hasAdminSessionHint()) {
    const refreshRes = await fetch('/api/v1/admin/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: stored?.refresh_token || '' }),
    });

    if (refreshRes.ok) {
      const refreshPayload = (await refreshRes.json().catch(() => ({}))) as {
        ok?: boolean;
        session?: AdminSession;
      };
      if (refreshPayload.ok && refreshPayload.session?.access_token) {
        saveStoredAdminSession(refreshPayload.session);
        return refreshPayload.session.access_token;
      }
    }
  }

  // Fallback: verify existing HttpOnly session cookie if localStorage was empty
  const sessionRes = await fetch('/api/v1/admin/auth/session');
  if (sessionRes.ok) {
    const sessionPayload = (await sessionRes.json().catch(() => ({}))) as {
      ok?: boolean;
      access_token?: string;
      user?: { id: string; email: string };
    };
    if (sessionPayload.ok && sessionPayload.access_token) {
      saveStoredAdminSession({
        access_token: sessionPayload.access_token,
        user: sessionPayload.user,
      });
      return sessionPayload.access_token;
    }
  } else if (sessionRes.status >= 500) {
    const errPayload = (await sessionRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errPayload.error || 'Unable to verify admin session.');
  }

  clearStoredAdminSession();
  throw new Error('Session expired. Please sign in again.');
}
