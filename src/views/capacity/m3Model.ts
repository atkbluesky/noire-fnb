/**
 * M3 · CÔNG SUẤT & KÊNH BÁN — mô hình tính (hàm thuần, KHÔNG import gì).
 *
 * Cùng một file dùng cho:
 *   - màn hình `CapacityView.tsx` (truyền dữ liệu từ capacity.json + data.json)
 *   - script nghiệm thu `scripts/test-m3.mjs` (Node chạy thẳng file .ts này)
 * nên số trên màn hình và số trong biên bản test là MỘT phép tính.
 *
 * Nguồn: data_contract.json → $m3 (luật) · tools/build_month.py → m3_sheets (ETL cấp hoá đơn)
 *        · scripts/build-data.mjs → buildM3 (gói capacity.json → m3).
 * Net chuẩn = store_month của M1 (cột `Tổng tiền`, gồm VAT & phí phục vụ). Khối nào dựng từ
 * bảng kê hoá đơn mà bảng kê lệch báo cáo doanh thu ngày thì cộng thêm dòng `adj` để
 * TỔNG = M1 tới từng đồng (không vá số trong view).
 */

/* ───────────────────────── kiểu dữ liệu gói m3 ───────────────────────── */
export type Seg = 'ALL' | 'solo' | 'party';
export interface M3Cfg {
  net_label: string;
  daypart: { code: string; label: string; from: number; to: number; hours: number; range: string }[];
  service: { code: string; label: string }[];
  source: { code: string; label: string }[];
  pay_groups: { code: string; label: string }[];
  cash_group: string;
  fees: { key: string; basis: 'service' | 'pay_group'; label: string; rate: number | null; from: string; note?: string }[];
  dwell: { max_min: number; service: string[] };
  guest_party_min: number;
}
export interface M3Bundle {
  cfg: M3Cfg;
  /** [month, store, seg, service, source, chan_raw, net, tc, guest, commission] */
  channel: [string, string, string, string, string, string, number, number, number, number][];
  /** [month, store, seg, daypart, net, tc, guest] */
  daypart: [string, string, string, string, number, number, number][];
  /** [month, store, seg, dow, hour, net, tc] */
  heat: [string, string, string, number, number, number, number][];
  /** [month, store, seg, n, sum_min, n_over, n_invalid, hist] */
  dwell: [string, string, string, number, number, number, number, string][];
  /** [month, store, service, zone, net, tc] */
  zone: [string, string, string, string, number, number][];
  /** [month, store, staff, net, tc, guest] */
  staff: [string, string, string, number, number, number][];
  /** [month, store, tables, days] */
  cap: [string, string, number, number][];
  /** [month, store, group, label, net, tc] */
  pay: [string, string, string, string, number, number][];
  /** [month, store, net, tc, guest] = store_month − Σ bảng kê */
  adj: [string, string, number, number, number][];
  /** [month, store, bitmask ngày có dữ liệu] */
  days: [string, string, number][];
  unmapped_pay: string[];
}
export interface StoreMonthRow { month: string; store: string; net: number; tc: number; guest: number }
export interface StoreInfo { code: string; brand: string; tier: string; name: string }
export interface Coverage { [month: string]: { days_data: number; days_month: number; partial: boolean } }

export interface Q {
  months: string[];
  stores: string[];
  seg?: Seg;
}
export interface Tot { net: number; tc: number; guest: number }

const zero = (): Tot => ({ net: 0, tc: 0, guest: 0 });
const add = (a: Tot, net: number, tc: number, guest = 0) => { a.net += net; a.tc += tc; a.guest += guest; };
export const div = (a: number, b: number): number | null => (b ? a / b : null);

const sel = (q: Q) => {
  const ms = new Set(q.months), st = new Set(q.stores);
  return (m: string, s: string) => ms.has(m) && st.has(s);
};
const segOk = (q: Q, seg: string) => !q.seg || q.seg === 'ALL' || q.seg === seg;
/** Dòng đối soát thuộc phân khúc KHÁCH LẺ — đúng định nghĩa M1: lẻ = daily − daily_party. */
const adjOk = (q: Q) => !q.seg || q.seg !== 'party';

/* ───────────────────────── M1 chuẩn + đối soát ───────────────────────── */
export function m1Totals(sm: StoreMonthRow[], q: Q): Tot {
  const ok = sel(q), t = zero();
  for (const r of sm) if (ok(r.month, r.store)) add(t, r.net || 0, r.tc || 0, r.guest || 0);
  return t;
}
export function adjTotals(B: M3Bundle, q: Q): Tot & { cells: { month: string; store: string; net: number; tc: number }[] } {
  const ok = sel(q), t = { ...zero(), cells: [] as { month: string; store: string; net: number; tc: number }[] };
  if (!adjOk(q)) return t;
  for (const [m, s, net, tc, guest] of B.adj) if (ok(m, s)) { add(t, net, tc, guest); t.cells.push({ month: m, store: s, net, tc }); }
  return t;
}

