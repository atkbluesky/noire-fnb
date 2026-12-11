/**
 * A1 · Quản lý quyền xem (#a1) — chỉ Owner (HUB_OWNER_EMAILS).
 *
 * Thêm email → hệ thống sinh mật khẩu ngẫu nhiên, hiện ĐÚNG 1 LẦN để Owner gửi riêng cho người đó.
 * Cấp lại mật khẩu / Khoá / Xoá → mọi phiên đang mở của email đó bị đăng xuất ngay.
 * Quyền theo CỔNG (từ 12/2026): tích từng cổng M0…M11, R1 — nhóm theo 3 khối, tích tiêu đề khối là
 * tích / bỏ cả khối. Cổng con đi theo cổng mẹ (M7 gồm M7.1, M7.2…). Danh sách cổng: HUB_GATE_GROUPS.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, KeyRound, Lock, Save, Trash2, Unlock, UserPlus } from 'lucide-react';
import { hubFetch } from '../context/AuthContext';
import { HUB_GATE_GROUPS } from '../data/private';
import { NAVIGATION_GROUPS } from '../components/layout/Sidebar';

interface HubUserRow {
  email: string;
  modules: string[];
  active: boolean;
  created_at: string;
  last_login_at: string | null;
  sessions: number;
}

const fmt = (v: string | null) =>
  v ? new Date(v).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—';

/** Nhãn cổng lấy từ menu (một nguồn duy nhất): m5 → "M5 · Digital Ads…". */
const GATE_LABEL: Record<string, { code: string; title: string }> = Object.fromEntries(
  NAVIGATION_GROUPS.flatMap(g => g.items).map(it => [it.id, { code: it.code, title: it.title }]),
);

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x));

/** Ô tích có trạng thái "một phần" cho tiêu đề khối. */
const TriCheck: React.FC<{ checked: boolean; partial: boolean; disabled?: boolean; onChange: () => void }> = ({
  checked, partial, disabled, onChange,
}) => {
  const ref = React.useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = partial && !checked; }, [partial, checked]);
  return (
    <input ref={ref} type="checkbox" checked={checked} disabled={disabled} onChange={onChange}
      className="h-3.5 w-3.5 accent-brand-gold" />
  );
};

/** Bảng ô tích: 3 khối × các cổng. */
const GatePicker: React.FC<{ value: string[]; onChange: (next: string[]) => void; disabled?: boolean }> = ({
  value, onChange, disabled,
}) => (
  <div className="grid gap-3 sm:grid-cols-3">
    {HUB_GATE_GROUPS.map(group => {
      const on = group.gates.filter(g => value.includes(g));
      const all = on.length === group.gates.length;
      const toggleGroup = () => onChange(all
        ? value.filter(g => !group.gates.includes(g))
        : [...new Set([...value, ...group.gates])]);
      return (
        <div key={group.id} className="rounded-lg border border-brand-border/70 bg-brand-dark/30 p-2.5">
          <label className="flex cursor-pointer items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-brand-text">
            <TriCheck checked={all} partial={on.length > 0} disabled={disabled} onChange={toggleGroup} />
            {group.title}
          </label>
          <div className="mt-1.5 space-y-1 pl-5">
            {group.gates.map(g => (
              <label key={g} className="flex cursor-pointer items-center gap-2 text-[11px] text-brand-muted hover:text-brand-text">
                <input
                  type="checkbox"
                  checked={value.includes(g)}
                  disabled={disabled}
                  onChange={() => onChange(value.includes(g) ? value.filter(x => x !== g) : [...value, g])}
                  className="h-3.5 w-3.5 accent-brand-gold"
                />
                <span className="w-9 flex-shrink-0 font-mono text-[10.5px] font-bold">{GATE_LABEL[g]?.code ?? g.toUpperCase()}</span>
                <span className="truncate">{GATE_LABEL[g]?.title ?? ''}</span>
              </label>
            ))}
          </div>
        </div>
      );
    })}
  </div>
);

