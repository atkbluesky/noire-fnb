import React, { Suspense, lazy, useEffect, useState } from 'react';
import { FilterProvider, useFilters } from './context/FilterContext';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { FilterBar } from './components/layout/FilterBar';
import { CommandPalette } from './components/layout/CommandPalette';
import { GuestShell } from './components/layout/GuestShell';
import { FeedbackWidget } from './components/common/FeedbackWidget';
import { adsMonths } from './views/ads/adsModel';
import { AuthProvider, useAuth } from './context/AuthContext';
import { isPrivateLoaded, viewDataParts } from './data/private';

/* Mỗi màn hình là một chunk riêng — trước đây cả 14 màn (kèm toàn bộ ECharts
   và bảng dữ liệu của chúng) nằm chung một file 537 KB phải tải xong mới vẽ
   được màn đầu tiên. Người dùng gần như luôn chỉ mở vài tab trong một phiên. */
const ScorecardView = lazy(() => import('./views/ScorecardView').then(m => ({ default: m.ScorecardView })));
const RevenueView = lazy(() => import('./views/RevenueView').then(m => ({ default: m.RevenueView })));
const MenuView = lazy(() => import('./views/MenuView').then(m => ({ default: m.MenuView })));
const CapacityView = lazy(() => import('./views/CapacityView').then(m => ({ default: m.CapacityView })));
const BudgetView = lazy(() => import('./views/BudgetView').then(m => ({ default: m.BudgetView })));
const DigitalAdsView = lazy(() => import('./views/DigitalAdsView').then(m => ({ default: m.DigitalAdsView })));
const SocialView = lazy(() => import('./views/SocialView').then(m => ({ default: m.SocialView })));
const SocialAutoView = lazy(() => import('./views/SocialAutoView').then(m => ({ default: m.SocialAutoView })));
const PreAnalyticsView = lazy(() => import('./views/PreAnalyticsView').then(m => ({ default: m.PreAnalyticsView })));
const PromotionView = lazy(() => import('./views/PromotionView').then(m => ({ default: m.PromotionView })));
const CampaignTrackingView = lazy(() => import('./views/CampaignTrackingView').then(m => ({ default: m.CampaignTrackingView })));
const CRMView = lazy(() => import('./views/CRMView').then(m => ({ default: m.CRMView })));
const ZaloOAView = lazy(() => import('./views/ZaloOAView').then(m => ({ default: m.ZaloOAView })));
const PartnershipView = lazy(() => import('./views/PartnershipView').then(m => ({ default: m.PartnershipView })));
const BookingView = lazy(() => import('./views/BookingView').then(m => ({ default: m.BookingView })));
const ReservationView = lazy(() => import('./views/ReservationView').then(m => ({ default: m.ReservationView })));
const InsightsView = lazy(() => import('./views/InsightsView').then(m => ({ default: m.InsightsView })));
const DataWarehouseView = lazy(() => import('./views/DataWarehouseView').then(m => ({ default: m.DataWarehouseView })));
const SystemMapView = lazy(() => import('./views/SystemMapView').then(m => ({ default: m.SystemMapView })));
const LoginView = lazy(() => import('./views/LoginView').then(m => ({ default: m.LoginView })));
const AdminUsersView = lazy(() => import('./views/AdminUsersView').then(m => ({ default: m.AdminUsersView })));

const ViewFallback: React.FC = () => (
  <div className="flex items-center justify-center p-16 text-xs text-brand-muted">
    <div className="h-4 w-4 animate-spin rounded-full border-2 border-brand-border border-t-brand-gold" />
    <span className="ml-2.5">Đang mở màn hình…</span>
  </div>
);

