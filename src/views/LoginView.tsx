/**
 * A1 · Đăng nhập (#login). Email + mật khẩu do Owner cấp ở trang A1.
 * Không có nút "quên mật khẩu" — quên thì nhờ Owner cấp lại (docs/modules/A1_Phan_quyen.md).
 */
import React, { useState } from 'react';
import { LogIn } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const LoginView: React.FC = () => {
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await login(email.trim(), password);
    setBusy(false);
    if (err) setError(err);
    // Không dùng useFilters: khi khách đăng nhập, FilterProvider chưa tồn tại (App.tsx · HubGate chỉ
    // dựng nó sau khi tải xong Khối I). Đổi hash là đủ — FilterContext đọc hash lúc khởi tạo / hashchange.
    else window.location.hash = 'm0';
  };

  return (
    <div className="flex justify-center p-4 sm:p-10">
      <form onSubmit={submit} className="glass-card w-full max-w-sm space-y-4 rounded-xl border border-brand-border p-5 sm:p-6">
        <div>
          <h2 className="font-display text-base font-bold text-brand-text">Đăng nhập</h2>
          <p className="mt-1 text-xs text-brand-muted">
            {user ? `Đang đăng nhập: ${user.email}` : 'Dùng email và mật khẩu đã được cấp.'}
          </p>
        </div>
        <label className="block space-y-1.5">
          <span className="text-[11px] font-semibold text-brand-muted">Email</span>
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            className="w-full rounded-lg border border-brand-border bg-brand-dark/60 px-3 py-2 text-sm text-brand-text outline-none focus:border-brand-gold"
          />
        </label>
        <label className="block space-y-1.5">
          <span className="text-[11px] font-semibold text-brand-muted">Mật khẩu</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
            className="w-full rounded-lg border border-brand-border bg-brand-dark/60 px-3 py-2 text-sm text-brand-text outline-none focus:border-brand-gold"
          />
        </label>
        {error && <p className="text-xs text-status-bad">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-gold px-3 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-goldLight disabled:opacity-60"
        >
          <LogIn className="h-4 w-4" />
          {busy ? 'Đang kiểm tra…' : 'Đăng nhập'}
        </button>
        <p className="text-[10.5px] text-brand-faint">Quên mật khẩu: liên hệ người quản trị Hub để được cấp lại.</p>
      </form>
    </div>
  );
};