/* ───────────────────────── Kênh phục vụ / nguồn khách ───────────────────────── */
export interface Row { key: string; label: string; net: number; tc: number; guest: number; share: number | null; aov: number | null; ta: number | null; kind?: 'detail' | 'adj' | 'other' | 'total' }
const finish = (rows: Row[], denom: number) => rows.forEach(r => {
  r.share = div(r.net, denom);
  // Dòng đối soát là phần chênh nguồn, không phải nhóm khách — AOV/TA của nó vô nghĩa → '—'.
  r.aov = r.kind === 'adj' ? null : div(r.net, r.tc);
  r.ta = r.kind === 'adj' ? null : div(r.net, r.guest);
});
const mkRow = (key: string, label: string, t: Tot, kind: Row['kind'] = 'detail'): Row =>
  ({ key, label, net: t.net, tc: t.tc, guest: t.guest, share: null, aov: null, ta: null, kind });
export const ADJ_LABEL = 'Đối soát nguồn (DT ngày − bảng kê)';

/** Bảng có dòng chi tiết + (dòng đối soát) + TỔNG. Tỷ trọng tính trên TỔNG = Net M1. */
function withTotals(detail: Row[], adj: Tot): Row[] {
  const rows = [...detail];
  if (adj.net || adj.tc) rows.push(mkRow('ADJ', ADJ_LABEL, adj, 'adj'));
  const tot = zero();
  rows.forEach(r => add(tot, r.net, r.tc, r.guest));
  rows.push(mkRow('TOTAL', 'TỔNG', tot, 'total'));
  finish(rows, tot.net);
  return rows;
}

export function channelRows(B: M3Bundle, q: Q): Row[] {
  const ok = sel(q), map = new Map<string, Tot>();
  for (const [m, s, seg, svc, , , net, tc, guest] of B.channel) {
    if (!ok(m, s) || !segOk(q, seg)) continue;
    const t = map.get(svc) ?? zero(); add(t, net, tc, guest); map.set(svc, t);
  }
  const detail = B.cfg.service.filter(c => map.has(c.code)).map(c => mkRow(c.code, c.label, map.get(c.code)!));
  return withTotals(detail, adjTotals(B, q));
}

export function sourceRows(B: M3Bundle, q: Q): Row[] {
  const ok = sel(q), map = new Map<string, Tot>();
  for (const [m, s, seg, , src, , net, tc, guest] of B.channel) {
    if (!ok(m, s) || !segOk(q, seg)) continue;
    const t = map.get(src) ?? zero(); add(t, net, tc, guest); map.set(src, t);
  }
  const detail = B.cfg.source.filter(c => map.has(c.code)).map(c => mkRow(c.code, c.label, map.get(c.code)!));
  return withTotals(detail, adjTotals(B, q));
}

/** Số HĐ mang nhãn POS gốc → kênh phục vụ (bảng chuyển đổi cho Tài chính đối chiếu). */
export function channelRawMap(B: M3Bundle, q: Q): { raw: string; service: string; source: string; net: number; tc: number }[] {
  const ok = sel(q), map = new Map<string, { raw: string; service: string; source: string; net: number; tc: number }>();
  for (const [m, s, seg, svc, src, raw, net, tc] of B.channel) {
    if (!ok(m, s) || !segOk(q, seg)) continue;
    const k = `${raw}|${svc}|${src}`;
    const o = map.get(k) ?? { raw, service: svc, source: src, net: 0, tc: 0 };
    o.net += net; o.tc += tc; map.set(k, o);
  }
  return [...map.values()].sort((a, b) => b.net - a.net);
}

