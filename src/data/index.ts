import { HubData } from '../types/hub';
import { MktData } from '../types/mkt';

/** A1 · Khối I cũng KHÔNG còn đóng vào bundle công khai (từ 12/2026). Object này rỗng cho tới khi
 *  người dùng đăng nhập — src/data/private.ts gọi /api/hub/data?part=biz rồi gọi hydrateHubData().
 *  App.tsx chỉ dựng FilterProvider + màn hình SAU khi bước này xong, nên mọi chỗ đọc HUB_DATA đều
 *  thấy đủ số. */
export const HUB_DATA = {} as HubData;
/** A1: khối Marketing KHÔNG còn đóng vào bundle công khai. Object này rỗng cho tới khi người có
 *  quyền đăng nhập — src/data/private.ts gọi /api/hub/data rồi đổ số vào (Object.assign), trước
 *  khi bất kỳ view Khối II / III nào được nạp. */
export const MKT_DATA = {} as MktData;

export const BRANDS = ['NCB', 'NDC', 'NJFB'] as const;
export type BrandType = typeof BRANDS[number] | 'ALL';

export const BRAND_COLORS: Record<string, string> = {
  NCB: '#AE8966',
  NDC: '#82846C',
  NJFB: '#C28B4B',
  OTHER: '#9E9B93',
  'Tuyển dụng': '#EF4444',
  'Không xác định': '#D6D3CA',
};

/** Nền tảng social — thứ tự này quyết định thứ tự hiển thị ở M6. */
export const PLATFORMS = ['FACEBOOK', 'TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'ZALO'] as const;

export const PLATFORM_LABELS: Record<string, string> = {
  FACEBOOK: 'Fanpage Facebook',
  TIKTOK: 'TikTok',
  INSTAGRAM: 'Instagram',
  YOUTUBE: 'YouTube',
  ZALO: 'Zalo OA',
};

export const PLATFORM_COLORS: Record<string, string> = {
  FACEBOOK: '#C5A059',
  TIKTOK: '#82846C',
  INSTAGRAM: '#AE8966',
  YOUTUBE: '#C28B4B',
  ZALO: '#6E6C65',
};

export const BRAND_NAMES: Record<string, string> = {
  NCB: 'Noire Café & Bistro',
  NDC: 'Noire Dining & Café',
  NJFB: 'Noire Japanese Fusion & Bar',
};

/* Các danh sách dẫn xuất dưới đây được điền trong hydrateHubData(). Mảng giữ nguyên tham chiếu
   (điền bằng push); hai tháng là `let` — ES module export là live binding nên nơi import thấy giá trị mới. */
export const CORE_STORES: string[] = [];

export const ALL_STORES: string[] = [];

export const FULL_MONTHS: string[] = [];

export let LAST_FULL_MONTH = '';

export let LATEST_MONTH = '';

/** Đổ data.json (phần Khối I, server trả sau đăng nhập) vào HUB_DATA rồi tính lại các danh sách dẫn xuất. */
export function hydrateHubData(raw: unknown): void {
  Object.assign(HUB_DATA, raw ?? {});
  const stores = HUB_DATA.stores ?? {};
  const months = HUB_DATA.meta?.months ?? [];
  const coverage = HUB_DATA.coverage ?? {};
  CORE_STORES.splice(0, CORE_STORES.length,
    ...Object.keys(stores).filter(k => ['core', 'flagship'].includes(stores[k]?.tier)));
  ALL_STORES.splice(0, ALL_STORES.length, ...Object.keys(stores));
  FULL_MONTHS.splice(0, FULL_MONTHS.length, ...months.filter(m => !(coverage[m]?.partial)));
  LATEST_MONTH = months[months.length - 1] ?? '';
  LAST_FULL_MONTH = FULL_MONTHS.length ? FULL_MONTHS[FULL_MONTHS.length - 1] : LATEST_MONTH;
}
