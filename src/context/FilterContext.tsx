import React, { createContext, useContext, useState, useMemo, useEffect } from 'react';
import { HUB_DATA, CORE_STORES, ALL_STORES, LAST_FULL_MONTH, BrandType } from '../data';
import { StoreMonth } from '../types/hub';

export type ThemeMode = 'dark' | 'light';

export interface FilterState {
  /** Suy từ `stores` (thanh lọc chung 27/11/2026): có cửa hàng ngoài 7 CH chính → 'all'. Giữ cho các cổng cũ. */
  scope: 'main' | 'all';
  /** Suy từ `stores`: mọi CH đã chọn cùng một brand → brand đó, còn lại 'ALL'. Giữ cho các cổng cũ. */
  brand: BrandType;
  from: string;
  to: string;
  perday: boolean;
  /** Danh sách mã cửa hàng (dim_store.code) đang chọn — nguồn duy nhất của inScope(). */
  stores: string[];
}

const fmtM = (m: string) => { const [y, mm] = m.split('-'); return `T${parseInt(mm, 10)}/${y.slice(2)}`; };

/** Nhãn gọn của phạm vi: Toàn chuỗi (7) · NCB (3) · NCB · The Mett · 4 cửa hàng · + Khác (n). */
export function storeScopeLabel(stores: string[]): string {
  const S = HUB_DATA.stores;
  const set = new Set(stores);
  const main = CORE_STORES.filter(c => set.has(c));
  const other = stores.filter(c => !CORE_STORES.includes(c));
  const tail = other.length ? ` + Khác (${other.length})` : '';
  if (main.length === CORE_STORES.length) return `Toàn chuỗi (${CORE_STORES.length})${tail}`;
  if (stores.length === 1) return S[stores[0]]?.name ?? stores[0];
  const brands = [...new Set(main.map(c => S[c]?.brand))];
  if (brands.length === 1 && main.length) {
    const all = CORE_STORES.filter(c => S[c]?.brand === brands[0]);
    if (all.length === main.length) return `${brands[0]} (${all.length})${tail}`;
    if (main.length === 1) return `${S[main[0]]?.name ?? main[0]}${tail}`;
  }
  return `${stores.length} cửa hàng`;
}

export interface AggregatedMonth {
  net: number;
  gross: number;
  disc: number;
  voucher: number;
  guest: number;
  tc: number;
  target: number;
  /** Net chỉ của các cặp (cửa hàng × tháng) có giao target — tử số của % Đạt Kế hoạch,
   *  tránh cộng doanh thu của cửa hàng chưa giao target vào tỷ lệ đạt. */
  netTargeted: number;
  ta: number | null;
  aov: number | null;
  days: number;
  dcov: number;
  netday: number;
}

export interface FilterContextType {
  filters: FilterState;
  /** Chọn đúng danh sách cửa hàng (mã dim_store). Rỗng → tự về Toàn chuỗi 7 CH (trả false để báo nhắc). */
  setStores: (stores: string[]) => boolean;
  /** Đặt kỳ một lần; Từ > Đến thì tự đổi chỗ. */
  setPeriod: (from: string, to: string) => void;
  /** Về mặc định Hub: Toàn chuỗi 7 CH · kỳ mặc định. */
  resetFilters: () => void;
  /** Dòng "Đang xem": phạm vi cửa hàng · kỳ. */
  scopeText: string;
  setScope: (scope: 'main' | 'all') => void;
  setBrand: (brand: BrandType) => void;
  setFrom: (from: string) => void;
  setTo: (to: string) => void;
  setPerday: (perday: boolean) => void;
  togglePerday: () => void;
  inScope: (storeCode: string) => boolean;
  brandMatches: (brand: string) => boolean;
  selectedMonths: string[];
  isPartialMonth: (month: string) => boolean;
  aggByMonth: Record<string, AggregatedMonth>;
  /** Cộng dồn toàn bộ kỳ chọn (Từ → Đến). */
  periodAgg: AggregatedMonth;
  /** Kỳ liền trước cùng số tháng (T7–T8 → T5–T6). Rỗng nếu dữ liệu không đủ. */
  prevPeriodMonths: string[];
  prevPeriodAgg: AggregatedMonth | null;
  activeView: string;
  setActiveView: (viewId: string) => void;
  isCommandPaletteOpen: boolean;
  setIsCommandPaletteOpen: (open: boolean) => void;
  /** Drawer sidebar trên di động (< lg). Ở desktop sidebar luôn hiện bằng CSS
   *  (lg:translate-x-0), cờ này chỉ có tác dụng dưới breakpoint lg. */
  isSidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  exportToCSV: (filename: string, rows: Record<string, any>[]) => void;
}