const DashboardContent: React.FC = () => {
  const { activeView, setActiveView } = useFilters();
  const { ready, canMkt, isOwner, canView, homeView, ensureData } = useAuth();
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeView]);

  /* A1 · Tới đây người dùng ĐÃ đăng nhập và Khối I đã tải (HubGate lo). Mỗi màn cần đúng cổng Owner
     đã tích ở A1 (cổng con theo cổng mẹ — canView); A1 chỉ Owner. Không đủ quyền → âm thầm về màn
     đầu tiên người đó được xem (homeView), không báo "bị chặn". */
  const parts = viewDataParts(activeView);
  const isPrivate = parts.length > 0;
  const blocked = ready && !canView(activeView);
  useEffect(() => {
    if (blocked && homeView && homeView !== activeView) setActiveView(homeView);
  }, [blocked, homeView, activeView, setActiveView]);

  /* Có quyền → tải phần dữ liệu riêng màn đó cần TRƯỚC khi nạp view (view đọc MKT_DATA ngay lúc import). */
  const partsKey = parts.join(',');
  useEffect(() => {
    setDataError(null);
    if (!ready || !canMkt || !partsKey || blocked) return;
    ensureData(partsKey.split(',') as typeof parts).catch((e: Error) => setDataError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, canMkt, partsKey, blocked, ensureData]);
  const dataReady = !isPrivate || (canMkt && parts.every(isPrivateLoaded));

  const renderView = () => {
    if (activeView === 'login') return <LoginView />;
    if (activeView === 'a1') return isOwner ? <AdminUsersView /> : <ViewFallback />;
    if (!ready || blocked) return <ViewFallback />;
    if (isPrivate && dataError) {
      return (
        <div className="p-10 text-center text-xs text-brand-muted">
          Không tải được dữ liệu ({dataError}).{' '}
          <button className="text-brand-gold underline" onClick={() => setActiveView('login')}>Đăng nhập lại</button>
        </div>
      );
    }
    if (!dataReady) return <ViewFallback />;
    switch (activeView) {
      case 'd1':
        return <DataWarehouseView />;
      case 'd2':
        return <SystemMapView />;
      case 'm0':
        return <ScorecardView />;
      case 'm1':
        return <RevenueView />;
      case 'm2':
        return <MenuView />;
      case 'm3':
        return <CapacityView />;
      case 'm4':
        return <BudgetView />;
      case 'm5':
        return <DigitalAdsView />;
      case 'm6':
        return <SocialView />;
      case 'm62':
        return <SocialAutoView />;
      case 'm7':
        return <PromotionView />;
      case 'm71':
        return <PreAnalyticsView />;
      case 'm72':
        return <CampaignTrackingView />;
      case 'm8':
        return <CRMView />;
      case 'm81':
        return <ZaloOAView />;
      case 'm9':
        return <PartnershipView />;
      case 'm10':
        return <BookingView />;
      case 'm11':
      case 'm101': // link cũ của M10.1 trước khi tách thành M11
        return <ReservationView />;
      case 'r1':
        return <InsightsView />;
      default:
        return <ScorecardView />;
    }
  };

  // Determine whether to show the filter bar and its options
  const showFilterBar = !['d1', 'd2', 'm81', 'm62', 'login', 'a1'].includes(activeView) && dataReady && !blocked;
  const showScopeFilter = ['m0', 'm1', 'm2', 'm3', 'r1'].includes(activeView);
  const showPerDayFilter = ['m0', 'm1', 'r1'].includes(activeView);

  let customNote = '';
  let allowedMonths: string[] | undefined = undefined;

  if (['m4'].includes(activeView)) {
    customNote = 'Dữ liệu chỉ áp dụng cho Kế hoạch Quý 3/2026 (Tháng 7 · 8 · 9).';
    allowedMonths = ['2026-07', '2026-08', '2026-09'];
  } else if (activeView === 'm5') {
    // M5 xem được cả tháng Ads đang chạy (POS chưa chốt) — xem adsMonths() trong views/ads/adsModel.ts
    customNote = 'Tháng đang chạy: số Ads tới hôm qua; chưa có doanh thu POS nên ACR lấy tháng trọn gần nhất.';
    allowedMonths = adsMonths();
  } else if (activeView === 'm71') {
    customNote = 'Sổ đánh giá Pre_Analysis_2026 — dự báo theo kỳ chạy của từng chương trình (lọc bằng chip Kỳ bên dưới), không theo bộ lọc tháng.';
  } else if (activeView === 'm10') {
    customNote = 'Tháng = tháng DIỄN RA TIỆC (mặc định, khớp sổ Sales) hoặc tháng NHẬN LEAD — chọn bằng nút trong màn hình. Brand lấy theo Outlet trong sổ booking.';
  } else if (activeView === 'm11' || activeView === 'm101') {
    customNote = 'Tháng = tháng của báo cáo iPOS (L0_input/06_ĐAT_BAN). Brand lọc ở nút trong phễu; đơn theo brand là ước tính phân bổ.';
  } else if (activeView === 'm8') {
    customNote = 'Dữ liệu khách hàng thành viên & voucher theo kỳ chọn.';
  } else if (activeView === 'm6') {
    customNote = 'Reach của Facebook và views của TikTok không cộng chung được — mỗi nền tảng một khung riêng.';
  }

  return (
    <div className="min-h-screen bg-brand-dark text-brand-text flex">
      {/* Sidebar navigation */}
      <Sidebar />

      {/* Main content area. pl-72 chỉ áp dụng từ lg trở lên — dưới đó sidebar là
          drawer trượt đè lên nội dung (position: fixed), không đẩy layout. */}
      <main className="flex-1 min-w-0 flex flex-col lg:pl-72">
        <TopHeader />

        {showFilterBar && (
          <FilterBar
            showScope={showScopeFilter}
            showPerDay={showPerDayFilter}
            customNote={customNote}
            allowedMonths={allowedMonths}
          />
        )}

        <div className="flex-1 pb-16">
          <Suspense fallback={<ViewFallback />}>{renderView()}</Suspense>
        </div>
      </main>

      {/* Command Palette Search Modal */}
      <CommandPalette />

      {/* Feedback Widget */}
      <FeedbackWidget />
    </div>
  );
};