/** Kênh × tháng: ma trận Net, kèm Δ tháng cuối vs tháng liền trước theo BÌNH QUÂN/NGÀY. */
export function channelByMonth(B: M3Bundle, q: Q, cov: Coverage) {
  const ok = sel(q), cell = new Map<string, number>();
  for (const [m, s, seg, svc, , , net] of B.channel) {
    if (!ok(m, s) || !segOk(q, seg)) continue;
    cell.set(`${svc}|${m}`, (cell.get(`${svc}|${m}`) ?? 0) + net);
  }
  const adjBy = new Map<string, number>();
  if (adjOk(q)) for (const [m, s, net] of B.adj) if (ok(m, s)) adjBy.set(m, (adjBy.get(m) ?? 0) + net);
  const codes = B.cfg.service.map(c => c.code).filter(c => q.months.some(m => cell.has(`${c}|${m}`)));
  const lines = codes.map(c => ({ key: c, label: B.cfg.service.find(x => x.code === c)!.label, by: q.months.map(m => cell.get(`${c}|${m}`) ?? 0) }));
  if ([...adjBy.values()].some(v => v)) lines.push({ key: 'ADJ', label: ADJ_LABEL, by: q.months.map(m => adjBy.get(m) ?? 0) });
  const total = q.months.map((_, i) => lines.reduce((a, l) => a + l.by[i], 0));
  const n = q.months.length;
  const dd = (m: string) => cov[m]?.days_data || cov[m]?.days_month || 30;
  const delta = (by: number[]) => {
    if (n < 2) return null;
    const a = by[n - 1] / dd(q.months[n - 1]), b = by[n - 2] / dd(q.months[n - 2]);
    return b ? (a - b) / Math.abs(b) : null;
  };
  return {
    months: q.months,
    lines: lines.map(l => ({ ...l, total: l.by.reduce((a, v) => a + v, 0), delta: delta(l.by) })),
    total: { by: total, total: total.reduce((a, v) => a + v, 0), delta: delta(total) },
    deltaLabel: n >= 2 ? `${q.months[n - 1]} vs ${q.months[n - 2]}` : null,
    partial: q.months.slice(-2).some(m => cov[m]?.partial),
  };
}

/* ───────────────────────── Phương thức thanh toán ───────────────────────── */
export interface PayGroupRow extends Row { children: Row[] }
export function payRows(B: M3Bundle, q: Q): PayGroupRow[] {
  const ok = sel(q);
  const g = new Map<string, Tot>(), c = new Map<string, Map<string, Tot>>();
  for (const [m, s, grp, label, net, tc] of B.pay) {
    if (!ok(m, s)) continue;
    const t = g.get(grp) ?? zero(); add(t, net, tc); g.set(grp, t);
    const cm = c.get(grp) ?? new Map<string, Tot>();
    const ct = cm.get(label) ?? zero(); add(ct, net, tc); cm.set(label, ct); c.set(grp, cm);
  }
  // Payment không lọc phân khúc (brief 0B: khối Thanh toán luôn là Tất cả).
  const adj = adjTotals(B, { ...q, seg: 'ALL' });
  const order = [...B.cfg.pay_groups.map(x => x.code), 'UNMAPPED'];
  const label = (code: string) => B.cfg.pay_groups.find(x => x.code === code)?.label ?? 'Chưa map nhóm';
  const detail: PayGroupRow[] = order.filter(k => g.has(k)).map(k => ({
    ...mkRow(k, label(k), g.get(k)!),
    children: [...(c.get(k) ?? new Map()).entries()].sort((a, b) => b[1].net - a[1].net).map(([l, t]) => mkRow(`${k}|${l}`, l, t)),
  }));
  const rows = withTotals(detail, adj) as PayGroupRow[];
  const tot = rows[rows.length - 1].net;
  rows.forEach(r => { r.children = r.children ?? []; finish(r.children, tot); });
  return rows;
}
/** % Net trả tiền mặt theo cửa hàng (+ trung bình chuỗi của phạm vi đang chọn). */
export function cashShare(B: M3Bundle, q: Q) {
  const ok = sel(q), by = new Map<string, { cash: number; all: number }>();
  for (const [m, s, grp, , net] of B.pay) {
    if (!ok(m, s)) continue;
    const o = by.get(s) ?? { cash: 0, all: 0 };
    o.all += net; if (grp === B.cfg.cash_group) o.cash += net;
    by.set(s, o);
  }
  let c = 0, a = 0;
  const rows = [...by.entries()].map(([store, o]) => { c += o.cash; a += o.all; return { store, cash: o.cash, all: o.all, pct: div(o.cash, o.all) }; })
    .sort((x, y) => (y.pct ?? 0) - (x.pct ?? 0));
  return { rows, avg: div(c, a) };
}