export const AdminUsersView: React.FC = () => {
  const [users, setUsers] = useState<HubUserRow[]>([]);
  const [owners, setOwners] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [newGates, setNewGates] = useState<string[]>([]);
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<{ email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await hubFetch('/api/hub/users');
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error(body.error ?? 'Không tải được danh sách');
      setUsers(body.users ?? []);
      setOwners(body.owners ?? []);
      setDraft({});
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không tải được danh sách');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const act = async (op: string, target: string, opts: { confirm?: string; modules?: string[]; done?: string } = {}) => {
    if (opts.confirm && !window.confirm(opts.confirm)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await hubFetch('/api/hub/users', {
        method: 'POST',
        body: JSON.stringify({ op, email: target, ...(opts.modules ? { modules: opts.modules } : {}) }),
      });
      const body = await res.json();
      if (!res.ok || !body.ok) throw new Error(body.error ?? 'Không thực hiện được');
      if (body.password) { setIssued({ email: body.email, password: body.password }); setCopied(false); }
      if (op === 'create') { setEmail(''); setNewGates([]); }
      if (opts.done) setNotice(opts.done);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thực hiện được');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!issued) return;
    await navigator.clipboard.writeText(`Hub NOIRE\nEmail: ${issued.email}\nMật khẩu: ${issued.password}`).catch(() => undefined);
    setCopied(true);
  };

  const gatesOf = useMemo(() => (u: HubUserRow) => draft[u.email] ?? u.modules ?? [], [draft]);

  const btn = 'inline-flex items-center gap-1 rounded-md border border-brand-border px-2 py-1 text-[11px] text-brand-muted hover:border-brand-gold hover:text-brand-text disabled:opacity-50';

  return (
    <div className="mx-auto max-w-[1100px] space-y-4 p-3 sm:space-y-5 sm:p-6">
      <div className="glass-panel rounded-xl p-4">
        <h2 className="font-display text-sm font-bold text-brand-text">Cấp quyền xem theo cổng</h2>
        <p className="mt-1 text-xs text-brand-muted">
          Tích cổng nào thì email đó chỉ thấy cổng đó (menu, tìm kiếm ⌘K, link trực tiếp). Tích tiêu đề khối để chọn cả khối.
          Cổng con đi theo cổng mẹ (M7 gồm M7.1, M7.2; M6 gồm M6.2; M8 gồm M8.1). Mật khẩu do hệ thống sinh, chỉ hiện 1 lần — gửi riêng từng người.
        </p>
        <form
          className="mt-3 space-y-3"
          onSubmit={e => {
            e.preventDefault();
            if (!newGates.length && !window.confirm('Chưa tích cổng nào — người này đăng nhập sẽ không xem được gì. Vẫn tạo?')) return;
            void act('create', email.trim(), { modules: newGates });
          }}
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="email"
              required
              placeholder="vd. mkt@highgate.vn"
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="flex-1 rounded-lg border border-brand-border bg-brand-dark/60 px-3 py-2 text-sm text-brand-text outline-none focus:border-brand-gold"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-gold px-4 py-2 text-sm font-semibold text-brand-dark hover:bg-brand-goldLight disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" /> Thêm &amp; tạo mật khẩu
            </button>
          </div>
          <GatePicker value={newGates} onChange={setNewGates} disabled={busy} />
        </form>
        {error && <p className="mt-2 text-xs text-status-bad">{error}</p>}
        {notice && <p className="mt-2 text-xs text-status-ok">{notice}</p>}
      </div>

      {issued && (
        <div className="rounded-xl border border-brand-gold/40 bg-brand-gold/10 p-4">
          <p className="text-xs font-semibold text-brand-goldLight">Mật khẩu mới — chỉ hiện lần này, hãy copy và gửi riêng cho người dùng</p>
          <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-sm text-brand-text">
            <span>{issued.email}</span>
            <span className="rounded bg-brand-dark/60 px-2 py-1 tracking-wider">{issued.password}</span>
            <button onClick={copy} className={btn}><Copy className="h-3.5 w-3.5" />{copied ? 'Đã copy' : 'Copy'}</button>
            <button onClick={() => setIssued(null)} className={btn}>Đã gửi xong, ẩn đi</button>
          </div>
        </div>
      )}

      <div className="glass-panel rounded-xl p-4">
        <h3 className="mb-2 text-xs font-bold text-brand-text">Người được cấp quyền ({users.length})</h3>
        {owners.map(o => (
          <div key={`owner-${o}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-border/50 py-2 text-xs">
            <span className="font-medium text-brand-text">{o}</span>
            <span className="text-brand-goldLight">Owner (khai trong env) · xem mọi cổng · không sửa ở đây</span>
          </div>
        ))}
        {loading ? (
          <p className="py-4 text-xs text-brand-muted">Đang tải…</p>
        ) : (
          <div className="divide-y divide-brand-border/50">
            {users.map(u => {
              const gates = gatesOf(u);
              const dirty = !sameSet(gates, u.modules ?? []);
              return (
                <div key={u.email} className="space-y-2.5 py-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-medium text-brand-text">{u.email}</span>
                      <span className={u.active ? 'text-status-ok' : 'text-status-bad'}>{u.active ? 'Đang dùng' : 'Đã khoá'}</span>
                      <span className="text-brand-faint">Tạo {fmt(u.created_at)} · Đăng nhập gần nhất {fmt(u.last_login_at)} · {u.sessions} phiên mở</span>
                    </div>
                    <span className="inline-flex flex-wrap justify-end gap-1.5">
                      <button disabled={busy} className={btn}
                        onClick={() => act('reset', u.email, { confirm: `Cấp lại mật khẩu cho ${u.email}? Mật khẩu cũ mất hiệu lực và người này bị đăng xuất.` })}>
                        <KeyRound className="h-3.5 w-3.5" /> Cấp lại MK
                      </button>
                      {u.active ? (
                        <button disabled={busy} className={btn}
                          onClick={() => act('disable', u.email, { confirm: `Khoá ${u.email}? Người này bị đăng xuất ngay.` })}>
                          <Lock className="h-3.5 w-3.5" /> Khoá
                        </button>
                      ) : (
                        <button disabled={busy} className={btn} onClick={() => act('enable', u.email)}>
                          <Unlock className="h-3.5 w-3.5" /> Mở khoá
                        </button>
                      )}
                      <button disabled={busy} className={`${btn} hover:!border-status-bad hover:!text-status-bad`}
                        onClick={() => act('delete', u.email, { confirm: `Xoá hẳn ${u.email}? Không hoàn tác được.` })}>
                        <Trash2 className="h-3.5 w-3.5" /> Xoá
                      </button>
                    </span>
                  </div>
                  <GatePicker
                    value={gates}
                    disabled={busy}
                    onChange={next => setDraft(d => ({ ...d, [u.email]: next }))}
                  />
                  {dirty && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        disabled={busy}
                        className="inline-flex items-center gap-1.5 rounded-md bg-brand-gold px-3 py-1.5 text-[11px] font-semibold text-brand-dark hover:bg-brand-goldLight disabled:opacity-60"
                        onClick={() => act('modules', u.email, {
                          modules: gates,
                          confirm: gates.length ? undefined : `Bỏ hết cổng của ${u.email}? Người này sẽ không xem được gì.`,
                          done: `Đã lưu quyền cho ${u.email} — người đó tải lại trang là thấy quyền mới.`,
                        })}
                      >
                        <Save className="h-3.5 w-3.5" /> Lưu quyền
                      </button>
                      <button disabled={busy} className={btn}
                        onClick={() => setDraft(d => { const { [u.email]: _drop, ...rest } = d; void _drop; return rest; })}>
                        Huỷ thay đổi
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {!users.length && <p className="py-4 text-center text-xs text-brand-muted">Chưa cấp quyền cho email nào.</p>}
          </div>
        )}
      </div>
    </div>
  );
};