/**
 * A1 · Cổng vào Hub. Từ 12/2026 cả Khối I cũng khoá: chưa đăng nhập thì chỉ thấy khung Hub
 * (`GuestShell`: logo, không menu, nút đăng nhập ở góc dưới sidebar) — không có số nào;
 * bấm nút đăng nhập mới hiện form email.
 * Đăng nhập xong mới tải phần `biz` (Khối I) rồi mới dựng FilterProvider + màn hình, vì
 * FilterProvider và các view đọc HUB_DATA ngay khi khởi tạo.
 * Tài khoản chưa được Owner tích cổng nào (A1) → báo một dòng + nút đăng xuất, không tải số.
 */
const HubGate: React.FC = () => {
  const { ready, user, homeView, isOwner, logout, ensureData } = useAuth();
  const noGate = Boolean(user) && !homeView && !isOwner;
  const [bizReady, setBizReady] = useState(() => isPrivateLoaded('biz'));
  const [bizError, setBizError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user || noGate) return;
    let alive = true;
    setBizError(null);
    ensureData(['biz'])
      .then(() => { if (alive) setBizReady(true); })
      .catch((e: Error) => { if (alive) setBizError(e.message); });
    return () => { alive = false; };
  }, [user, noGate, ensureData, attempt]);

  if (!ready) return <div className="min-h-screen bg-brand-dark" />;
  if (!user) return <GuestShell />;
  if (noGate) {
    return (
      <div className="min-h-screen bg-brand-dark p-16 text-center text-xs text-brand-muted">
        <p>Tài khoản <span className="text-brand-text">{user.email}</span> chưa được cấp quyền xem cổng nào.</p>
        <p className="mt-1">Liên hệ người quản trị Hub để được tích quyền.</p>
        <button className="mt-4 text-brand-gold underline" onClick={() => { void logout(); }}>Đăng xuất</button>
      </div>
    );
  }
  if (bizError) {
    return (
      <div className="min-h-screen bg-brand-dark p-10 text-center text-xs text-brand-muted">
        Không tải được dữ liệu ({bizError}).{' '}
        <button className="text-brand-gold underline" onClick={() => setAttempt(a => a + 1)}>Thử lại</button>
      </div>
    );
  }
  if (!bizReady) return <div className="min-h-screen bg-brand-dark"><ViewFallback /></div>;
  return (
    <FilterProvider>
      <DashboardContent />
    </FilterProvider>
  );
};

export function App() {
  return (
    <AuthProvider>
      <HubGate />
    </AuthProvider>
  );
}

export default App;