/* ───────────────────────── Net thực thu (phí) ───────────────────────── */
export function feeRate(cfg: M3Cfg, key: string, month: string): number | null {
  const d = `${month}-01`;
  const hit = cfg.fees.filter(f => f.key === key && f.from <= d).sort((a, b) => b.from.localeCompare(a.from))[0];
  return hit ? hit.rate : null;
}
export interface FeeRow { key: string; label: string; basis: string; net: number; fee: number | null; realized: number | null; pct: number | null; note?: string; kind?: Row['kind'] }
/** Phí tính THEO THÁNG (tỷ lệ có ngày hiệu lực). Tháng nào chưa có tỷ lệ → cả dòng '—', không giả định. */
export function netRealized(B: M3Bundle, q: Q): FeeRow[] {
  const ok = sel(q);
  const svc = new Map<string, Map<string, number>>(), pg = new Map<string, Map<string, number>>();
  const put = (M: Map<string, Map<string, number>>, k: string, m: string, v: number) => {
    const x = M.get(k) ?? new Map<string, number>(); x.set(m, (x.get(m) ?? 0) + v); M.set(k, x);
  };
  for (const [m, s, , sv, , , net] of B.channel) if (ok(m, s)) put(svc, sv, m, net);
  for (const [m, s, g, , net] of B.pay) if (ok(m, s)) put(pg, g, m, net);
  const line = (basis: string, key: string, label: string, M: Map<string, Map<string, number>>): FeeRow => {
    const by = M.get(key) ?? new Map<string, number>();
    let net = 0, fee: number | null = 0;
    for (const [m, v] of by) {
      net += v;
      const r = feeRate(B.cfg, key, m);
      if (r == null) fee = null; else if (fee != null) fee += v * r;
    }
    const feeDef = B.cfg.fees.find(f => f.key === key);
    if (!feeDef) fee = null;         // chưa khai tỷ lệ ở $m3.fees → '—', KHÔNG tự coi là 0
    return { key, label, basis, net, fee, realized: fee == null ? null : net - fee, pct: fee == null ? null : div(fee, net), note: feeDef?.note };
  };
  const rows: FeeRow[] = [
    ...B.cfg.service.filter(c => svc.has(c.code)).map(c => line('Kênh', c.code, c.label, svc)),
    ...B.cfg.pay_groups.filter(c => pg.has(c.code)).map(c => line('Nhóm TT', c.code, c.label, pg)),
  ];
  return rows;
}

/* ───────────────────────── Khung giờ ───────────────────────── */
/** Ngày có dữ liệu (nguồn M1 daily) của phạm vi: hợp các cửa hàng → danh sách ngày. */
export function dataDays(B: M3Bundle, q: Q): { date: string; dow: number }[] {
  const ok = sel(q), mask = new Map<string, number>();
  for (const [m, s, v] of B.days) if (ok(m, s)) mask.set(m, (mask.get(m) ?? 0) | v);
  const out: { date: string; dow: number }[] = [];
  for (const m of q.months) {
    const v = mask.get(m) ?? 0;
    for (let d = 1; d <= 31; d++) if (v & (1 << (d - 1))) {
      const [y, mm] = m.split('-').map(Number);
      const js = new Date(Date.UTC(y, mm - 1, d)).getUTCDay();      // 0 = CN
      out.push({ date: `${m}-${String(d).padStart(2, '0')}`, dow: (js + 6) % 7 }); // 0 = Thứ 2
    }
  }
  return out;
}

export interface DaypartRow extends Row { range: string; hours: number; perHour: number | null; pctOpen: number | null }
export function daypartRows(B: M3Bundle, q: Q): { rows: DaypartRow[]; days: number } {
  const ok = sel(q), map = new Map<string, Tot>();
  for (const [m, s, seg, dp, net, tc, guest] of B.daypart) {
    if (!ok(m, s) || !segOk(q, seg)) continue;
    const t = map.get(dp) ?? zero(); add(t, net, tc, guest); map.set(dp, t);
  }
  const days = dataDays(B, q).length;
  const totalHours = B.cfg.daypart.reduce((a, d) => a + d.hours, 0);
  const detail: Row[] = B.cfg.daypart.map(d => mkRow(d.code, d.label, map.get(d.code) ?? zero()));
  if (map.has('NA')) detail.push(mkRow('NA', 'Không rõ giờ vào', map.get('NA')!));
  const rows = withTotals(detail, adjTotals(B, q)) as DaypartRow[];
  rows.forEach(r => {
    const d = B.cfg.daypart.find(x => x.code === r.key);
    r.range = d?.range ?? '';
    r.hours = d?.hours ?? (r.kind === 'total' ? totalHours : 0);
    r.perHour = r.hours && days ? r.net / (r.hours * days) : null;
    r.pctOpen = r.hours ? r.hours / totalHours : null;
  });
  return { rows, days };
}

