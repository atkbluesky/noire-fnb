import React from 'react';
import {
  LayoutDashboard,
  TrendingUp,
  UtensilsCrossed,
  Clock,
  PiggyBank,
  Megaphone,
  Share2,
  LineChart,
  Tag,
  Target,
  Users,
  MessageCircle,
  Handshake,
  CalendarCheck,
  Armchair,
  Lightbulb,
  ShieldCheck,
  Menu,
  X,
  LogIn,
  LogOut,
  KeyRound,
} from 'lucide-react';
import { useFilters } from '../../context/FilterContext';
import { HUB_DATA, MKT_DATA } from '../../data';
import { PUBLIC_VIEWS } from '../../data/private';
import { useAuth } from '../../context/AuthContext';

export interface NavItem {
  id: string;
  code: string;
  title: string;
  icon: React.ReactNode;
  status: 'ok' | 'warning' | 'bad';
  statusText: string;
  /** Mục con: id của mục mẹ — hiển thị thụt vào dưới mục mẹ (vd M7.1 · M7.2 dưới M7). */
  parent?: string;
}

export interface NavGroup {
  groupTitle: string;
  items: NavItem[];
}

/** M6 tự đổi nhãn trạng thái theo việc đã nộp `social_month` hay chưa —
 *  không phải sửa tay ở đây mỗi lần khối social có/chưa có số. */
const socialReady = () => !(MKT_DATA.social?.empty ?? true);

/** KHỐI 0 · QUẢN TRỊ DỮ LIỆU (D1 Kho dữ liệu & QA · D2 Bản đồ hệ thống) — ẩn khỏi
 *  menu vì hệ thống có nhiều người xem, không cần lộ ra khối vận hành/kỹ thuật nội bộ.
 *  Route 'd1'/'d2' trong App.tsx vẫn giữ nguyên (không xoá màn hình) — chỉ gỡ lối vào
 *  từ Sidebar và CommandPalette (cả hai đều đọc từ NAVIGATION_GROUPS này). Muốn bật lại
 *  thì đưa khối này về trước 'I · KẾT QUẢ KINH DOANH'. */
export const NAVIGATION_GROUPS: NavGroup[] = [
  {
    groupTitle: 'I · KẾT QUẢ KINH DOANH',
    items: [
      {
        id: 'm0',
        code: 'M0',
        title: 'Scorecard điều hành',
        icon: <LayoutDashboard className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Đủ số',
      },
      {
        id: 'm1',
        code: 'M1',
        title: 'Doanh thu & Tăng trưởng',
        icon: <TrendingUp className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Đủ số',
      },
      {
        id: 'm2',
        code: 'M2',
        title: 'Menu & Biên lợi nhuận',
        icon: <UtensilsCrossed className="h-4 w-4" />,
        status: 'warning',
        statusText: 'COGS 46%',
      },
      {
        id: 'm3',
        code: 'M3',
        title: 'Công suất & Kênh bán',
        icon: <Clock className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Đủ số',
      },
    ],
  },
  {
    groupTitle: 'II · MARKETING & TĂNG TRƯỞNG',
    items: [
      {
        id: 'm4',
        code: 'M4',
        title: 'Ngân sách Marketing',
        icon: <PiggyBank className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Plan Q3',
      },
      {
        id: 'm5',
        code: 'M5',
        title: 'Digital Ads',
        icon: <Megaphone className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Thực chi',
      },
      {
        id: 'm6',
        code: 'M6',
        title: 'Social Media',
        icon: <Share2 className="h-4 w-4" />,
        status: 'warning',
        statusText: 'Chờ số', // visibleNavGroups() tính lại sau khi số Marketing đã tải

      },
      /* M6.2 Social Auto — tạm ẩn khỏi menu cho tới khi có đăng nhập người dùng.
         Route 'm62' trong App.tsx và API /api/social vẫn giữ nguyên.
      {
        id: 'm62',
        code: 'M6.2',
        title: 'Social Auto',
        icon: <Share2 className="h-4 w-4" />,
        status: 'warning',
        statusText: 'Cần cấu hình',
        parent: 'm6',
      },
      */
      /* M7 PROMOTION — mục mẹ + 2 mục con, cùng MỘT danh mục chương trình
         (L0_input/03_MARKETING/07_Campaign_Tracking) nối kế hoạch Pre-Analysis ↔ POS. */
      {
        id: 'm7',
        code: 'M7',
        title: 'Promotion',
        icon: <Tag className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Tổng quan',
      },
      {
        id: 'm71',
        code: 'M7.1',
        title: 'Pre-Analytics · Plan',
        icon: <LineChart className="h-4 w-4" />,
        status: 'warning',
        statusText: 'Kế hoạch',
        parent: 'm7',
      },
      {
        id: 'm72',
        code: 'M7.2',
        title: 'Promotion Tracking',
        icon: <Target className="h-4 w-4" />,
        status: 'warning',
        statusText: 'Thực tế',
        parent: 'm7',
      },
      {
        id: 'm8',
        code: 'M8',
        title: 'CRM · Voucher',
        icon: <Users className="h-4 w-4" />,
        status: 'ok',
        statusText: 'iPOS Log',
      },
      {
        id: 'm81',
        code: 'M8.1',
        title: 'Zalo OA Performance',
        icon: <MessageCircle className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Export + API',
        parent: 'm8',
      },
      {
        id: 'm9',
        code: 'M9',
        title: 'Partnership',
        icon: <Handshake className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Aggregator + Partner',
      },
      {
        id: 'm10',
        code: 'M10',
        title: 'Booking & Sự kiện',
        icon: <CalendarCheck className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Lead tiệc',
      },
      /* M11 tách khỏi M10 (trước là M10.1): khác grain, khác vòng đời, khác giá trị —
         chung với M10 duy nhất tầng chi phí Ads. Xem docs/modules/M11_Dat_Ban.md §1b. */
      {
        id: 'm11',
        code: 'M11',
        title: 'Đặt bàn',
        icon: <Armchair className="h-4 w-4" />,
        status: 'warning',
        statusText: 'iPOS Export',
      },
    ],
  },
  {
    groupTitle: 'III · CHIẾN LƯỢC & CẢNH BÁO',
    items: [
      {
        id: 'r1',
        code: 'R1',
        title: 'Insight & Cảnh báo',
        icon: <Lightbulb className="h-4 w-4" />,
        status: 'ok',
        statusText: 'Tự động',
      },
    ],
  },
];

