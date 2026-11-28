/**
 * A1 · Nạp dữ liệu Khối II + III sau khi đăng nhập (docs/modules/A1_Phan_quyen.md).
 *
 * Trước A1 các file này được `import` tĩnh nên nằm trong bundle JS công khai — ai mở DevTools
 * cũng đọc được. Nay server chỉ trả qua /api/hub/data cho người có quyền `mkt`, rồi file này đổ
 * số vào đúng các object cũ (MKT_DATA, HUB_DATA, CAMPAIGN) — view Khối II không phải đổi cách đọc.
 *
 * Thứ tự bắt buộc: view Khối II / III chỉ được nạp (React.lazy) SAU khi phần dữ liệu nó cần đã
 * về — App.tsx lo việc này qua `viewDataParts()` + AuthContext.ensureData().
 */
import { HUB_DATA, MKT_DATA } from './index';
import { CAMPAIGN } from './campaign';

export type PrivatePart = 'core' | 'campaign';

/** File riêng không gắn vào object nào sẵn có (M11 reservation, M4 budget_q4). */
export const PRIVATE_JSON: { reservation?: unknown; budget_q4?: unknown } = {};

const loaded = new Set<PrivatePart>();
const pending = new Map<PrivatePart, Promise<void>>();

export const isPrivateLoaded = (part: PrivatePart): boolean => loaded.has(part);

export class PrivateDataError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export function loadPrivatePart(part: PrivatePart): Promise<void> {
  if (loaded.has(part)) return Promise.resolve();
  const running = pending.get(part);
  if (running) return running;
  const job = (async () => {
    const res = await fetch(`/api/hub/data?part=${part}`, { credentials: 'same-origin', cache: 'no-store' });
    const body = await res.json().catch(() => null) as Record<string, unknown> | null;
    if (!res.ok || !body?.ok) {
      throw new PrivateDataError(String(body?.error ?? `Không tải được dữ liệu (${res.status})`), res.status);
    }
    if (part === 'core') {
      Object.assign(MKT_DATA, body.mkt ?? {});
      Object.assign(HUB_DATA, body.hub ?? {});
      PRIVATE_JSON.reservation = body.reservation ?? undefined;
      PRIVATE_JSON.budget_q4 = body.budget_q4 ?? undefined;
    } else {
      Object.assign(CAMPAIGN, body.campaign ?? {});
    }
    loaded.add(part);
  })().finally(() => pending.delete(part));
  pending.set(part, job);
  return job;
}

/** Màn hình công khai (Khối I) — ai cũng xem được, không cần đăng nhập. */
export const PUBLIC_VIEWS = ['m0', 'm1', 'm2', 'm3'];

/** Phần dữ liệu riêng mà mỗi màn hình cần. [] = màn công khai. */
export function viewDataParts(view: string): PrivatePart[] {
  if (PUBLIC_VIEWS.includes(view) || view === 'login' || view === 'a1') return [];
  if (['m7', 'm71', 'm72'].includes(view)) return ['core', 'campaign'];
  return ['core'];
}