/** Thứ × giờ vào: giá trị ô = Net TRUNG BÌNH/NGÀY của thứ đó (Σ Net ÷ số ngày thứ đó có dữ liệu). */
export function heatGrid(B: M3Bundle, q: Q) {
  const ok = sel(q);
  const daysByDow = Array(7).fill(0);
  dataDays(B, q).forEach(d => daysByDow[d.dow]++);
  const sumCell = Array.from({ length: 7 }, () => new Map<number, { net: number; tc: number }>());
  const hours = new Set<number>();
  let sumNet = 0, sumTc = 0;
  for (const [m, s, seg, dow, hour, net, tc] of B.heat) {
    if (!ok(m, s) || !segOk(q, seg)) continue;
    const h = hour < 6 ? -1 : hour;                 // 0–5h gộp một cột "0–5h"
    hours.add(h);
    const o = sumCell[dow].get(h) ?? { net: 0, tc: 0 };
    o.net += net; o.tc += tc; sumCell[dow].set(h, o);
    sumNet += net; sumTc += tc;
  }
  const cols = [...hours].filter(h => h >= 0).sort((a, b) => a - b);
  if (hours.has(-1)) cols.push(-1);
  const totalDays = daysByDow.reduce((a, v) => a + v, 0);
  const avg = (v: number, d: number) => (d ? v / d : null);
  const grid = sumCell.map((row, dow) => cols.map(h => {
    const c = row.get(h);
    return { net: c?.net ?? 0, tc: c?.tc ?? 0, avg: c ? avg(c.net, daysByDow[dow]) : null };
  }));
  const rowTotal = sumCell.map((row, dow) => {
    let n = 0; row.forEach(c => { n += c.net; });
    return { net: n, avg: avg(n, daysByDow[dow]), days: daysByDow[dow] };
  });
  const colTotal = cols.map((h, i) => {
    const n = grid.reduce((a, r) => a + r[i].net, 0);
    return { net: n, avg: avg(n, totalDays) };
  });
  return { cols, grid, rowTotal, colTotal, daysByDow, totalDays, sumNet, sumTc, grandAvg: avg(sumNet, totalDays) };
}

/* ───────────────────────── Thời gian ngồi ───────────────────────── */
export interface DwellStat { n: number; mean: number | null; median: number | null; over: number; invalid: number }
function histMerge(into: Map<number, number>, hist: string) {
  if (!hist) return;
  for (const kv of hist.split(',')) {
    const [k, v] = kv.split(':').map(Number);
    into.set(k, (into.get(k) ?? 0) + v);
  }
}
function histMedian(h: Map<number, number>, n: number): number | null {
  if (!n) return null;
  const keys = [...h.keys()].sort((a, b) => a - b);
  const at = (i: number) => { let c = 0; for (const k of keys) { c += h.get(k)!; if (c > i) return k; } return keys[keys.length - 1]; };
  return n % 2 ? at((n - 1) / 2) : (at(n / 2 - 1) + at(n / 2)) / 2;
}
export function dwellStats(B: M3Bundle, q: Q): { chain: DwellStat; byStore: (DwellStat & { store: string })[] } {
  const ok = sel(q);
  const per = new Map<string, { n: number; sum: number; over: number; invalid: number; h: Map<number, number> }>();
  for (const [m, s, seg, n, sum, over, invalid, hist] of B.dwell) {
    if (!ok(m, s) || !segOk(q, seg)) continue;
    const o = per.get(s) ?? { n: 0, sum: 0, over: 0, invalid: 0, h: new Map() };
    o.n += n; o.sum += sum; o.over += over; o.invalid += invalid; histMerge(o.h, hist);
    per.set(s, o);
  }
  const all = { n: 0, sum: 0, over: 0, invalid: 0, h: new Map<number, number>() };
  const byStore = [...per.entries()].map(([store, o]) => {
    all.n += o.n; all.sum += o.sum; all.over += o.over; all.invalid += o.invalid;
    o.h.forEach((v, k) => all.h.set(k, (all.h.get(k) ?? 0) + v));
    return { store, n: o.n, mean: div(o.sum, o.n), median: histMedian(o.h, o.n), over: o.over, invalid: o.invalid };
  }).sort((a, b) => (b.mean ?? 0) - (a.mean ?? 0));
  return { chain: { n: all.n, mean: div(all.sum, all.n), median: histMedian(all.h, all.n), over: all.over, invalid: all.invalid }, byStore };
}

/* ───────────────────────── Boxplot (phân bố) ───────────────────────── */
/**
 * Hộp = Q1–Q3, vạch giữa = trung vị, râu = P10–P90 (không dùng 1,5×IQR vì dữ liệu lệch phải mạnh),
 * min/max chỉ ghi trong tooltip. Phân vị nội suy tuyến tính giữa hai hạng kề (cùng cách tính
 * với `histMedian`: p = 0,5 ra đúng trung vị của khối Thời gian ngồi).
 */
