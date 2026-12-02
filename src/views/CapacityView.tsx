import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react';
import { useFilters, storeScopeLabel } from '../context/FilterContext';
import { HUB_DATA, ALL_STORES } from '../data';
import { CAPACITY } from '../data/capacity';
import { DAILY, DAILY_PARTY } from '../data/daily';
import { Card } from '../components/common/Card';
import { DeltaText } from '../components/common/DeltaText';
import { EChartWrapper } from '../components/charts/EChartWrapper';
import type { EChartsOption } from 'echarts';
import * as echarts from 'echarts/core';
import { BoxplotChart } from 'echarts/charts';

// Boxplot chỉ M3 dùng → đăng ký tại đây (echarts/core là một thể hiện dùng chung) thay vì sửa
// danh sách trong src/components/charts/EChartWrapper.tsx (code hệ thống, QT1.2). Gói chỉ vào chunk M3.
echarts.use([BoxplotChart]);
import {
  M3Bundle, Q, Seg, Row, adjTotals, channelRows, sourceRows, channelByMonth,
  payRows, cashShare, netRealized, daypartRows, heatGrid, dwellStats, netPerTableDay, zoneRows,
  dwellBox, dailyNetByDow, BoxStat,
  kpi, kpiDelta, prevMonths, storeCompare, StoreCmpRow, PayGroupRow, FeeRow, NamedRow,
} from './capacity/m3Model';
import { fmtNum, fmtPct, fmtTr, fmtK, fmtVND, fmtDelta, fmtMonth, DASH } from './capacity/fmt';

/* ════════════════════════════════════════════════════════════════════
   M3 · CÔNG SUẤT & KÊNH BÁN — bản cho Tài chính (27/11/2026)
   Mọi khối dùng chung bộ lọc Hub (phạm vi · brand · từ → đến). Phép tính ở
   ./capacity/m3Model.ts (hàm thuần — script scripts/test-m3.mjs chạy đúng hàm đó).
   ════════════════════════════════════════════════════════════════════ */

const B = (CAPACITY as unknown as { m3?: M3Bundle }).m3 ?? null;
const PAL = ['#C5A059', '#82846C', '#AE8966', '#C28B4B', '#6E6C65', '#B07A2B', '#9E9B93', '#D6D3CA'];
const storeName = (s: string) => HUB_DATA.stores[s]?.name ?? s;

/* ───────────── thang màu heatmap Thứ × Giờ vào (đậm rõ theo mật độ, đạt tương phản cả sáng/tối) ───────────── */
type RGB = [number, number, number];
const HEAT_STOPS_DARK: [number, RGB][] = [
  [0.0, [52, 39, 22]],     // thấp: nâu trầm ấm
  [0.25, [112, 70, 20]],   // trung bình thấp: đồng đậm
  [0.5, [172, 102, 18]],   // trung bình: hổ phách đậm
  [0.75, [208, 76, 16]],   // cao: cam cháy đậm
  [1.0, [185, 28, 28]],    // đỉnh: đỏ sẫm nổi bật
];
const HEAT_STOPS_LIGHT: [number, RGB][] = [
  [0.0, [254, 243, 199]],  // thấp: vàng kem ấm
  [0.25, [252, 211, 77]],  // trung bình thấp: vàng nghệ
  [0.5, [245, 158, 11]],   // trung bình: hổ phách rực
  [0.75, [217, 79, 14]],   // cao: cam cháy đậm
  [1.0, [153, 27, 27]],    // đỉnh: đỏ sẫm
];
function lerpRgb(stops: [number, RGB][], t: number): RGB {
  const x = Math.max(0, Math.min(1, t));
  for (let i = 1; i < stops.length; i++) {
    const [p0, c0] = stops[i - 1], [p1, c1] = stops[i];
    if (x <= p1) {
      const u = (x - p0) / (p1 - p0 || 1);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * u),
        Math.round(c0[1] + (c1[1] - c0[1]) * u),
        Math.round(c0[2] + (c1[2] - c0[2]) * u),
      ];
    }
  }
  return stops[stops.length - 1][1];
}
function relLuminance([r, g, b]: RGB): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
const stopsGradient = (stops: [number, RGB][]) =>
  `linear-gradient(90deg, ${stops.map(([p, c]) => `rgb(${c[0]},${c[1]},${c[2]}) ${Math.round(p * 100)}%`).join(', ')})`;

/* ───────────── bảng dùng chung trong trang: TỔNG · dòng đối soát ───────────── */
interface Col<T> { key: string; header: string; align?: 'left' | 'right'; render: (r: T) => React.ReactNode }
const kindCls = (k?: string) =>
  k === 'total' ? 'border-t-2 border-brand-gold/50 font-bold text-brand-text bg-brand-gold/5'
    : k === 'group' ? 'font-semibold text-brand-text bg-brand-dark/40'
    : k === 'adj' ? 'italic text-brand-muted'
    : k === 'other' ? 'text-brand-muted' : 'text-brand-text';

