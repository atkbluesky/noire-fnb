/**
 * A1 · Khung Hub cho khách CHƯA đăng nhập (App.tsx · HubGate).
 *
 * Khách thấy đúng dáng Hub — logo, menu Khối I (M0–M3), góc dưới sidebar có nút đăng nhập
 * (cùng chỗ hiện email + đăng xuất khi đã đăng nhập) — nhưng KHÔNG có số nào: dữ liệu Khối I
 * chỉ tải sau khi đăng nhập (phần `biz`, src/data/private.ts). Vì vậy file này không đọc
 * HUB_DATA / MKT_DATA và không cần FilterProvider (cả hai rỗng / chưa dựng khi chưa đăng nhập).
 *
 * Bấm nút đăng nhập (hoặc bất kỳ mục menu nào) → `#login` → form đăng nhập hiện ở vùng nội dung.
 * Đăng nhập xong LoginView đổi hash về `#m0`, HubGate tải Khối I rồi dựng Hub thật.
 */
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Lock, LogIn, Menu, X } from 'lucide-react';
import { visibleNavGroups } from './Sidebar';

const LoginView = lazy(() => import('../../views/LoginView').then(m => ({ default: m.LoginView })));

const hashView = () => window.location.hash.replace('#', '').split('?')[0].trim();

export const GuestShell: React.FC = () => {
  const [view, setView] = useState(hashView);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onHash = () => setView(hashView());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const goLogin = () => {
    setOpen(false);
    window.location.hash = 'login';
  };

  const showLogin = view === 'login';
  const groups = visibleNavGroups(false);

  return (
    <div className="min-h-screen bg-brand-dark text-brand-text flex">
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col border-r border-brand-border bg-brand-surface text-brand-text select-none transition-transform duration-200 ease-in-out lg:z-30 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="border-b border-brand-border px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-goldLight to-brand-gold text-brand-dark font-bold text-xs shadow-glow-sm">
                N
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-sm font-extrabold tracking-wider text-brand-text">NOIRE HUB</h1>
                <p className="text-[10px] text-brand-muted tracking-wide truncate">NCB · NDC · NJFB — Highgate</p>
              </div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="flex-shrink-0 rounded-lg p-1.5 text-brand-muted hover:bg-brand-cardHover hover:text-brand-text lg:hidden"
              aria-label="Đóng menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {groups.map(group => (
            <div key={group.groupTitle} className="space-y-1">
              <h2 className="px-2 pt-2.5 pb-1 text-[10.5px] font-black uppercase tracking-wider text-brand-text">
                {group.groupTitle}
              </h2>
              <div className="space-y-0.5">
                {group.items.map(item => (
                  <button
                    key={item.id}
                    onClick={goLogin}
                    title="Đăng nhập để xem"
                    className="group flex w-full items-center rounded-lg py-2 sm:py-2.5 px-2.5 text-left text-xs text-brand-muted transition-all duration-150 hover:bg-brand-card/60 hover:text-brand-text"
                  >
                    <span className="flex-shrink-0 mr-2.5 text-brand-muted group-hover:text-brand-text">{item.icon}</span>
                    <span className="font-mono text-[10.5px] font-bold opacity-85 flex-shrink-0 mr-1.5">{item.code}</span>
                    <span className="truncate text-xs flex-1 min-w-0 font-medium">{item.title}</span>
                    <Lock className="h-3 w-3 flex-shrink-0 text-brand-faint" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Cùng chỗ với email + đăng xuất của Sidebar khi đã đăng nhập. */}
        <div className="border-t border-brand-border p-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] text-[10px] text-brand-muted bg-brand-dark/40">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-brand-faint">Chưa đăng nhập</span>
            <button
              onClick={goLogin}
              className="flex flex-shrink-0 items-center gap-1 rounded p-1 text-brand-muted hover:bg-brand-card hover:text-brand-text"
              title="Đăng nhập"
              aria-label="Đăng nhập"
            >
              <LogIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 flex flex-col lg:pl-72">
        {/* Thanh trên chỉ để mở menu trên di động. */}
        <div className="flex items-center gap-2 border-b border-brand-border px-4 py-3 lg:hidden">
          <button
            onClick={() => setOpen(true)}
            className="rounded-lg p-1.5 text-brand-muted hover:bg-brand-cardHover hover:text-brand-text"
            aria-label="Mở menu"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="font-display text-sm font-extrabold tracking-wider">NOIRE HUB</span>
        </div>

        <div className="flex-1 pb-16">
          {showLogin ? (
            <Suspense fallback={null}><LoginView /></Suspense>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 p-16 text-center">
              <Lock className="h-6 w-6 text-brand-faint" />
              <p className="text-xs text-brand-muted">Đăng nhập để xem số liệu.</p>
              <button
                onClick={goLogin}
                className="flex items-center gap-1.5 rounded-lg border border-brand-border px-3 py-1.5 text-xs text-brand-text hover:border-brand-gold hover:text-brand-goldLight"
              >
                <LogIn className="h-3.5 w-3.5" />
                Đăng nhập
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