export interface BoxStat { n: number; min: number | null; p10: number | null; q1: number | null; median: number | null; q3: number | null; p90: number | null; max: number | null; mean: number | null }
const emptyBox = (n = 0): BoxStat => ({ n, min: null, p10: null, q1: null, median: null, q3: null, p90: null, max: null, mean: null });
function boxFrom(n: number, at: (i: number) => number, sum: number): BoxStat {
  if (!n) return emptyBox();
  const qt = (p: number) => { const pos = p * (n - 1), lo = Math.floor(pos), hi = Math.ceil(pos); const a = at(lo); return a + (at(hi) - a) * (pos - lo); };
  return { n, min: at(0), p10: qt(0.1), q1: qt(0.25), median: qt(0.5), q3: qt(0.75), p90: qt(0.9), max: at(n - 1), mean: sum / n };
}
function histBox(h: Map<number, number>): BoxStat {
  const keys = [...h.keys()].sort((a, b) => a - b);
  let n = 0, sum = 0; for (const k of keys) { n += h.get(k)!; sum += k * h.get(k)!; }
  const at = (i: number) => { let c = 0; for (const k of keys) { c += h.get(k)!; if (c > i) return k; } return keys[keys.length - 1]; };
  return boxFrom(n, at, sum);
}
/** Phân vị của một mảng số (tự sắp xếp). */
export function arrayBox(v: number[]): BoxStat {
  const s = [...v].sort((a, b) => a - b);
  return boxFrom(s.length, i => s[i], s.reduce((a, x) => a + x, 0));
}

/**
 * Phân bố thời gian ngồi (phút) — cùng tập HĐ với `dwellStats` (kênh Tại chỗ, đã loại > max_min).
 * by = 'store' → mỗi cửa hàng một hộp; 'month' → mỗi tháng một hộp (khi lọc 1 cửa hàng).
 */
export function dwellBox(B: M3Bundle, q: Q, by: 'store' | 'month' = 'store'): { chain: BoxStat; groups: (BoxStat & { key: string })[] } {
  const ok = sel(q), per = new Map<string, Map<number, number>>(), all = new Map<number, number>();
  for (const [m, s, seg, , , , , hist] of B.dwell) {
    if (!ok(m, s) || !segOk(q, seg)) continue;
    const k = by === 'store' ? s : m;
    const h = per.get(k) ?? new Map<number, number>();
    histMerge(h, hist); histMerge(all, hist); per.set(k, h);
  }
  const groups = [...per.entries()].map(([key, h]) => ({ key, ...histBox(h) }));
  if (by === 'store') groups.sort((a, b) => (b.median ?? 0) - (a.median ?? 0));
  else groups.sort((a, b) => a.key.localeCompare(b.key));
  return { chain: histBox(all), groups };
}

/** Dòng doanh thu ngày (nguồn M1: daily.json → rows / party). */
export interface DayRow { date: string; store: string; net: number; tc?: number; guest?: number }
/**
 * Net/ngày của phạm vi lọc theo thứ trong tuần (0 = Thứ 2 … 6 = CN).
 * Mỗi điểm = Σ Net các cửa hàng đang chọn trong một ngày có dữ liệu (nguồn M1 doanh thu ngày).
 * Phân khúc: Tất cả = rows · Khách tiệc = party · Khách lẻ = rows − party (đúng định nghĩa M1).
 * Khách tiệc: chỉ lấy NGÀY CÓ HĐ tiệc (đa số ngày = 0 sẽ ép hộp về 0, không đọc được);
 * số ngày không có tiệc trả riêng ở `zeroDays`.
 */
export function dailyNetByDow(rows: DayRow[], party: DayRow[], q: Q): { all: BoxStat; byDow: (BoxStat & { dow: number })[]; days: number; zeroDays: number } {
  const ms = new Set(q.months), st = new Set(q.stores);
  const inQ = (r: DayRow) => st.has(r.store) && ms.has(r.date.slice(0, 7));
  const tot = new Map<string, number>(), pty = new Map<string, number>();
  for (const r of rows) if (inQ(r)) tot.set(r.date, (tot.get(r.date) ?? 0) + r.net);
  for (const r of party) if (inQ(r)) pty.set(r.date, (pty.get(r.date) ?? 0) + r.net);
  const seg = q.seg ?? 'ALL';
  const vals = Array.from({ length: 7 }, () => [] as number[]), every: number[] = [];
  let zeroDays = 0;
  for (const [date, net] of tot) {
    const p = pty.get(date) ?? 0;
    if (seg === 'party' && !p) { zeroDays++; continue; }
    const v = seg === 'party' ? p : seg === 'solo' ? net - p : net;
    const [y, m, d] = date.split('-').map(Number);
    const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
    vals[dow].push(v); every.push(v);
  }
  return { all: arrayBox(every), byDow: vals.map((v, dow) => ({ dow, ...arrayBox(v) })), days: every.length, zeroDays };
}

