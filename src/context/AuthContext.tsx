/**
 * A1 · Trạng thái đăng nhập của Hub (docs/modules/A1_Phan_quyen.md).
 *
 * Khách (chưa đăng nhập) không thấy số nào — khung Hub + nút đăng nhập (App.tsx · HubGate · GuestShell).
 * Từ 12/2026 quyền theo CỔNG: `user.modules` = mã các cổng Owner đã tích ở A1 (m0…m11, r1);
 * cổng con đi theo cổng mẹ (`viewGate()`). Owner xem mọi cổng. `canMkt` = có ít nhất 1 cổng Khối II / III.
 * Dữ liệu chỉ được tải sau khi server xác nhận quyền (src/data/private.ts).
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { HUB_GATES, MKT_GATES, isPrivateLoaded, loadPrivatePart, viewGate, type PrivatePart } from '../data/private';

export interface HubUser {
  email: string;
  role: 'owner' | 'viewer';
  modules: string[];
}

interface AuthContextValue {
  /** false cho tới khi hỏi xong server lần đầu — tránh đá người có quyền về M0 khi tải lại trang. */
  ready: boolean;
  user: HubUser | null;
  canMkt: boolean;
  isOwner: boolean;
  /** Người đang đăng nhập có được mở màn `view` (vd. 'm5', 'm71', 'r1') không. */
  canView: (view: string) => boolean;
  /** Màn đầu tiên người này được xem (theo thứ tự menu) — null nếu chưa được tích cổng nào. */
  homeView: string | null;
  /** Tăng mỗi khi một phần dữ liệu riêng tải xong — để các khung đọc MKT_DATA vẽ lại. */
  dataVersion: number;
  login: (email: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  ensureData: (parts: PrivatePart[]) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const hubFetch = (url: string, init: RequestInit = {}) =>
  fetch(url, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.method && init.method !== 'GET' ? { 'x-hub-action': '1' } : {}),
      ...(init.headers ?? {}),
    },
  });

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<HubUser | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    hubFetch('/api/hub/auth')
      .then(r => r.json())
      .then(body => { if (alive && body?.authenticated) setUser({ email: body.email, role: body.role, modules: body.modules ?? [] }); })
      .catch(() => undefined)
      .finally(() => alive && setReady(true));
    return () => { alive = false; };
  }, []);

  const isOwner = user?.role === 'owner';
  const canMkt = Boolean(user && (isOwner || user.modules.includes('mkt') || MKT_GATES.some(g => user.modules.includes(g))));

  const canView = useCallback((view: string): boolean => {
    if (!user) return false;
    const gate = viewGate(view);
    if (gate === null) return true;
    if (isOwner) return true;
    if (gate === 'owner') return false;
    if (gate === 'mkt') return canMkt;
    return user.modules.includes(gate);
  }, [user, isOwner, canMkt]);

  const homeView = useMemo(
    () => (user ? HUB_GATES.find(g => isOwner || user.modules.includes(g)) ?? null : null),
    [user, isOwner],
  );

  const ensureData = useCallback(async (parts: PrivatePart[]) => {
    const missing = parts.filter(p => !isPrivateLoaded(p));
    if (!missing.length) return;
    await Promise.all(missing.map(loadPrivatePart));
    setDataVersion(v => v + 1);
  }, []);

  // Có quyền là tải sẵn phần `core` (nhẹ) — Sidebar cần nó cho nhãn trạng thái + bộ đếm QA.
  useEffect(() => {
    if (canMkt) ensureData(['core']).catch(() => undefined);
  }, [canMkt, ensureData]);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const res = await hubFetch('/api/hub/auth', { method: 'POST', body: JSON.stringify({ email, password }) });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.authenticated) return String(body?.error ?? 'Đăng nhập không thành công');
      setUser({ email: body.email, role: body.role, modules: body.modules ?? [] });
      return null;
    } catch {
      return 'Không kết nối được máy chủ';
    }
  }, []);

  const logout = useCallback(async () => {
    await hubFetch('/api/hub/auth', { method: 'DELETE' }).catch(() => undefined);
    // Tải lại trang để xoá sạch số Marketing đang nằm trong bộ nhớ trình duyệt.
    window.location.replace(`${window.location.pathname}#m0`);
    window.location.reload();
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    ready, user, canMkt, isOwner, canView, homeView, dataVersion, login, logout, ensureData,
  }), [ready, user, canMkt, isOwner, canView, homeView, dataVersion, login, logout, ensureData]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải nằm trong <AuthProvider>');
  return ctx;
}