/**
 * A1 · Menu theo quyền: tài khoản không có `mkt` chỉ thấy Khối I (PUBLIC_VIEWS); có `mkt` thấy đủ.
 * Từ 12/2026 truyền thêm `canView` (AuthContext) để lọc theo TỪNG CỔNG Owner đã tích ở A1 —
 * không truyền thì giữ hành vi cũ. Khối không còn cổng nào thì ẩn luôn tiêu đề khối.
 * (Khách chưa đăng nhập không tới được Sidebar — App.tsx · HubGate dựng GuestShell, không có menu.)
 * Sidebar, ⌘K và TopHeader đều đọc qua hàm này — không để lộ tên màn người dùng không được xem.
 */
export function visibleNavGroups(canMkt: boolean, canView?: (view: string) => boolean): NavGroup[] {
  const byGate = (groups: NavGroup[]) => (canView
    ? groups.map(g => ({ ...g, items: g.items.filter(it => canView(it.id)) })).filter(g => g.items.length)
    : groups);
  if (!canMkt) {
    return byGate(NAVIGATION_GROUPS
      .map(g => ({ ...g, items: g.items.filter(it => PUBLIC_VIEWS.includes(it.id)) }))
      .filter(g => g.items.length));
  }
  const ready = socialReady();
  return byGate(NAVIGATION_GROUPS.map(g => ({
    ...g,
    items: g.items.map(it => it.id === 'm6'
      ? { ...it, status: ready ? 'ok' as const : 'warning' as const, statusText: ready ? 'Kênh sở hữu' : 'Chờ số' }
      : it),
  })));
}