/* ───────────────────────── Net / bàn / ngày ───────────────────────── */
/** Net tại chỗ ÷ Σ(số bàn × số ngày có dữ liệu) của từng cửa hàng × tháng. */
export function netPerTableDay(B: M3Bundle, q: Q, store?: string) {
  const ok = sel(q);
  const net = new Map<string, number>();
  for (const [m, s, seg, svc, , , v] of B.channel) {
    if (!ok(m, s) || !segOk(q, seg) || svc !== 'TAI_CHO' || (store && s !== store)) continue;
    net.set(`${m}|${s}`, (net.get(`${m}|${s}`) ?? 0) + v);
  }
  let n = 0, td = 0, tablesMax = new Map<string, number>();
  for (const [m, s, tables, days] of B.cap) {
    if (!ok(m, s) || (store && s !== store)) continue;
    n += net.get(`${m}|${s}`) ?? 0;
    td += tables * days;
    tablesMax.set(s, Math.max(tablesMax.get(s) ?? 0, tables));
  }
  return { net: n, tableDays: td, value: td ? n / td : null, tables: [...tablesMax.values()].reduce((a, v) => a + v, 0) };
}

/* ───────────────────────── Khu vực bàn · tài khoản thu ngân ───────────────────────── */
export interface NamedRow extends Row { store: string }
function topN(detail: NamedRow[], n: number): NamedRow[] {
  const sorted = [...detail].sort((a, b) => b.net - a.net);
  if (sorted.length <= n) return sorted;
  const rest = sorted.slice(n), o = zero();
  rest.forEach(r => add(o, r.net, r.tc, r.guest));
  return [...sorted.slice(0, n), { ...mkRow('OTHER', `Khác (${rest.length} dòng)`, o, 'other'), store: '' }];
}
/** Khu vực bàn — CHỈ kênh Tại chỗ. Σ mọi khu vực (gồm Khác) = Net tại chỗ của kỳ. */
export function zoneRows(B: M3Bundle, q: Q, n = 12): NamedRow[] {
  const ok = sel(q), map = new Map<string, NamedRow>();
  for (const [m, s, svc, zone, net, tc] of B.zone) {
    if (!ok(m, s) || svc !== 'TAI_CHO') continue;
    const k = `${s}|${zone.toLocaleUpperCase('vi')}`;
    const o = map.get(k) ?? { ...mkRow(k, zone, zero()), store: s };
    o.net += net; o.tc += tc; map.set(k, o);
  }
  const rows = topN([...map.values()], n);
  const tot = zero(); rows.forEach(r => add(tot, r.net, r.tc));
  const all = [...rows, { ...mkRow('TOTAL', 'TỔNG (Net tại chỗ)', tot, 'total'), store: '' }];
  finish(all, tot.net);
  return all;
}
/** Doanh thu theo tài khoản thu ngân POS. Khoá = cửa hàng × tài khoản. Σ (gồm Khác + đối soát) = Net M1. */
export function staffRows(B: M3Bundle, q: Q, n = 12): NamedRow[] {
  const ok = sel(q), map = new Map<string, NamedRow>();
  for (const [m, s, staff, net, tc, guest] of B.staff) {
    if (!ok(m, s)) continue;
    const k = `${s}|${staff}`;
    const o = map.get(k) ?? { ...mkRow(k, staff, zero()), store: s };
    o.net += net; o.tc += tc; o.guest += guest; map.set(k, o);
  }
  const rows: NamedRow[] = topN([...map.values()], n);
  const adj = adjTotals(B, { ...q, seg: 'ALL' });
  if (adj.net || adj.tc) rows.push({ ...mkRow('ADJ', ADJ_LABEL, adj, 'adj'), store: '' });
  const tot = zero(); rows.forEach(r => add(tot, r.net, r.tc, r.guest));
  rows.push({ ...mkRow('TOTAL', 'TỔNG', tot, 'total'), store: '' });
  finish(rows, tot.net);
  return rows;
}

