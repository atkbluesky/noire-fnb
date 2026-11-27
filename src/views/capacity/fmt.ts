/**
 * Định dạng số chuẩn Việt Nam cho M3 — dấu CHẤM = hàng nghìn, dấu PHẨY = thập phân.
 * Một helper cho cả trang, KHÔNG dùng toFixed rời rạc (toFixed ra dấu chấm thập phân:
 * "44.81 tỷ" đọc lẫn với "89.587" hoá đơn). Trống (null/NaN) → "—", không ghi 0.
 * Đặt trong thư mục riêng của M3 (QT1); cổng khác muốn dùng thì nâng lên src/utils/ ở việc riêng.
 */
const nf = (d: number) => new Intl.NumberFormat('vi-VN', { minimumFractionDigits: d, maximumFractionDigits: d });
const cache: Record<number, Intl.NumberFormat> = {};
const f = (d: number) => (cache[d] ??= nf(d));
const ok = (x: number | null | undefined): x is number => x != null && Number.isFinite(x);

export const DASH = '—';
/** Số nguyên / thập phân: 89.587 · 56,5 */
export const fmtNum = (x: number | null | undefined, d = 0) => (ok(x) ? f(d).format(x) : DASH);
/** Tỷ lệ (0,93 → "93,0%") */
export const fmtPct = (x: number | null | undefined, d = 1) => (ok(x) ? `${f(d).format(x * 100)}%` : DASH);
/** Triệu đồng, 1 chữ số: 44.805,4 (đơn vị ghi ở tiêu đề cột "(tr đ)") */
export const fmtTr = (x: number | null | undefined, d = 1) => (ok(x) ? f(d).format(x / 1e6) : DASH);
/** Nghìn đồng, 1 chữ số: 500,1 (AOV/TA, tiêu đề "(nghìn đ)") */
export const fmtK = (x: number | null | undefined, d = 1) => (ok(x) ? f(d).format(x / 1e3) : DASH);
/** Số tiền gọn có đơn vị cho thẻ KPI: "48,18 tỷ" · "655,2 tr" · "500,1 nghìn" · "−655.200 đ" */
export function fmtVND(x: number | null | undefined): string {
  if (!ok(x)) return DASH;
  const a = Math.abs(x);
  if (a >= 1e9) return `${f(2).format(x / 1e9)} tỷ`;
  if (a >= 1e6) return `${f(1).format(x / 1e6)} tr`;
  if (a >= 1e3) return `${f(1).format(x / 1e3)} nghìn`;
  return `${f(0).format(x)} đ`;
}
/** Đồng, đủ số: 48.179.853.310 đ */
export const fmtDong = (x: number | null | undefined) => (ok(x) ? `${f(0).format(x)} đ` : DASH);
/** Δ có dấu: +5,3% · −2,1% */
export const fmtDelta = (x: number | null | undefined, d = 1) =>
  ok(x) ? `${x > 0.0001 ? '+' : x < -0.0001 ? '-' : ''}${f(d).format(Math.abs(x) * 100)}%` : DASH;
/** "2026-08" → "T8/26" */
export const fmtMonth = (m: string) => { const [y, mm] = m.split('-'); return `T${parseInt(mm, 10)}/${y.slice(2)}`; };