function Tbl<T extends { key: string }>({ cols, rows, expandable }: {
  cols: Col<T>[]; rows: T[]; expandable?: boolean;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const kids = (r: T): T[] => ((r as any).children ?? []) as T[];
  const kindOf = (r: T): string | undefined => (r as any).kind;
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full text-[11px] sm:text-xs">
        <thead>
          <tr className="border-b border-brand-border text-[10px] uppercase tracking-wide text-brand-muted">
            {cols.map(c => <th key={c.key} className={`px-2 py-1.5 font-semibold ${c.align === 'right' ? 'text-right' : 'text-left'}`}>{c.header}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(r => (
            <React.Fragment key={r.key}>
              <tr className={`border-b border-brand-border/50 ${kindCls(kindOf(r))}`}>
                {cols.map((c, i) => (
                  <td key={c.key} className={`px-2 py-1.5 ${c.align === 'right' ? 'text-right font-mono tabular-nums' : ''}`}>
                    {i === 0 && expandable && kids(r).length > 0 ? (
                      <button className="inline-flex items-center gap-1" onClick={() => setOpen(o => ({ ...o, [r.key]: !o[r.key] }))}>
                        {open[r.key] ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}{c.render(r)}
                      </button>
                    ) : c.render(r)}
                  </td>
                ))}
              </tr>
              {expandable && open[r.key] && kids(r).map(ch => (
                <tr key={ch.key} className="border-b border-brand-border/30 text-brand-muted">
                  {cols.map((c, i) => (
                    <td key={c.key} className={`px-2 py-1 ${i === 0 ? 'pl-7' : ''} ${c.align === 'right' ? 'text-right font-mono tabular-nums' : ''}`}>{c.render(ch)}</td>
                  ))}
                </tr>
              ))}
            </React.Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Kpi: React.FC<{ label: string; formula: string; value: string; delta?: number | null; deltaLabel?: string; warn?: boolean; foot?: React.ReactNode }> =
  ({ label, formula, value, delta, deltaLabel, warn, foot }) => (
    <div className="glass-panel rounded-xl p-3 sm:p-4 print:break-inside-avoid">
      <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-brand-muted">{label}</div>
      <div className="mt-0.5 font-mono text-[9px] sm:text-[10px] text-brand-faint">{formula}</div>
      <div className="my-2 text-lg sm:text-2xl font-extrabold tracking-tight text-brand-text font-display">{value}</div>
      <div className="flex flex-wrap items-center gap-1 text-[10px] sm:text-[11px]">
        {delta !== undefined && <DeltaText change={delta} text={fmtDelta(delta)} label={deltaLabel} />}
        {warn && <span className="inline-flex items-center gap-0.5 text-status-warning" title="Kỳ có tháng chưa trọn — so theo bình quân/ngày"><AlertTriangle className="h-3 w-3" />bình quân/ngày</span>}
      </div>
      {foot && <div className="mt-1 text-[10px] text-brand-faint">{foot}</div>}
    </div>
  );

/** Chú giải cách đọc boxplot — dùng chung 2 khối phân bố. */
const BoxLegend: React.FC<{ refText?: string }> = ({ refText }) => (
  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-brand-faint">
    <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-4 rounded-sm border border-[#9A7A3A] bg-[rgba(197,160,89,0.30)]" />Hộp = Q1–Q3 (50% ở giữa)</span>
    <span>Vạch trong hộp = trung vị (số in đậm)</span>
    <span>Râu = P10–P90</span>
    <span>◆ = trung bình</span>
    {refText && <span className="inline-flex items-center gap-1"><span className="inline-block w-4 border-t-2 border-dashed border-[#B45309] dark:border-[#F59E0B]" />{refText}</span>}
  </div>
);

const SegToggle: React.FC<{ seg: Seg; set: (s: Seg) => void; min: number }> = ({ seg, set, min }) => (
  <div className="inline-flex rounded-lg border border-brand-border p-0.5 text-[11px] print:hidden">
    {([['ALL', 'Tất cả'], ['solo', 'Khách lẻ'], ['party', `Khách tiệc (≥${min} khách)`]] as [Seg, string][]).map(([k, l]) => (
      <button key={k} onClick={() => set(k)}
        className={`rounded-md px-2.5 py-1 font-semibold ${seg === k ? 'bg-brand-gold/15 text-brand-gold' : 'text-brand-muted hover:text-brand-text'}`}>{l}</button>
    ))}
  </div>
);

export const CapacityView: React.FC = () => {
  const { filters, selectedMonths, inScope, theme } = useFilters();
  const [seg, setSeg] = useState<Seg>('ALL');

  const stores = useMemo(() => ALL_STORES.filter(inScope), [filters.stores]);
  const q: Q = useMemo(() => ({ months: selectedMonths, stores, seg: 'ALL' }), [selectedMonths, stores]);
  const qSeg: Q = useMemo(() => ({ ...q, seg }), [q, seg]);
  const cov = HUB_DATA.coverage as any;
  const sm = HUB_DATA.store_month;
  const allMonths = HUB_DATA.meta.months;
  const prev = useMemo(() => prevMonths(allMonths, selectedMonths), [allMonths, selectedMonths]);
  const partial = [...selectedMonths, ...prev].some(m => cov[m]?.partial);
  const periodLabel = selectedMonths.length > 1 ? `${fmtMonth(selectedMonths[0])} → ${fmtMonth(selectedMonths[selectedMonths.length - 1])}` : selectedMonths[0] ? fmtMonth(selectedMonths[0]) : DASH;
  const prevLabel = prev.length ? (prev.length > 1 ? `${fmtMonth(prev[0])} → ${fmtMonth(prev[prev.length - 1])}` : fmtMonth(prev[0])) : null;
  // Nhãn phạm vi dùng CHUNG với thanh lọc Hub (storeScopeLabel) — một cách gọi tên cho mọi nơi.
  const scopeLabel = storeScopeLabel(stores);
  const viewing = `Đang xem: ${scopeLabel} · ${periodLabel}`;

  if (!B) {
    return <div className="p-6 text-xs text-brand-muted">Chưa có gói số liệu M3 (capacity.json → m3). Chạy <code>python tools/build_month.py --all --parts=pos</code> rồi <code>npm run build:data</code>.</div>;
  }

  /* ── dữ liệu các khối ── */
  const adj = adjTotals(B, q);
  const chRows = channelRows(B, q);
  const pRows = payRows(B, q);

  /* ── KPI ── */
  const cur = kpi(sm, q, cov);
  const pv = prev.length ? kpi(sm, { ...q, months: prev }, cov) : null;
  const dK = kpiDelta(cur, pv, partial);
  const dLabel = prevLabel ? `vs ${prevLabel}${partial ? ' (/ngày)' : ''}` : 'không có kỳ trước cùng độ dài';
  const nptAll = netPerTableDay(B, q);
  const nptPrev = prev.length ? netPerTableDay(B, { ...q, months: prev }) : null;
  const nptDelta = nptAll.value != null && nptPrev?.value ? (nptAll.value - nptPrev.value) / nptPrev.value : null;

  /* ── Kênh ── */
  const cbm = channelByMonth(B, q, cov);
  const srcRows = sourceRows(B, q);
  const fees = netRealized(B, q);

  /* ── Thanh toán ── */
  const single = stores.length === 1;
  const cash = cashShare(B, q);
  const cashByMonth = single ? selectedMonths.map(m => ({ key: m, label: fmtMonth(m), pct: cashShare(B, { ...q, months: [m] }).avg })) : [];

  /* ── Khung giờ & công suất bàn (chịu nút gạt phân khúc) ── */
  const dpSeg = daypartRows(B, qSeg);
  /* So sánh khung giờ với kỳ trước (QT2.3) — theo BÌNH QUÂN/NGÀY vì hai kỳ khác số ngày.
     Có kỳ liền trước cùng độ dài → so cả kỳ; không có → so tháng cuối kỳ với tháng liền trước; không có cả hai → "—". */
  const lastM = selectedMonths[selectedMonths.length - 1];
  const lastIdx = lastM ? allMonths.indexOf(lastM) : -1;
  const dpCmp = prev.length
    ? { cur: dpSeg, prev: daypartRows(B, { ...qSeg, months: prev }), label: `vs ${prevLabel}`, curName: periodLabel, prevName: prevLabel as string }
    : lastIdx > 0
      ? { cur: daypartRows(B, { ...qSeg, months: [lastM] }), prev: daypartRows(B, { ...qSeg, months: [allMonths[lastIdx - 1]] }),
          label: `${fmtMonth(lastM)} vs ${fmtMonth(allMonths[lastIdx - 1])}`, curName: fmtMonth(lastM), prevName: fmtMonth(allMonths[lastIdx - 1]) }
      : null;
  const dpNoCmpReason = 'không có tháng liền trước trong dữ liệu';
  const perDay = (r: { net: number; tc: number } | undefined, days: number) =>
    r && days ? { net: r.net / days, tc: r.tc / days, aov: r.tc ? r.net / r.tc : null } : null;
  const dpDelta = (key: string) => {
    if (!dpCmp) return null;
    const c = perDay(dpCmp.cur.rows.find(r => r.key === key), dpCmp.cur.days);
    const p = perDay(dpCmp.prev.rows.find(r => r.key === key), dpCmp.prev.days);
    const d = (a: number | null | undefined, b: number | null | undefined) => (a != null && b ? (a - b) / Math.abs(b) : null);
    return { cur: c, prev: p, net: d(c?.net, p?.net), tc: d(c?.tc, p?.tc), aov: d(c?.aov, p?.aov) };
  };
  const heat = heatGrid(B, qSeg);
  const dwell = dwellStats(B, qSeg);
  const nptSeg = netPerTableDay(B, qSeg);
  const segLabel = seg === 'ALL' ? 'Tất cả khách' : seg === 'solo' ? 'Khách lẻ' : `Khách tiệc (≥${B.cfg.guest_party_min} khách/HĐ)`;
  const zRows = zoneRows(B, q, 14);
  const dwellByMonth = single ? selectedMonths.map(m => ({ m, d: dwellStats(B, { ...qSeg, months: [m] }).chain, npt: netPerTableDay(B, { ...qSeg, months: [m] }).value })) : [];
  /* Boxplot: phân bố thời gian ngồi (theo CH, 1 CH → theo tháng) · Net/ngày theo thứ (nguồn M1 doanh thu ngày) */
  const dwBox = dwellBox(B, qSeg, single ? 'month' : 'store');
  const dowBox = dailyNetByDow(DAILY, DAILY_PARTY, qSeg);

  /* ── So sánh cửa hàng ── */
  const cmp = stores.length > 1 ? storeCompare(B, sm, HUB_DATA.stores as any, q, prev, cov) : [];

  /* ═════════ cột bảng ═════════ */
  const netH = 'Net (tr đ)';
  const rowCols: Col<Row>[] = [
    { key: 'label', header: 'Kênh', render: r => r.label },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net) },
    { key: 'share', header: '% Net', align: 'right', render: r => fmtPct(r.share) },
    { key: 'tc', header: 'TC (HĐ)', align: 'right', render: r => fmtNum(r.tc) },
    { key: 'aov', header: 'AOV (nghìn đ)', align: 'right', render: r => fmtK(r.aov) },
  ];
  const payCols: Col<PayGroupRow>[] = [
    { key: 'label', header: 'Nhóm phương thức', render: r => r.label },
    ...(rowCols.slice(1) as unknown as Col<PayGroupRow>[]),
  ];
  const srcCols: Col<Row>[] = [{ ...rowCols[0], header: 'Nguồn khách' }, ...rowCols.slice(1)];
  const feeCols: Col<FeeRow & { kind?: string }>[] = [
    { key: 'basis', header: 'Trục', render: r => r.basis },
    { key: 'label', header: 'Kênh / Nhóm TT', render: r => <span title={r.note}>{r.label}</span> },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net) },
    { key: 'fee', header: 'Phí (tr đ)', align: 'right', render: r => fmtTr(r.fee) },
    { key: 'realized', header: 'Net thực thu (tr đ)', align: 'right', render: r => fmtTr(r.realized) },
    { key: 'pct', header: '% phí', align: 'right', render: r => fmtPct(r.pct) },
  ];
  /** Ô bảng khung giờ: giá trị kỳ đang xem + dòng Δ bình quân/ngày so kỳ trước (DeltaText, QT2.4). */
  const withDelta = (value: React.ReactNode, r: (typeof dpSeg.rows)[0], k: 'net' | 'tc' | 'aov') => {
    if (r.kind === 'adj') return value;
    const d = dpDelta(r.key);
    return (
      <div className="flex flex-col items-end leading-tight">
        <span>{value}</span>
        <DeltaText change={d ? d[k] : null} label={dpCmp ? dpCmp.label : dpNoCmpReason}
          text={d && d[k] != null ? fmtDelta(d[k]) : undefined} className="font-sans text-[10px]" iconClassName="h-2.5 w-2.5" />
      </div>
    );
  };
  const dpCols: Col<(typeof dpSeg.rows)[0]>[] = [
    { key: 'label', header: 'Khung giờ', render: r => <span>{r.label}{r.range && <span className="ml-1.5 font-mono text-[10px] text-brand-faint">{r.range}</span>}</span> },
    { key: 'hours', header: 'Số giờ', align: 'right', render: r => (r.hours ? fmtNum(r.hours) : DASH) },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net) },
    { key: 'netDay', header: 'Net/ngày (tr đ)', align: 'right', render: r => withDelta(fmtTr(dpSeg.days ? r.net / dpSeg.days : null, 2), r, 'net') },
    { key: 'share', header: '% Net', align: 'right', render: r => fmtPct(r.share) },
    { key: 'tc', header: 'TC (HĐ)', align: 'right', render: r => withDelta(fmtNum(r.tc), r, 'tc') },
    { key: 'aov', header: 'AOV (nghìn đ)', align: 'right', render: r => withDelta(fmtK(r.aov), r, 'aov') },
    { key: 'perHour', header: 'Net/giờ (tr đ)', align: 'right', render: r => fmtTr(r.perHour, 2) },
    { key: 'pctOpen', header: '% thời gian mở cửa', align: 'right', render: r => fmtPct(r.pctOpen) },
  ];
  const cmpCols: Col<StoreCmpRow>[] = [
    { key: 'label', header: 'Cửa hàng', render: r => r.label },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net) },
    { key: 'share', header: '% Net', align: 'right', render: r => fmtPct(r.share) },
    { key: 'tc', header: 'TC (HĐ)', align: 'right', render: r => fmtNum(r.tc) },
    { key: 'aov', header: 'AOV (nghìn đ)', align: 'right', render: r => fmtK(r.aov) },
    { key: 'ta', header: 'TA (nghìn đ)', align: 'right', render: r => fmtK(r.ta) },
    { key: 'npt', header: 'Net/bàn/ngày (tr đ)', align: 'right', render: r => fmtTr(r.netTableDay, 2) },
    { key: 'cash', header: '% tiền mặt', align: 'right', render: r => fmtPct(r.cashPct) },
  ];
  const zoneCols: Col<NamedRow>[] = [
    { key: 'label', header: 'Khu vực bàn', render: r => <span>{r.label}{r.store && <span className="ml-1.5 text-[10px] text-brand-faint">{storeName(r.store)}</span>}</span> },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net) },
    { key: 'share', header: '% Net tại chỗ', align: 'right', render: r => fmtPct(r.share) },
    { key: 'tc', header: 'TC (HĐ)', align: 'right', render: r => fmtNum(r.tc) },
    { key: 'aov', header: 'AOV (nghìn đ)', align: 'right', render: r => fmtK(r.aov) },
  ];

  /* ═════════ biểu đồ ═════════ */
  const isDark = theme === 'dark';
  const axisLineColor = isDark ? '#2A2A33' : '#D8D4CA';
  const axisLineShown = { show: true, lineStyle: { color: axisLineColor } };
  const gridSplitLine = {
    show: true,
    lineStyle: { color: isDark ? '#2C2C36' : '#E2DED5', type: 'dashed' as const },
  };
  const stackOpt: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      valueFormatter: (v: any) => `${fmtTr(Number(v))} tr đ` },
    legend: { top: 0, textStyle: { fontSize: 10, color: '#9E9B93' } },
    grid: { top: 30, right: 12, bottom: 24, left: 64 },
    xAxis: { type: 'category', data: cbm.months.map(fmtMonth), axisLine: axisLineShown, axisLabel: { fontSize: 10 } },
    yAxis: { type: 'value', name: 'tr đ', nameTextStyle: { fontSize: 10 }, axisLabel: { fontSize: 10, formatter: (v: number) => fmtTr(v, 0) }, splitLine: gridSplitLine },
    series: cbm.lines.filter(l => l.key !== 'ADJ').map((l, i) => ({ name: l.label, type: 'bar', stack: 'net', data: l.by, itemStyle: { color: PAL[i % PAL.length] }, barMaxWidth: 34 })),
  };
  const dpDetail = dpSeg.rows.filter(r => r.kind === 'detail' && r.hours);
  /* Net/ngày từng khung: kỳ đang xem vs kỳ trước — trả lời "khung nào tăng / giảm" (tỷ trọng % Net không trả lời được). */
  const cmpDays = (side: 'cur' | 'prev', key: string) => {
    if (!dpCmp) return null;
    const res = dpCmp[side], r = res.rows.find(x => x.key === key);
    return r && res.days ? r.net / res.days : null;
  };
  const cmpOpt: EChartsOption | null = dpCmp ? {
    tooltip: {
      trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (p: any) => {
        const key = dpDetail[p[0].dataIndex]?.key ?? '';
        const c = cmpDays('cur', key), v = cmpDays('prev', key);
        const d = c != null && v ? (c - v) / Math.abs(v) : null;
        const dTxt = d == null ? `<span style="color:#9E9B93">—</span>`
          : Math.abs(d) < 0.0001 ? `<span style="color:#9E9B93">– 0,0%</span>`
          : `<span style="color:${d > 0 ? '#16A34A' : '#DC2626'};font-weight:700">${d > 0 ? '▲' : '▼'} ${fmtDelta(d)}</span>`;
        return `<b>${p[0].axisValue}</b><br/>${dpCmp.curName}: ${fmtTr(c, 2)} tr đ/ngày<br/>${dpCmp.prevName}: ${fmtTr(v, 2)} tr đ/ngày<br/>${dTxt} <span style="color:#9E9B93">${dpCmp.label}</span>`;
      },
    },
    legend: { top: 0, textStyle: { fontSize: 10, color: '#9E9B93' } },
    grid: { top: 30, right: 12, bottom: 24, left: 48 },
    xAxis: { type: 'category', data: dpDetail.map(r => r.label), axisLine: axisLineShown, axisLabel: { fontSize: 10 } },
    yAxis: { type: 'value', name: 'tr đ/ngày', nameTextStyle: { fontSize: 10 }, axisLabel: { fontSize: 10, formatter: (v: number) => fmtTr(v, 0) }, splitLine: gridSplitLine },
    series: [
      { name: `Net/ngày ${dpCmp.prevName}`, type: 'bar', data: dpDetail.map(r => cmpDays('prev', r.key)), itemStyle: { color: '#6E6C65' }, barMaxWidth: 26 },
      { name: `Net/ngày ${dpCmp.curName}`, type: 'bar', data: dpDetail.map(r => cmpDays('cur', r.key)), itemStyle: { color: '#C5A059' }, barMaxWidth: 26 },
    ],
  } : null;
  const dualOpt: EChartsOption = {
    tooltip: { trigger: 'axis', valueFormatter: (v: any) => fmtPct(Number(v)) },
    legend: { top: 0, textStyle: { fontSize: 10, color: '#9E9B93' } },
    grid: { top: 30, right: 12, bottom: 24, left: 48 },
    xAxis: { type: 'category', data: dpDetail.map(r => r.label), axisLine: axisLineShown, axisLabel: { fontSize: 10 } },
    yAxis: { type: 'value', axisLabel: { fontSize: 10, formatter: (v: number) => fmtPct(v, 0) }, splitLine: gridSplitLine },
    series: [
      { name: '% thời gian mở cửa', type: 'bar', data: dpDetail.map(r => r.pctOpen), itemStyle: { color: '#6E6C65' }, barMaxWidth: 26 },
      { name: '% Net', type: 'bar', data: dpDetail.map(r => r.share), itemStyle: { color: '#C5A059' }, barMaxWidth: 26 },
    ],
  };
  const cashRows = single ? cashByMonth : cash.rows.map(r => ({ key: r.store, label: storeName(r.store), pct: r.pct }));
  const cashOpt: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: any) => fmtPct(Number(v)) },
    grid: { top: 20, right: 48, bottom: 22, left: 12, containLabel: true },
    xAxis: { type: 'value', axisLine: axisLineShown, axisTick: { show: true }, axisLabel: { fontSize: 10, formatter: (v: number) => fmtPct(v, 0) }, splitLine: gridSplitLine },
    yAxis: { type: 'category', inverse: true, data: cashRows.map(r => r.label), axisLine: axisLineShown, axisLabel: { fontSize: 10 } },
    series: [{
      type: 'bar', barMaxWidth: 16, data: cashRows.map(r => r.pct), itemStyle: { color: '#82846C' },
      label: { show: true, position: 'right', fontSize: 10, formatter: (p: any) => fmtPct(p.value) },
      markLine: cash.avg == null ? undefined : {
        silent: true, symbol: 'none', lineStyle: { color: '#C5A059', type: 'dashed' },
        label: { formatter: `TB ${fmtPct(cash.avg)}`, position: 'insideEndTop', fontSize: 9, color: '#C5A059' },
        data: [{ xAxis: cash.avg }],
      },
    }],
  };
  const dwellList = single
    ? dwellByMonth.map(x => ({ key: x.m, label: fmtMonth(x.m), mean: x.d.mean, median: x.d.median, npt: x.npt }))
    : dwell.byStore.map(d => ({ key: d.store, label: storeName(d.store), mean: d.mean, median: d.median, npt: netPerTableDay(B, qSeg, d.store).value }));
  const dwellBarText = isDark ? '#E7E5DF' : '#27272A';
  const dwellLineColor = isDark ? '#F59E0B' : '#B45309';
  const dwellOpt: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (p: any) => { const r = dwellList[p[0].dataIndex]; return `<b>${r.label}</b><br/>Trung bình: ${fmtNum(r.mean, 1)} phút<br/>Trung vị: ${fmtNum(r.median, 1)} phút<br/>Net/bàn/ngày: ${fmtTr(r.npt, 2)} tr đ`; } },
    legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 11, color: isDark ? '#D6D3CA' : '#3F3D38' } },
    grid: { top: 56, right: 44, bottom: 22, left: 12, containLabel: true },
    xAxis: { type: 'value', name: 'phút', nameGap: 8, nameTextStyle: { fontSize: 10 }, axisLine: axisLineShown, axisTick: { show: true }, axisLabel: { fontSize: 10 }, splitLine: gridSplitLine },
    yAxis: { type: 'category', inverse: true, data: dwellList.map(r => r.label), axisLine: axisLineShown, axisLabel: { fontSize: 10.5 } },
    series: [
      {
        name: 'Trung bình', type: 'bar', barMaxWidth: 12, barGap: '20%', barCategoryGap: '28%',
        data: dwellList.map(r => r.mean),
        itemStyle: { color: '#AE8966', borderRadius: [0, 3, 3, 0] },
        label: { show: true, position: 'right', distance: 5, fontSize: 10, fontWeight: 600, color: dwellBarText, formatter: (p: any) => fmtNum(p.value, 1) },
        markLine: dwell.chain.mean == null ? undefined : {
          silent: true, symbol: 'none', z: 10,
          lineStyle: { color: dwellLineColor, width: 2, type: [6, 4] },
          label: {
            formatter: `TB ${fmtNum(dwell.chain.mean, 1)} phút`,
            position: 'start',
            distance: 8,
            fontSize: 11,
            fontWeight: 700,
            color: isDark ? '#FDE68A' : '#78350F',
            backgroundColor: isDark ? '#1A1A1F' : '#FEF3C7',
            borderColor: dwellLineColor,
            borderWidth: 1,
            borderRadius: 4,
            padding: [3, 7],
          },
          data: [{ xAxis: dwell.chain.mean }],
        },
      },
      {
        name: 'Trung vị', type: 'bar', barMaxWidth: 12,
        data: dwellList.map(r => r.median),
        itemStyle: { color: '#6E6C65', borderRadius: [0, 3, 3, 0] },
        label: { show: true, position: 'right', distance: 5, fontSize: 10, fontWeight: 500, color: isDark ? '#A8A59E' : '#52504A', formatter: (p: any) => fmtNum(p.value, 1) },
      },
    ],
  };
  const DOW = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

  /* ── Boxplot dùng chung: hộp Q1–Q3 · vạch = trung vị · râu P10–P90 · ◆ = trung bình ── */
  const boxBorder = isDark ? '#D9B56C' : '#9A7A3A';
  const boxFill = isDark ? 'rgba(197,160,89,0.26)' : 'rgba(197,160,89,0.30)';
  const boxMean = isDark ? '#E7E5DF' : '#27272A';
  const boxRefColor = isDark ? '#F59E0B' : '#B45309';
  const boxTip = (title: string, b: BoxStat, unit: string, f: (v: number | null) => string, nLabel: string) =>
    `<b>${title}</b> <span style="opacity:.7">· ${fmtNum(b.n)} ${nLabel}</span><br/>` +
    `P90: ${f(b.p90)} ${unit}<br/>Q3 (75%): ${f(b.q3)} ${unit}<br/><b>Trung vị: ${f(b.median)} ${unit}</b><br/>` +
    `Q1 (25%): ${f(b.q1)} ${unit}<br/>P10: ${f(b.p10)} ${unit}<br/>Trung bình: ${f(b.mean)} ${unit}<br/>` +
    `<span style="opacity:.7">Thấp nhất ${f(b.min)} · cao nhất ${f(b.max)} ${unit}</span>`;
  const boxData = (bs: BoxStat[]): number[][] => bs.map(b => (b.n ? [b.p10!, b.q1!, b.median!, b.q3!, b.p90!] : []));

  // 1) Thời gian ngồi — ngang, mỗi CH (hoặc mỗi tháng khi lọc 1 CH) một hộp
  const dwG = dwBox.groups;
  const dwLabel = (k: string) => (single ? fmtMonth(k) : storeName(k));
  const fMin = (v: number | null) => fmtNum(v, 0);
  const dwellBoxOpt: EChartsOption = {
    tooltip: { trigger: 'item', confine: true,
      formatter: (p: any) => { const g = dwG[p.dataIndex]; return g ? boxTip(dwLabel(g.key), g, 'phút', fMin, 'HĐ') : ''; } },
    grid: { top: 28, right: 56, bottom: 22, left: 12, containLabel: true },
    xAxis: { type: 'value', name: 'phút', nameGap: 8, nameTextStyle: { fontSize: 10 }, min: 0, axisLine: axisLineShown, axisTick: { show: true }, axisLabel: { fontSize: 10 }, splitLine: gridSplitLine },
    yAxis: { type: 'category', inverse: true, data: dwG.map(g => g.key), axisLine: axisLineShown,
      axisLabel: { interval: 0, formatter: (k: string) => { const g = dwG.find(x => x.key === k); return `{a|${dwLabel(k)}}\n{b|${fmtNum(g?.n)} HĐ}`; },
        rich: { a: { fontSize: 10.5, color: isDark ? '#D6D3CA' : '#3F3D38' }, b: { fontSize: 9, color: '#9E9B93', padding: [2, 0, 0, 0] } } } },
    series: [
      { name: 'Phân bố', type: 'boxplot', data: boxData(dwG), boxWidth: [8, 18],
        itemStyle: { color: boxFill, borderColor: boxBorder, borderWidth: 1.5 },
        markLine: dwBox.chain.median == null ? undefined : { silent: true, symbol: 'none', lineStyle: { color: boxRefColor, width: 1.5, type: [6, 4] },
          label: { show: false }, data: [{ xAxis: dwBox.chain.median }] } },
      { name: 'Trung bình', type: 'scatter', symbol: 'diamond', symbolSize: 8, z: 5, itemStyle: { color: boxMean }, tooltip: { show: false },
        data: dwG.map((g, i) => [g.mean, i]) },
      { name: 'Nhãn trung vị', type: 'scatter', symbolSize: 0, silent: true, tooltip: { show: false },
        data: dwG.map((g, i) => [g.p90, i]),
        label: { show: true, position: 'right', distance: 6, fontSize: 10, fontWeight: 700, color: isDark ? '#E7E5DF' : '#27272A',
          formatter: (p: any) => `${fmtNum(dwG[p.dataIndex]?.median, 0)}′` } },
    ],
  };

  // 2) Net/ngày theo thứ — đứng, 7 hộp Thứ 2 → CN
  const dwD = dowBox.byDow;
  const fTr = (v: number | null) => fmtTr(v, 1);
  const dowBoxOpt: EChartsOption = {
    tooltip: { trigger: 'item', confine: true,
      formatter: (p: any) => { const g = dwD[p.dataIndex]; return g ? boxTip(DOW[g.dow], g, 'tr đ', fTr, 'ngày') : ''; } },
    grid: { top: 30, right: 16, bottom: 24, left: 12, containLabel: true },
    xAxis: { type: 'category', data: dwD.map(g => g.dow), axisLine: axisLineShown,
      axisLabel: { interval: 0, formatter: (v: string) => { const g = dwD[Number(v)]; return `{a|${DOW[Number(v)]}}\n{b|${fmtNum(g?.n)} ngày}`; },
        rich: { a: { fontSize: 10.5, color: isDark ? '#D6D3CA' : '#3F3D38' }, b: { fontSize: 9, color: '#9E9B93', padding: [2, 0, 0, 0] } } } },
    yAxis: { type: 'value', name: 'tr đ / ngày', nameTextStyle: { fontSize: 10 }, min: 0, axisLabel: { fontSize: 10, formatter: (v: number) => fmtTr(v, 0) }, splitLine: gridSplitLine },
    series: [
      { name: 'Phân bố', type: 'boxplot', data: boxData(dwD), boxWidth: [10, 34],
        itemStyle: { color: boxFill, borderColor: boxBorder, borderWidth: 1.5 },
        markLine: dowBox.all.median == null ? undefined : { silent: true, symbol: 'none', lineStyle: { color: boxRefColor, width: 1.5, type: [6, 4] },
          label: { show: false }, data: [{ yAxis: dowBox.all.median }] } },
      { name: 'Trung bình', type: 'scatter', symbol: 'diamond', symbolSize: 8, z: 5, itemStyle: { color: boxMean }, tooltip: { show: false },
        data: dwD.map((g, i) => [i, g.mean]) },
      { name: 'Nhãn trung vị', type: 'scatter', symbolSize: 0, silent: true, tooltip: { show: false },
        data: dwD.map((g, i) => [i, g.p90]),
        label: { show: true, position: 'top', distance: 4, fontSize: 10, fontWeight: 700, color: isDark ? '#E7E5DF' : '#27272A',
          formatter: (p: any) => fTr(dwD[p.dataIndex]?.median ?? null) } },
    ],
  };
  /* Một dòng đọc nhanh dưới mỗi boxplot — sinh từ số, không viết cứng */
  const dowWith = dwD.filter(g => g.n && g.median != null);
  const byMed = [...dowWith].sort((a, b) => b.median! - a.median!);
  const widest = [...dowWith].sort((a, b) => (b.p90! - b.p10!) - (a.p90! - a.p10!))[0];
  const dowInsight = byMed.length > 1
    ? `Trung vị cao nhất: ${DOW[byMed[0].dow]} (${fTr(byMed[0].median)} tr) · thấp nhất: ${DOW[byMed[byMed.length - 1].dow]} (${fTr(byMed[byMed.length - 1].median)} tr) · dao động rộng nhất: ${DOW[widest.dow]} (P10–P90: ${fTr(widest.p10)}–${fTr(widest.p90)} tr).`
    : null;
  const quick = single ? [] : dwG.filter(g => g.n >= 30 && g.q1 != null && g.q1 <= 2);
  const dwWith = dwG.filter(g => g.median != null);
  const dwellInsight = quick.length
    ? `${quick.map(g => dwLabel(g.key)).join(', ')}: ¼ số HĐ đóng trong ≤ 2′ sau khi mở — thời gian ở đây phản ánh cách thao tác POS (gọi món & trả tiền tại quầy), không phải thời gian khách ngồi thật.`
    : dwWith.length > 1
      ? `Trung vị dài nhất: ${dwLabel(dwWith.reduce((a, b) => (b.median! > a.median! ? b : a)).key)} (${fMin(Math.max(...dwWith.map(g => g.median!)))}′) · ngắn nhất: ${dwLabel(dwWith.reduce((a, b) => (b.median! < a.median! ? b : a)).key)} (${fMin(Math.min(...dwWith.map(g => g.median!)))}′).`
      : null;
  const hLabel = (h: number) => (h < 0 ? '0–5h' : `${h}h`);
  const heatMax = Math.max(0, ...heat.grid.flat().map(c => c.avg ?? 0));
  const heatStops = theme === 'dark' ? HEAT_STOPS_DARK : HEAT_STOPS_LIGHT;
  const heatCell = (v: number | null): React.CSSProperties => {
    if (v == null || v <= 0 || !heatMax) return {};
    // Đường cong gamma 0,82 để dải giữa (p25–p75) tách bậc màu rõ, đỉnh giờ cao điểm nổi bật.
    const t = Math.pow(Math.max(0, Math.min(1, v / heatMax)), 0.82);
    const rgb = lerpRgb(heatStops, t);
    const darkBg = relLuminance(rgb) < 0.28;
    return {
      backgroundColor: `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`,
      color: darkBg ? (t >= 0.45 ? '#FFFFFF' : '#F3F2EE') : '#18181B',
      fontWeight: t >= 0.55 ? 700 : t >= 0.25 ? 600 : 500,
    };
  };

  return (
    <div className="space-y-4 sm:space-y-5 p-3 sm:p-6 max-w-[1600px] mx-auto">
      <style>{`@media print {
        @page { size: A4 landscape; margin: 12mm 8mm 10mm 8mm;
          @top-left { content: "${viewing.replace(/"/g, '')} · M3 Công suất & Kênh bán"; font-size: 8pt; color: #6B6963; }
          @bottom-right { content: "Trang " counter(page) "/" counter(pages); font-size: 8pt; color: #6B6963; } }
        aside, header, .sticky { display: none !important; }
        main { padding-left: 0 !important; }
        .m3-sec { break-inside: avoid; page-break-inside: avoid; }
        .m3-heat td { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        table { break-inside: auto; } tr { break-inside: avoid; }
      }`}</style>

      {/* Tiêu đề */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-lg sm:text-xl font-extrabold text-brand-text font-display">M3 · Công Suất &amp; Kênh Bán</h2>
        <div className="text-[11px] text-brand-muted">{viewing}</div>
      </div>

      {/* 1 · KPI */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-5 print:grid-cols-5">
        <Kpi label="Net" formula={B.cfg.net_label} value={fmtVND(cur.net)} delta={dK.net} deltaLabel={dLabel} warn={partial} />
        <Kpi label="TC" formula="Số hoá đơn" value={fmtNum(cur.tc)} delta={dK.tc} deltaLabel={dLabel} warn={partial} />
        <Kpi label="AOV" formula="AOV = Net ÷ TC" value={`${fmtK(cur.aov)} nghìn`} delta={dK.aov} deltaLabel={prevLabel ? `vs ${prevLabel}` : dLabel} />
        <Kpi label="TA" formula="TA = Net ÷ Guest (quy ước NOIRE)" value={`${fmtK(cur.ta)} nghìn`} delta={dK.ta} deltaLabel={prevLabel ? `vs ${prevLabel}` : dLabel} />
        <Kpi label="Net/bàn/ngày" formula="Net tại chỗ ÷ Σ(số bàn × số ngày có dữ liệu)" value={`${fmtTr(nptAll.value, 2)} tr`}
          delta={nptDelta} deltaLabel={prevLabel ? `vs ${prevLabel}` : dLabel}
          foot={`${fmtNum(nptAll.tables)} bàn ghi nhận trên POS · ${fmtNum(nptAll.tableDays)} bàn-ngày`} />
      </div>

      {/* 2 · So sánh cửa hàng (sau các thẻ KPI, trước Khung giờ) */}
      {cmp.length > 0 && (
        <Card title="So sánh cửa hàng" chip={`${stores.length} CỬA HÀNG`} className="m3-sec">
          <Tbl cols={cmpCols} rows={cmp} />
        </Card>
      )}

      {/* 3 · KHUNG GIỜ */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <h3 className="text-sm font-bold uppercase tracking-wider text-brand-gold">Khung giờ</h3>
        <SegToggle seg={seg} set={setSeg} min={B.cfg.guest_party_min} />
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="Khung giờ chuẩn hoá" description={`${segLabel} · ${fmtNum(dpSeg.days)} ngày có dữ liệu · Net/giờ = Net ÷ (số giờ × số ngày) · % thời gian mở cửa = số giờ ÷ 18 giờ (06:00–24:00) · Δ = bình quân/ngày ${dpCmp ? dpCmp.label : `— ${dpNoCmpReason}`}`} chip="KHUNG GIỜ" className="xl:col-span-2 m3-sec">
          <Tbl cols={dpCols} rows={dpSeg.rows} />
        </Card>
        <Card title={cmpOpt ? `Net/ngày theo khung · ${dpCmp!.label.replace(/^vs /, `${dpCmp!.curName} vs `)}` : '% thời gian mở cửa vs % Net'}
          description={cmpOpt ? `${segLabel} · Net ÷ số ngày có dữ liệu của từng kỳ` : `${segLabel} · không so được kỳ trước: ${dpNoCmpReason}`} chip="SO SÁNH" className="m3-sec">
          <EChartWrapper option={cmpOpt ?? dualOpt} height={240} />
          <div className="mt-2 text-[10px] text-brand-faint">Net/bàn/ngày ({segLabel.toLowerCase()}): <b className="text-brand-text">{fmtTr(nptSeg.value, 2)} tr đ</b></div>
        </Card>
      </div>
      <Card title="Doanh thu theo Thứ × Giờ vào" description={`${segLabel} · ô = Net trung bình/ngày của thứ đó (tr đ) = Σ Net ÷ số ngày thứ đó có dữ liệu trong kỳ. Cột Tổng = Net TB/ngày của thứ; hàng Tổng = Net TB/ngày của giờ.`} chip="THỨ × GIỜ" className="m3-sec">
        <div className="overflow-x-auto">
          <table className="m3-heat w-full border-separate border-spacing-1 text-[10.5px]">
            <thead><tr className="text-brand-muted">
              <th className="px-1 text-left">tr đ / ngày</th>
              {heat.cols.map(h => <th key={h} className="px-1 font-mono font-normal">{hLabel(h)}</th>)}
              <th className="px-1 font-bold text-brand-text">Tổng</th><th className="px-1 font-normal">Số ngày</th>
            </tr></thead>
            <tbody>
              {DOW.map((d, i) => (
                <tr key={d}>
                  <td className="px-1 py-1.5 font-bold text-brand-text whitespace-nowrap">{d}</td>
                  {heat.grid[i].map((c, j) => (
                    <td key={j} className="rounded px-1 py-1.5 text-center font-mono tabular-nums text-brand-text border border-brand-border/30 transition-transform" style={heatCell(c.avg)}
                      title={`${d} · ${hLabel(heat.cols[j])}: Net TB ${fmtTr(c.avg, 2)} tr đ/ngày · Σ ${fmtTr(c.net)} tr đ · ${fmtNum(c.tc)} HĐ`}>
                      {c.avg == null ? '' : fmtTr(c.avg)}
                    </td>
                  ))}
                  <td className="px-1 py-1.5 text-center font-mono font-bold text-brand-text">{fmtTr(heat.rowTotal[i].avg)}</td>
                  <td className="px-1 py-1.5 text-center font-mono text-brand-faint">{fmtNum(heat.daysByDow[i])}</td>
                </tr>
              ))}
              <tr className="border-t border-brand-border">
                <td className="px-1 py-1.5 font-bold text-brand-text">Tổng</td>
                {heat.colTotal.map((c, j) => <td key={j} className="px-1 py-1.5 text-center font-mono font-bold text-brand-text">{fmtTr(c.avg)}</td>)}
                <td className="px-1 py-1.5 text-center font-mono font-bold text-brand-gold">{fmtTr(heat.grandAvg)}</td>
                <td className="px-1 py-1.5 text-center font-mono text-brand-faint">{fmtNum(heat.totalDays)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[10px] text-brand-muted">
          <span>Thang màu (tr đ/ngày):</span>
          <span className="font-mono">0</span>
          <span className="inline-block h-3 w-36 rounded border border-brand-border/50" style={{ background: stopsGradient(heatStops) }} />
          <span className="font-mono font-semibold text-brand-text">{fmtTr(heatMax)}</span>
          <span className="text-brand-faint">· Σ ô × số ngày = {fmtTr(heat.sumNet)} tr đ (bảng kê){seg !== 'party' && adj.net ? ` · + đối soát ${fmtTr(adj.net)} = ${fmtTr(heat.sumNet + adj.net)} tr đ` : ''}</span>
        </div>
      </Card>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Khu vực bàn (kênh Tại chỗ)" description="Top 14 + Khác; TỔNG = Net tại chỗ của kỳ lọc." chip="KHU VỰC" className="m3-sec">
          <Tbl cols={zoneCols} rows={zRows} />
        </Card>
        <Card title={single ? 'Thời gian ngồi theo tháng' : 'Thời gian ngồi theo cửa hàng'}
          chip="THỜI GIAN NGỒI" className="m3-sec">
          <EChartWrapper option={dwellOpt} height={Math.max(230, dwellList.length * 40 + 68)} />
          <table className="mt-2 w-full text-[10px]">
            <thead><tr className="text-brand-muted"><th className="text-left">{single ? 'Tháng' : 'Cửa hàng'}</th><th className="text-right">TB (phút)</th><th className="text-right">Trung vị</th><th className="text-right">Net/bàn/ngày (tr đ)</th></tr></thead>
            <tbody>{dwellList.map(r => (
              <tr key={r.key} className="border-t border-brand-border/40"><td>{r.label}</td>
                <td className="text-right font-mono">{fmtNum(r.mean, 1)}</td><td className="text-right font-mono">{fmtNum(r.median, 1)}</td>
                <td className="text-right font-mono">{fmtTr(r.npt, 2)}</td></tr>))}</tbody>
          </table>
        </Card>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Phân bố Net/ngày theo thứ"
          description={`${segLabel} · mỗi điểm = Net một ngày của phạm vi đang chọn (nguồn M1 doanh thu ngày) · ${fmtNum(dowBox.days)} ngày${seg === 'party' ? ` có tiệc (bỏ ${fmtNum(dowBox.zeroDays)} ngày không có tiệc)` : ''}`}
          chip="BOXPLOT" className="m3-sec">
          {dowBox.days ? <EChartWrapper option={dowBoxOpt} height={300} /> : <div className="py-10 text-center text-xs text-brand-muted">{DASH} Không có ngày có dữ liệu trong kỳ lọc</div>}
          <BoxLegend refText={`Nét đứt = trung vị mọi ngày (${fmtTr(dowBox.all.median, 1)} tr)`} />
          {dowInsight && <div className="mt-1.5 text-[10.5px] text-brand-muted">{dowInsight}</div>}
        </Card>
        <Card title={single ? 'Phân bố thời gian ngồi theo tháng' : 'Phân bố thời gian ngồi theo cửa hàng'}
          description={`${segLabel} · HĐ kênh Tại chỗ · ${fmtNum(dwBox.chain.n)} HĐ`}
          chip="BOXPLOT" className="m3-sec">
          {dwG.length ? <EChartWrapper option={dwellBoxOpt} height={Math.max(240, dwG.length * 44 + 60)} /> : <div className="py-10 text-center text-xs text-brand-muted">{DASH} Không có HĐ tại chỗ trong kỳ lọc</div>}
          <BoxLegend refText={`Nét đứt = trung vị ${single ? 'cả kỳ' : 'phạm vi đang chọn'} (${fmtNum(dwBox.chain.median, 0)}′)`} />
          {dwellInsight && <div className="mt-1.5 text-[10.5px] text-brand-muted">{dwellInsight}</div>}
        </Card>
      </div>

      {/* 4 · KÊNH */}
      <h3 className="pt-1 text-sm font-bold uppercase tracking-wider text-brand-gold">Kênh</h3>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Net theo kênh phục vụ × tháng" description="Mỗi hoá đơn thuộc đúng một kênh phục vụ: Tại chỗ · Mang về · Giao hàng · Corporate/Tiệc." chip="KÊNH × THÁNG" className="m3-sec">
          <EChartWrapper option={stackOpt} height={260} />
        </Card>
        <Card title="Cơ cấu kênh phục vụ" description={`${periodLabel} · tỷ trọng trên Net M1`} chip="KÊNH" className="m3-sec">
          <Tbl cols={rowCols} rows={chRows} />
        </Card>
      </div>
      <Card title="Kênh phục vụ theo tháng" description={`Net (tr đ). Δ = tháng cuối so tháng liền trước theo bình quân/ngày${cbm.partial ? ' ⚠ có tháng chưa trọn' : ''}.`} chip="BẢNG THÁNG" className="m3-sec">
        <Tbl
          cols={[
            { key: 'label', header: 'Kênh', render: (r: any) => r.label },
            ...cbm.months.map((m, i) => ({ key: m, header: fmtMonth(m), align: 'right' as const, render: (r: any) => fmtTr(r.by[i]) })),
            { key: 'total', header: 'Tổng', align: 'right', render: (r: any) => fmtTr(r.total) },
            { key: 'delta', header: cbm.deltaLabel ? `Δ ${fmtMonth(cbm.months[cbm.months.length - 1])} vs ${fmtMonth(cbm.months[cbm.months.length - 2])} (/ngày)` : 'Δ', align: 'right',
              render: (r: any) => <DeltaText change={r.delta} text={fmtDelta(r.delta)} /> },
          ]}
          rows={[...cbm.lines.map(l => ({ ...l, kind: l.key === 'ADJ' ? 'adj' : 'detail' })), { key: 'TOTAL', label: 'TỔNG', ...cbm.total, kind: 'total' }]} />
      </Card>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Nguồn khách" chip="NGUỒN" className="m3-sec">
          <Tbl cols={srcCols} rows={srcRows} />
        </Card>
        <Card title="Net thực thu theo kênh / phương thức" chip="PHÍ" className="m3-sec">
          <Tbl cols={feeCols} rows={fees.map(r => ({ ...r, key: `${r.basis}|${r.key}` }))} />
        </Card>
      </div>

      {/* 5 · THANH TOÁN */}
      <h3 className="pt-1 text-sm font-bold uppercase tracking-wider text-brand-gold">Thanh toán</h3>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Phương thức thanh toán theo nhóm" description="Bấm nhóm để xem dòng gốc của POS. HĐ trả tách (vd 'VISA,TRANSFER') không có số tiền từng phần → nhóm Trả kết hợp." chip={`${pRows.filter(r => r.kind === 'detail').length} NHÓM`} className="m3-sec">
          <Tbl cols={payCols} rows={pRows} expandable />
        </Card>
        <Card title={single ? 'Tỷ trọng tiền mặt theo tháng' : 'Tỷ trọng tiền mặt theo cửa hàng'} description={`% Net thu bằng tiền mặt. Đường nét đứt = trung bình phạm vi đang chọn (${fmtPct(cash.avg)}).`} chip="TIỀN MẶT" className="m3-sec">
          <EChartWrapper option={cashOpt} height={Math.max(180, cashRows.length * 28 + 40)} />
        </Card>
      </div>
    </div>
  );
};