/* ───────────────────────── KPI + kỳ so sánh ───────────────────────── */
/** Kỳ liền trước cùng số tháng. Không đủ dữ liệu → []. */
export function prevMonths(all: string[], months: string[]): string[] {
  const i = all.indexOf(months[0]), n = months.length;
  return i >= 0 && i - n >= 0 ? all.slice(i - n, i) : [];
}
export interface Kpi { net: number; tc: number; guest: number; aov: number | null; ta: number | null; days: number; netDay: number | null; tcDay: number | null }
export function kpi(sm: StoreMonthRow[], q: Q, cov: Coverage): Kpi {
  const t = m1Totals(sm, q);
  const days = q.months.reduce((a, m) => a + (cov[m]?.days_data || cov[m]?.days_month || 0), 0);
  return { ...t, aov: div(t.net, t.tc), ta: div(t.net, t.guest), days, netDay: div(t.net, days), tcDay: div(t.tc, days) };
}
/** Δ so kỳ trước: kỳ nào có tháng chưa trọn → so BÌNH QUÂN/NGÀY (cờ perDay). AOV/TA là tỷ số, so thẳng. */
export function kpiDelta(cur: Kpi, prev: Kpi | null, perDay: boolean) {
  const d = (a: number | null, b: number | null) => (a != null && b ? (a - b) / Math.abs(b) : null);
  if (!prev) return { net: null, tc: null, aov: null, ta: null };
  return {
    net: perDay ? d(cur.netDay, prev.netDay) : d(cur.net, prev.net),
    tc: perDay ? d(cur.tcDay, prev.tcDay) : d(cur.tc, prev.tc),
    aov: d(cur.aov, prev.aov),
    ta: d(cur.ta, prev.ta),
  };
}

/* ───────────────────────── So sánh cửa hàng ───────────────────────── */
export interface StoreCmpRow {
  key: string; label: string; group: string; kind: 'store' | 'group' | 'total';
  net: number; share: number | null; tc: number; aov: number | null; ta: number | null;
  netTableDay: number | null; cashPct: number | null; delta: number | null;
}
/** Hàng = cửa hàng đã chọn, nhóm theo brand (CH ngoài 7 CH chính → nhóm "Khác"), có dòng cộng nhóm + TỔNG.
 *  Net · TC · Guest lấy từ store_month (chuẩn M1). Δ = bình quân/ngày vs kỳ trước cùng độ dài. */
export function storeCompare(B: M3Bundle, sm: StoreMonthRow[], stores: Record<string, StoreInfo>, q: Q,
                             prev: string[], cov: Coverage, mainTiers = ['core', 'flagship']): StoreCmpRow[] {
  const groupOf = (s: string) => (mainTiers.includes(stores[s]?.tier) ? stores[s]?.brand : 'Khác');
  const cash = new Map(cashShare(B, q).rows.map(r => [r.store, r]));
  const days = (ms: string[]) => ms.reduce((a, m) => a + (cov[m]?.days_data || cov[m]?.days_month || 0), 0);
  const dCur = days(q.months), dPrev = days(prev);
  const one = (list: string[]) => {
    const t = m1Totals(sm, { months: q.months, stores: list });
    const p = prev.length ? m1Totals(sm, { months: prev, stores: list }) : null;
    let c = 0, a = 0;
    list.forEach(s => { const x = cash.get(s); if (x) { c += x.cash; a += x.all; } });
    const npt = (() => {
      let n = 0, td = 0;
      list.forEach(s => { const r = netPerTableDay(B, { ...q, seg: 'ALL' }, s); n += r.net; td += r.tableDays; });
      return td ? n / td : null;
    })();
    const cur = dCur ? t.net / dCur : null, pv = p && dPrev ? p.net / dPrev : null;
    return { t, aov: div(t.net, t.tc), ta: div(t.net, t.guest), netTableDay: npt, cashPct: div(c, a),
             delta: cur != null && pv ? (cur - pv) / Math.abs(pv) : null };
  };
  const tot = m1Totals(sm, q).net;
  const groups = [...new Set(q.stores.map(groupOf))].sort((a, b) => (a === 'Khác' ? 1 : b === 'Khác' ? -1 : a.localeCompare(b)));
  const out: StoreCmpRow[] = [];
  for (const g of groups) {
    const list = q.stores.filter(s => groupOf(s) === g);
    for (const s of list) {
      const r = one([s]);
      out.push({ key: s, label: stores[s]?.name ?? s, group: g, kind: 'store', net: r.t.net, share: div(r.t.net, tot), tc: r.t.tc,
                 aov: r.aov, ta: r.ta, netTableDay: r.netTableDay, cashPct: r.cashPct, delta: r.delta });
    }
    const r = one(list);
    out.push({ key: `G|${g}`, label: g === 'Khác' ? 'Cộng nhóm Khác' : `Cộng ${g}`, group: g, kind: 'group', net: r.t.net, share: div(r.t.net, tot),
               tc: r.t.tc, aov: r.aov, ta: r.ta, netTableDay: r.netTableDay, cashPct: r.cashPct, delta: r.delta });
  }
  const r = one(q.stores);
  out.push({ key: 'TOTAL', label: 'TỔNG', group: '', kind: 'total', net: r.t.net, share: div(r.t.net, tot), tc: r.t.tc,
             aov: r.aov, ta: r.ta, netTableDay: r.netTableDay, cashPct: r.cashPct, delta: r.delta });
  return out;
}