export const Sidebar: React.FC = () => {
  const { activeView, setActiveView, isSidebarOpen, setSidebarOpen } = useFilters();
  const { user, canMkt, canView, isOwner, logout } = useAuth();
  const groups = visibleNavGroups(canMkt, canView);

  // Đếm trên CẢ HAI khối — trước đây chỉ đếm khối POS nên số hiển thị thiếu 2 chốt marketing.
  // A1: khách chỉ đếm chốt của khối POS (MKT_DATA rỗng khi chưa đăng nhập).
  const allQA = [...(HUB_DATA.qa || []), ...(canMkt ? MKT_DATA.qa || [] : [])];
  const totalQA = allQA.length;
  const passedQA = allQA.filter(q => q.ok).length;

  // Đóng drawer bằng phím Esc — cùng thói quen với Command Palette.
  React.useEffect(() => {
    if (!isSidebarOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSidebarOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSidebarOpen, setSidebarOpen]);

  return (
    <>
      {/* Lớp phủ — chỉ hiện dưới breakpoint lg khi drawer đang mở. Chạm vào để đóng. */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 max-w-[85vw] flex-col border-r border-brand-border bg-brand-surface text-brand-text select-none transition-transform duration-200 ease-in-out lg:z-30 lg:translate-x-0 ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="border-b border-brand-border px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-goldLight to-brand-gold text-brand-dark font-bold text-xs shadow-glow-sm">
                N
              </div>
              <div className="min-w-0">
                <h1 className="font-display text-sm font-extrabold tracking-wider text-brand-text">
                  NOIRE HUB
                </h1>
                <p className="text-[10px] text-brand-muted tracking-wide truncate">
                  NCB · NDC · NJFB — Highgate
                </p>
              </div>
            </div>
            {/* Nút đóng — chỉ hiện trên di động/tablet, desktop không cần vì sidebar
                luôn cố định và không chiếm chỗ nội dung. */}
            <button
              onClick={() => setSidebarOpen(false)}
              className="flex-shrink-0 rounded-lg p-1.5 text-brand-muted hover:bg-brand-cardHover hover:text-brand-text lg:hidden"
              aria-label="Đóng menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2.5 flex items-center">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-gold/10 px-2.5 py-1 text-[10px] font-semibold text-brand-goldLight border border-brand-gold/25">
              <span className="h-1.5 w-1.5 rounded-full bg-status-ok animate-pulse" />
              DỮ LIỆU THẬT · {HUB_DATA.meta.months.length} THÁNG
            </span>
          </div>
        </div>

      {/* Navigation List */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        {groups.map(group => (
          <div key={group.groupTitle} className="space-y-1">
            <h2 className="px-2 pt-2.5 pb-1 text-[10.5px] font-black uppercase tracking-wider text-brand-text">
              {group.groupTitle}
            </h2>
            <div className="space-y-0.5">
              {group.items.map(item => {
                const isActive = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveView(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`group flex w-full items-center rounded-lg py-2 sm:py-2.5 px-2.5 text-left text-xs transition-all duration-150 ${
                      item.parent
                        ? 'pl-7 pr-2.5 relative before:absolute before:left-4 before:top-0 before:bottom-0 before:w-px before:bg-brand-border'
                        : 'px-2.5'
                    } ${
                      isActive
                        ? 'bg-brand-card text-brand-goldLight font-semibold border-l-2 border-brand-gold shadow-sm'
                        : 'text-brand-muted hover:bg-brand-card/60 hover:text-brand-text'
                    }`}
                  >
                    <span className={`flex-shrink-0 mr-2.5 ${isActive ? 'text-brand-gold' : 'text-brand-muted group-hover:text-brand-text'}`}>
                      {item.icon}
                    </span>
                    <span className="font-mono text-[10.5px] font-bold opacity-85 flex-shrink-0 mr-1.5">
                      {item.code}
                    </span>
                    <span className="truncate text-xs flex-1 min-w-0 font-medium">
                      {item.title}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer metadata */}
      <div className="border-t border-brand-border p-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0px))] text-[10px] text-brand-muted bg-brand-dark/40 space-y-1">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-status-ok" />
            <span>Chất lượng QA:</span>
          </span>
          <span className="font-semibold text-status-ok">
            {passedQA}/{totalQA} Chốt Đạt
          </span>
        </div>
        <p className="text-brand-faint text-[9px]">
          {HUB_DATA.meta.rows_bill?.toLocaleString()} HĐ · {HUB_DATA.meta.rows_item?.toLocaleString()} dòng món
        </p>
        {/* A1 · Tài khoản — lối đăng nhập kín đáo cho người được cấp quyền. */}
        <div className="flex items-center justify-between gap-2 pt-1.5">
          {user ? (
            <>
              <span className="truncate text-brand-muted" title={user.email}>{user.email}</span>
              <span className="flex flex-shrink-0 items-center gap-1">
                {isOwner && (
                  <button
                    onClick={() => { setActiveView('a1'); setSidebarOpen(false); }}
                    className="rounded p-1 hover:bg-brand-card hover:text-brand-text"
                    title="A1 · Quản lý quyền xem"
                    aria-label="Quản lý quyền xem"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  onClick={() => { void logout(); }}
                  className="rounded p-1 hover:bg-brand-card hover:text-brand-text"
                  title="Đăng xuất"
                  aria-label="Đăng xuất"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </span>
            </>
          ) : (
            <button
              onClick={() => { setActiveView('login'); setSidebarOpen(false); }}
              className="ml-auto rounded p-1 text-brand-faint hover:bg-brand-card hover:text-brand-text"
              title="Đăng nhập"
              aria-label="Đăng nhập"
            >
              <LogIn className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      </aside>
    </>
  );
};