const FilterContext = createContext<FilterContextType | undefined>(undefined);

export const FilterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const allMonths = HUB_DATA.meta.months;
  
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('noire-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
    if (typeof window !== 'undefined') {
      localStorage.setItem('noire-theme', theme);
    }
  }, [theme]);

  const setTheme = (t: ThemeMode) => setThemeState(t);
  const toggleTheme = () => setThemeState(prev => (prev === 'dark' ? 'light' : 'dark'));

  /* ── Thanh lọc chung (27/11/2026): F = { stores, from, to } giữ nguyên khi chuyển M0…M11,
     ghi vào URL hash để gửi link: #m3?st=NCB_MET,NCB_SKC&from=2026-01&to=2026-10 ── */
  const DEFAULT_FROM = allMonths[0] || '2026-01';
  const DEFAULT_TO = LAST_FULL_MONTH;
  const derive = (stores: string[]): Pick<FilterState, 'scope' | 'brand'> => {
    const brands = [...new Set(stores.map(c => HUB_DATA.stores[c]?.brand).filter(Boolean))];
    return {
      scope: stores.some(c => !CORE_STORES.includes(c)) ? 'all' : 'main',
      brand: brands.length === 1 && brands[0] !== 'OTHER' ? (brands[0] as BrandType) : 'ALL',
    };
  };
  const cleanStores = (list: string[]): string[] => {
    const ok = ALL_STORES.filter(c => list.includes(c));       // đúng thứ tự dim_store, bỏ mã lạ
    return ok.length ? ok : [...CORE_STORES];
  };
  const readHashFilters = (): Partial<FilterState> => {
    if (typeof window === 'undefined') return {};
    const q = window.location.hash.split('?')[1];
    if (!q) return {};
    const p = new URLSearchParams(q);
    const out: Partial<FilterState> = {};
    const st = p.get('st');
    if (st) out.stores = cleanStores(st.split(',').map(s => s.trim()).filter(Boolean));
    const f = p.get('from'), t = p.get('to');
    if (f && allMonths.includes(f)) out.from = f;
    if (t && allMonths.includes(t)) out.to = t;
    if (out.from && out.to && out.from > out.to) [out.from, out.to] = [out.to, out.from];
    return out;
  };

  const [filters, setFilters] = useState<FilterState>(() => {
    const h = readHashFilters();
    const stores = h.stores ?? [...CORE_STORES];
    return { ...derive(stores), from: h.from ?? DEFAULT_FROM, to: h.to ?? DEFAULT_TO, perday: false, stores };
  });

  // Hash = "#<màn hình>?<bộ lọc>" — phần trước dấu ? là màn hình, link cũ "#m3" vẫn chạy.
  const viewOfHash = () => window.location.hash.replace('#', '').split('?')[0].trim();
  const [activeView, setActiveViewState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const hash = viewOfHash();
      if (hash) return hash;
    }
    return 'm0';
  });

  const setActiveView = (view: string) => {
    setActiveViewState(view);
    if (typeof window !== 'undefined' && viewOfHash() !== view) {
      const q = window.location.hash.split('?')[1];
      window.location.hash = q ? `${view}?${q}` : view;
    }
  };

  useEffect(() => {
    const handleHashChange = () => {
      const hash = viewOfHash();
      if (hash) setActiveViewState(hash);
      // Dán link có bộ lọc vào thanh địa chỉ → áp bộ lọc của link.
      const h = readHashFilters();
      if (h.stores || h.from || h.to) {
        setFilters(prev => {
          const stores = h.stores ?? prev.stores;
          return { ...prev, ...derive(stores), stores, from: h.from ?? prev.from, to: h.to ?? prev.to };
        });
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isSidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const toggleSidebar = () => setSidebarOpen(prev => !prev);

  // Đổi màn hình thì tự đóng drawer — trên di động, mở lại menu để chọn tab khác
  // mà không cần bấm nút đóng trước, đúng hành vi người dùng mong đợi.
  useEffect(() => {
    setSidebarOpen(false);
  }, [activeView]);

  // Khoá cuộn nền khi drawer đang mở trên di động, tránh cảnh vừa cuộn sidebar
  // vừa cuộn nội dung phía sau nó cùng lúc.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = isSidebarOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isSidebarOpen]);

  const applyStores = (prev: FilterState, list: string[]): FilterState => {
    const stores = cleanStores(list);
    return { ...prev, ...derive(stores), stores };
  };
  const setStores = (list: string[]): boolean => {
    setFilters(prev => applyStores(prev, list));
    return list.some(c => ALL_STORES.includes(c));
  };
  const setPeriod = (a: string, b: string) =>
    setFilters(prev => (a <= b ? { ...prev, from: a, to: b } : { ...prev, from: b, to: a }));
  const resetFilters = () =>
    setFilters(prev => ({ ...applyStores(prev, [...CORE_STORES]), from: DEFAULT_FROM, to: DEFAULT_TO }));
  // Hai setter cũ giữ nguyên ý nghĩa với các cổng đang gọi chúng, nay ghi vào `stores`.
  const setScope = (scope: 'main' | 'all') => setFilters(prev => {
    const other = ALL_STORES.filter(c => !CORE_STORES.includes(c));
    const base = prev.stores.filter(c => CORE_STORES.includes(c));
    const ofBrand = (c: string) => prev.brand === 'ALL' || HUB_DATA.stores[c]?.brand === prev.brand;
    return applyStores(prev, scope === 'all' ? [...base, ...other.filter(ofBrand)] : base);
  });
  const setBrand = (brand: BrandType) => setFilters(prev => {
    const pool = prev.scope === 'all' ? ALL_STORES : CORE_STORES;
    return applyStores(prev, brand === 'ALL' ? [...pool] : pool.filter(c => HUB_DATA.stores[c]?.brand === brand));
  });
  const setFrom = (from: string) => setFilters(prev => ({ ...prev, from, to: from > prev.to ? from : prev.to }));
  const setTo = (to: string) => setFilters(prev => ({ ...prev, to, from: to < prev.from ? to : prev.from }));

  // Ghi bộ lọc vào URL hash — replaceState: không đẻ thêm lịch sử mỗi lần bấm lọc.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isDefault = filters.stores.length === CORE_STORES.length
      && CORE_STORES.every(c => filters.stores.includes(c))
      && filters.from === DEFAULT_FROM && filters.to === DEFAULT_TO;
    const q = isDefault ? '' : `?st=${filters.stores.join(',')}&from=${filters.from}&to=${filters.to}`;
    const want = `#${activeView}${q}`;
    if (window.location.hash !== want) window.history.replaceState(null, '', want);
  }, [filters.stores, filters.from, filters.to, activeView]);
  const setPerday = (perday: boolean) => setFilters(prev => ({ ...prev, perday }));
  const togglePerday = () => setFilters(prev => ({ ...prev, perday: !prev.perday }));

  // Cửa hàng là cấp lọc chuẩn: inScope đọc thẳng danh sách đã chọn (map bằng mã dim_store, không dò tên).
  /* Cấp lọc của màn hình đang mở (data_contract.json → $filter_level, chép vào data.json).
     Chọn chi tiết hơn mức dữ liệu cho phép → TỰ NÂNG lên cấp gần nhất, đúng như dòng thông báo
     ở thanh lọc nói: module cấp brand thấy cả brand (lẫn brand → toàn chuỗi), cấp toàn chuỗi thấy
     toàn chuỗi. Nhờ vậy tử số (số brand) và mẫu số (aggByMonth) của một màn luôn cùng phạm vi. */
  const effStores = useMemo(() => {
    const FL = (HUB_DATA as unknown as { filter_level?: Record<string, { store?: string }> }).filter_level ?? {};
    const lv = FL[activeView === 'm101' ? 'm11' : activeView]?.store ?? 'store';
    if (lv === 'store') return filters.stores;
    const others = filters.stores.filter(c => !CORE_STORES.includes(c));
    if (lv === 'brand' && filters.brand !== 'ALL') {
      return ALL_STORES.filter(c => HUB_DATA.stores[c]?.brand === filters.brand
        && (CORE_STORES.includes(c) || others.includes(c)));
    }
    return [...CORE_STORES, ...others];
  }, [filters.stores, filters.brand, activeView]);

  const inScope = (storeCode: string): boolean =>
    !!HUB_DATA.stores[storeCode] && effStores.includes(storeCode);

  const brandMatches = (brandName: string): boolean => {
    if (filters.brand === 'ALL') return true;
    return brandName === filters.brand;
  };

  const selectedMonths = useMemo(() => {
    return allMonths.filter(m => m >= filters.from && m <= filters.to);
  }, [allMonths, filters.from, filters.to]);

  const isPartialMonth = (month: string): boolean => {
    return !!HUB_DATA.coverage[month]?.partial;
  };

  // Kỳ liền trước cùng độ dài — chỉ lấy khi đủ tháng, không so kỳ lệch độ dài.
  const prevPeriodMonths = useMemo(() => {
    const start = allMonths.indexOf(selectedMonths[0]);
    const n = selectedMonths.length;
    if (start < 0 || n === 0 || start - n < 0) return [];
    return allMonths.slice(start - n, start);
  }, [allMonths, selectedMonths]);

  // Aggregated data according to current filters
  const buildAggByMonth = (months: string[]): Record<string, AggregatedMonth> => {
    const out: Record<string, AggregatedMonth> = {};
    months.forEach(m => {
      out[m] = {
        net: 0,
        gross: 0,
        disc: 0,
        voucher: 0,
        guest: 0,
        tc: 0,
        target: 0,
        netTargeted: 0,
        ta: null,
        aov: null,
        days: HUB_DATA.days[m] || 30,
        dcov: HUB_DATA.coverage[m]?.days_data || HUB_DATA.days[m] || 30,
        netday: 0,
      };
    });

    const netByKey: Record<string, number> = {};
    HUB_DATA.store_month.forEach((r: StoreMonth) => {
      if (!out[r.month] || !inScope(r.store)) return;
      const o = out[r.month];
      o.net += r.net || 0;
      o.gross += r.gross || 0;
      o.disc += r.disc || 0;
      o.voucher += r.voucher || 0;
      o.guest += r.guest || 0;
      o.tc += r.tc || 0;
      netByKey[`${r.month}|${r.store}`] = (netByKey[`${r.month}|${r.store}`] || 0) + (r.net || 0);
    });

    (HUB_DATA.target || []).forEach(t => {
      if (out[t.month] && inScope(t.store) && (t.target || 0) > 0) {
        out[t.month].target += t.target;
        out[t.month].netTargeted += netByKey[`${t.month}|${t.store}`] || 0;
      }
    });

    months.forEach(m => {
      const o = out[m];
      o.ta = o.guest > 0 ? o.net / o.guest : null;
      o.aov = o.tc > 0 ? o.net / o.tc : null;
      o.netday = o.net / (filters.perday ? o.dcov : 1);
    });

    return out;
  };

  const sumAgg = (rows: AggregatedMonth[]): AggregatedMonth => {
    const s = rows.reduce(
      (a, o) => ({
        ...a,
        net: a.net + o.net,
        gross: a.gross + o.gross,
        disc: a.disc + o.disc,
        voucher: a.voucher + o.voucher,
        guest: a.guest + o.guest,
        tc: a.tc + o.tc,
        target: a.target + o.target,
        netTargeted: a.netTargeted + o.netTargeted,
        days: a.days + o.days,
        dcov: a.dcov + o.dcov,
      }),
      { net: 0, gross: 0, disc: 0, voucher: 0, guest: 0, tc: 0, target: 0, netTargeted: 0,
        ta: null, aov: null, days: 0, dcov: 0, netday: 0 } as AggregatedMonth
    );
    s.ta = s.guest > 0 ? s.net / s.guest : null;
    s.aov = s.tc > 0 ? s.net / s.tc : null;
    s.netday = filters.perday ? (s.dcov > 0 ? s.net / s.dcov : 0) : s.net;
    return s;
  };

  const aggByMonth = useMemo(
    () => buildAggByMonth(selectedMonths),
    [selectedMonths, effStores, filters.perday]
  );

  const periodAgg = useMemo(
    () => sumAgg(selectedMonths.map(m => aggByMonth[m])),
    [aggByMonth, selectedMonths]
  );

  const prevPeriodAgg = useMemo(() => {
    if (!prevPeriodMonths.length) return null;
    const byMonth = buildAggByMonth(prevPeriodMonths);
    return sumAgg(prevPeriodMonths.map(m => byMonth[m]));
  }, [prevPeriodMonths, effStores, filters.perday]);

  const scopeText = `${storeScopeLabel(filters.stores)} · ${
    filters.from === filters.to ? fmtM(filters.from) : `${fmtM(filters.from)} → ${fmtM(filters.to)}`}`;

  /* Cột lấy theo HỢP các khoá của MỌI dòng — dòng đầu thiếu một khoá thì cột đó từng
     biến mất khỏi cả file. Giá trị không phải số/chuỗi được làm phẳng: mảng nối bằng " · ",
     object bỏ qua — trước đây đổ thẳng ra thành "[object Object]", mất sạch số bên trong. */
  const exportToCSV = (filename: string, rows: Record<string, any>[]) => {
    if (!rows || !rows.length) return;
    const keys: string[] = [];
    rows.forEach(r => Object.keys(r).forEach(k => { if (!keys.includes(k)) keys.push(k); }));
    const cell = (v: any): string => {
      if (v === null || v === undefined) return '""';
      if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '""';
      if (typeof v === 'boolean') return v ? '"x"' : '""';
      if (Array.isArray(v)) return cell(v.map(x => (x && typeof x === 'object' ? '' : x)).filter(Boolean).join(' · '));
      if (typeof v === 'object') return '""';
      return `"${String(v).replace(/"/g, '""')}"`;
    };
    const header = keys.map(k => `"${k.replace(/"/g, '""')}"`).join(',');
    const csvContent = rows.map(r => keys.map(k => cell(r[k])).join(',')).join('\r\n');

    const blob = new Blob(['\uFEFF' + header + '\r\n' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `${filename}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <FilterContext.Provider
      value={{
        filters,
        setStores,
        setPeriod,
        resetFilters,
        scopeText,
        setScope,
        setBrand,
        setFrom,
        setTo,
        setPerday,
        togglePerday,
        inScope,
        brandMatches,
        selectedMonths,
        isPartialMonth,
        aggByMonth,
        periodAgg,
        prevPeriodMonths,
        prevPeriodAgg,
        activeView,
        setActiveView,
        isCommandPaletteOpen,
        setIsCommandPaletteOpen,
        isSidebarOpen,
        setSidebarOpen,
        toggleSidebar,
        theme,
        setTheme,
        toggleTheme,
        exportToCSV,
      }}
    >
      {children}
    </FilterContext.Provider>
  );
};

export const useFilters = () => {
  const context = useContext(FilterContext);
  if (!context) {
    throw new Error('useFilters must be used within a FilterProvider');
  }
  return context;
};
