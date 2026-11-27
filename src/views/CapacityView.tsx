import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useFilters, storeScopeLabel } from '../context/FilterContext';
import { HUB_DATA, ALL_STORES, CORE_STORES } from '../data';
import { CAPACITY } from '../data/capacity';
import { Card } from '../components/common/Card';
import { DeltaText } from '../components/common/DeltaText';
import { EChartWrapper } from '../components/charts/EChartWrapper';
import type { EChartsOption } from 'echarts';
import {
  M3Bundle, Q, Seg, Row, ADJ_LABEL, m1Totals, adjTotals, channelRows, sourceRows, channelRawMap, channelByMonth,
  payRows, cashShare, netRealized, daypartRows, heatGrid, dwellStats, netPerTableDay, zoneRows, staffRows,
  kpi, kpiDelta, prevMonths, storeCompare, StoreCmpRow, PayGroupRow, FeeRow, NamedRow,
} from './capacity/m3Model';
import { fmtNum, fmtPct, fmtTr, fmtK, fmtVND, fmtDong, fmtDelta, fmtMonth, DASH } from './capacity/fmt';

/* ════════════════════════════════════════════════════════════════════
   M3 · CÔNG SUẤT & KÊNH BÁN — bản cho Tài chính (27/11/2026)
   Mọi khối dùng chung bộ lọc Hub (phạm vi · brand · từ → đến). Phép tính ở
   ./capacity/m3Model.ts (hàm thuần — script scripts/test-m3.mjs chạy đúng hàm đó).
   ════════════════════════════════════════════════════════════════════ */

const B = (CAPACITY as unknown as { m3?: M3Bundle }).m3 ?? null;
const PAL = ['#C5A059', '#82846C', '#AE8966', '#C28B4B', '#6E6C65', '#B07A2B', '#9E9B93', '#D6D3CA'];
const storeName = (s: string) => HUB_DATA.stores[s]?.name ?? s;

/* ───────────── bảng dùng chung trong trang: TỔNG · đối soát · xuất CSV ───────────── */
interface Col<T> { key: string; header: string; align?: 'left' | 'right'; render: (r: T) => React.ReactNode; csv?: (r: T) => string | number | null }
const kindCls = (k?: string) =>
  k === 'total' ? 'border-t-2 border-brand-gold/50 font-bold text-brand-text bg-brand-gold/5'
    : k === 'group' ? 'font-semibold text-brand-text bg-brand-dark/40'
    : k === 'adj' ? 'italic text-brand-muted'
    : k === 'other' ? 'text-brand-muted' : 'text-brand-text';

function Tbl<T extends { key: string }>({ cols, rows, file, expandable }: {
  cols: Col<T>[]; rows: T[]; file: string; expandable?: boolean;
}) {
  const { exportToCSV } = useFilters();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const kids = (r: T): T[] => ((r as any).children ?? []) as T[];
  const kindOf = (r: T): string | undefined => (r as any).kind;
  const flat = (rs: T[]): T[] => rs.flatMap(r => [r, ...(expandable ? kids(r) : [])]);
  const csv = () => exportToCSV(file, flat(rows).map(r => Object.fromEntries(cols.map(c => [c.header, c.csv ? c.csv(r) : null]))));
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <div className="mb-1.5 flex justify-end print:hidden">
        <button onClick={csv} className="inline-flex items-center gap-1 rounded-md border border-brand-border px-2 py-0.5 text-[10px] text-brand-muted hover:text-brand-text">
          <Download className="h-3 w-3" /> Xuất CSV
        </button>
      </div>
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

const SegToggle: React.FC<{ seg: Seg; set: (s: Seg) => void; min: number }> = ({ seg, set, min }) => (
  <div className="inline-flex rounded-lg border border-brand-border p-0.5 text-[11px] print:hidden">
    {([['ALL', 'Tất cả'], ['solo', 'Khách lẻ'], ['party', `Khách tiệc (≥${min} khách)`]] as [Seg, string][]).map(([k, l]) => (
      <button key={k} onClick={() => set(k)}
        className={`rounded-md px-2.5 py-1 font-semibold ${seg === k ? 'bg-brand-gold/15 text-brand-gold' : 'text-brand-muted hover:text-brand-text'}`}>{l}</button>
    ))}
  </div>
);

export const CapacityView: React.FC = () => {
  const { filters, selectedMonths, inScope } = useFilters();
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

  /* ── số chuẩn M1 + đối soát ── */
  const m1 = m1Totals(sm, q);
  const adj = adjTotals(B, q);
  const chRows = channelRows(B, q);
  const pRows = payRows(B, q);
  const dp = daypartRows(B, q);
  const heatAll = heatGrid(B, q);
  const sumOf = (rows: Row[]) => rows[rows.length - 1];
  const heatTot = { net: heatAll.sumNet + adj.net, tc: heatAll.sumTc + adj.tc };
  const recon = [
    { key: 'M1', label: 'M1 · Doanh thu (chuẩn)', net: m1.net, tc: m1.tc, base: true },
    { key: 'CH', label: 'Σ Kênh phục vụ', net: sumOf(chRows).net, tc: sumOf(chRows).tc },
    { key: 'PT', label: 'Σ Phương thức TT', net: sumOf(pRows).net, tc: sumOf(pRows).tc },
    { key: 'DP', label: 'Σ Khung giờ', net: sumOf(dp.rows).net, tc: sumOf(dp.rows).tc },
    { key: 'HT', label: 'Σ Thứ × Giờ (Net TB/ngày × số ngày)', net: heatTot.net, tc: heatTot.tc },
  ];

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
  const rawMap = channelRawMap(B, q);

  /* ── Thanh toán ── */
  const single = stores.length === 1;
  const cash = cashShare(B, q);
  const cashByMonth = single ? selectedMonths.map(m => ({ key: m, label: fmtMonth(m), pct: cashShare(B, { ...q, months: [m] }).avg })) : [];

  /* ── Khung giờ (chịu nút gạt phân khúc) ── */
  const dpSeg = daypartRows(B, qSeg);
  const heat = heatGrid(B, qSeg);
  const dwell = dwellStats(B, qSeg);
  const nptSeg = netPerTableDay(B, qSeg);
  const segLabel = seg === 'ALL' ? 'Tất cả khách' : seg === 'solo' ? 'Khách lẻ' : `Khách tiệc (≥${B.cfg.guest_party_min} khách/HĐ)`;

  /* ── So sánh cửa hàng ── */
  const cmp = stores.length > 1 ? storeCompare(B, sm, HUB_DATA.stores as any, q, prev, cov) : [];

  /* ── Phụ lục ── */
  const zRows = zoneRows(B, q, 14);
  const sRows = staffRows(B, q, 12);
  const dwellByMonth = single ? selectedMonths.map(m => ({ m, d: dwellStats(B, { ...qSeg, months: [m] }).chain, npt: netPerTableDay(B, { ...qSeg, months: [m] }).value })) : [];

  /* ═════════ cột bảng ═════════ */
  const netH = 'Net (tr đ)';
  const rowCols: Col<Row>[] = [
    { key: 'label', header: 'Kênh', render: r => r.label, csv: r => r.label },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net), csv: r => Math.round(r.net) },
    { key: 'share', header: '% Net', align: 'right', render: r => fmtPct(r.share), csv: r => r.share },
    { key: 'tc', header: 'TC (HĐ)', align: 'right', render: r => fmtNum(r.tc), csv: r => r.tc },
    { key: 'aov', header: 'AOV (nghìn đ)', align: 'right', render: r => fmtK(r.aov), csv: r => (r.aov == null ? null : Math.round(r.aov)) },
  ];
  const payCols: Col<PayGroupRow>[] = [
    { key: 'label', header: 'Nhóm phương thức', render: r => r.label, csv: r => r.label },
    ...(rowCols.slice(1) as unknown as Col<PayGroupRow>[]),
  ];
  const srcCols: Col<Row>[] = [{ ...rowCols[0], header: 'Nguồn khách' }, ...rowCols.slice(1)];
  const feeCols: Col<FeeRow & { kind?: string }>[] = [
    { key: 'basis', header: 'Trục', render: r => r.basis, csv: r => r.basis },
    { key: 'label', header: 'Kênh / Nhóm TT', render: r => <span title={r.note}>{r.label}</span>, csv: r => r.label },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net), csv: r => Math.round(r.net) },
    { key: 'fee', header: 'Phí (tr đ)', align: 'right', render: r => fmtTr(r.fee), csv: r => (r.fee == null ? null : Math.round(r.fee)) },
    { key: 'realized', header: 'Net thực thu (tr đ)', align: 'right', render: r => fmtTr(r.realized), csv: r => (r.realized == null ? null : Math.round(r.realized)) },
    { key: 'pct', header: '% phí', align: 'right', render: r => fmtPct(r.pct), csv: r => r.pct },
  ];
  const dpCols: Col<(typeof dpSeg.rows)[0]>[] = [
    { key: 'label', header: 'Khung giờ', render: r => <span>{r.label}{r.range && <span className="ml-1.5 font-mono text-[10px] text-brand-faint">{r.range}</span>}</span>, csv: r => `${r.label} ${r.range}`.trim() },
    { key: 'hours', header: 'Số giờ', align: 'right', render: r => (r.hours ? fmtNum(r.hours) : DASH), csv: r => r.hours || null },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net), csv: r => Math.round(r.net) },
    { key: 'share', header: '% Net', align: 'right', render: r => fmtPct(r.share), csv: r => r.share },
    { key: 'tc', header: 'TC (HĐ)', align: 'right', render: r => fmtNum(r.tc), csv: r => r.tc },
    { key: 'aov', header: 'AOV (nghìn đ)', align: 'right', render: r => fmtK(r.aov), csv: r => (r.aov == null ? null : Math.round(r.aov)) },
    { key: 'perHour', header: 'Net/giờ (tr đ)', align: 'right', render: r => fmtTr(r.perHour, 2), csv: r => (r.perHour == null ? null : Math.round(r.perHour)) },
    { key: 'pctOpen', header: '% thời gian mở cửa', align: 'right', render: r => fmtPct(r.pctOpen), csv: r => r.pctOpen },
  ];
  const cmpCols: Col<StoreCmpRow>[] = [
    { key: 'label', header: 'Cửa hàng', render: r => r.label, csv: r => r.label },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net), csv: r => Math.round(r.net) },
    { key: 'share', header: '% Net', align: 'right', render: r => fmtPct(r.share), csv: r => r.share },
    { key: 'tc', header: 'TC (HĐ)', align: 'right', render: r => fmtNum(r.tc), csv: r => r.tc },
    { key: 'aov', header: 'AOV (nghìn đ)', align: 'right', render: r => fmtK(r.aov), csv: r => (r.aov == null ? null : Math.round(r.aov)) },
    { key: 'ta', header: 'TA (nghìn đ)', align: 'right', render: r => fmtK(r.ta), csv: r => (r.ta == null ? null : Math.round(r.ta)) },
    { key: 'npt', header: 'Net/bàn/ngày (tr đ)', align: 'right', render: r => fmtTr(r.netTableDay, 2), csv: r => (r.netTableDay == null ? null : Math.round(r.netTableDay)) },
    { key: 'cash', header: '% tiền mặt', align: 'right', render: r => fmtPct(r.cashPct), csv: r => r.cashPct },
    { key: 'delta', header: `Δ Net/ngày ${prevLabel ? `vs ${prevLabel}` : ''}`, align: 'right',
      render: r => <DeltaText change={r.delta} text={fmtDelta(r.delta)} />, csv: r => r.delta },
  ];
  const zoneCols: Col<NamedRow>[] = [
    { key: 'label', header: 'Khu vực bàn', render: r => <span>{r.label}{r.store && <span className="ml-1.5 text-[10px] text-brand-faint">{storeName(r.store)}</span>}</span>, csv: r => (r.store ? `${r.label} · ${storeName(r.store)}` : r.label) },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net), csv: r => Math.round(r.net) },
    { key: 'share', header: '% Net tại chỗ', align: 'right', render: r => fmtPct(r.share), csv: r => r.share },
    { key: 'tc', header: 'TC (HĐ)', align: 'right', render: r => fmtNum(r.tc), csv: r => r.tc },
    { key: 'aov', header: 'AOV (nghìn đ)', align: 'right', render: r => fmtK(r.aov), csv: r => (r.aov == null ? null : Math.round(r.aov)) },
  ];
  const staffCols: Col<NamedRow>[] = [
    { key: 'label', header: 'Tài khoản thu ngân (POS)', render: r => <span>{r.label}{r.store && <span className="ml-1.5 text-[10px] text-brand-faint">{storeName(r.store)}</span>}</span>, csv: r => (r.store ? `${r.label} · ${storeName(r.store)}` : r.label) },
    { key: 'net', header: netH, align: 'right', render: r => fmtTr(r.net), csv: r => Math.round(r.net) },
    { key: 'share', header: '% Net', align: 'right', render: r => fmtPct(r.share), csv: r => r.share },
    { key: 'tc', header: 'TC (HĐ)', align: 'right', render: r => fmtNum(r.tc), csv: r => r.tc },
    { key: 'aov', header: 'AOV (nghìn đ)', align: 'right', render: r => fmtK(r.aov), csv: r => (r.aov == null ? null : Math.round(r.aov)) },
  ];

  /* ═════════ biểu đồ ═════════ */
  const stackOpt: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      valueFormatter: (v: any) => `${fmtTr(Number(v))} tr đ` },
    legend: { top: 0, textStyle: { fontSize: 10, color: '#9E9B93' } },
    grid: { top: 30, right: 12, bottom: 24, left: 64 },
    xAxis: { type: 'category', data: cbm.months.map(fmtMonth), axisLabel: { fontSize: 10 } },
    yAxis: { type: 'value', name: 'tr đ', nameTextStyle: { fontSize: 10 }, axisLabel: { fontSize: 10, formatter: (v: number) => fmtTr(v, 0) } },
    series: cbm.lines.filter(l => l.key !== 'ADJ').map((l, i) => ({ name: l.label, type: 'bar', stack: 'net', data: l.by, itemStyle: { color: PAL[i % PAL.length] }, barMaxWidth: 34 })),
  };
  const dpDetail = dpSeg.rows.filter(r => r.kind === 'detail' && r.hours);
  const dualOpt: EChartsOption = {
    tooltip: { trigger: 'axis', valueFormatter: (v: any) => fmtPct(Number(v)) },
    legend: { top: 0, textStyle: { fontSize: 10, color: '#9E9B93' } },
    grid: { top: 30, right: 12, bottom: 24, left: 48 },
    xAxis: { type: 'category', data: dpDetail.map(r => r.label), axisLabel: { fontSize: 10 } },
    yAxis: { type: 'value', axisLabel: { fontSize: 10, formatter: (v: number) => fmtPct(v, 0) } },
    series: [
      { name: '% thời gian mở cửa', type: 'bar', data: dpDetail.map(r => r.pctOpen), itemStyle: { color: '#6E6C65' }, barMaxWidth: 26 },
      { name: '% Net', type: 'bar', data: dpDetail.map(r => r.share), itemStyle: { color: '#C5A059' }, barMaxWidth: 26 },
    ],
  };
  const cashRows = single ? cashByMonth : cash.rows.map(r => ({ key: r.store, label: storeName(r.store), pct: r.pct }));
  const cashOpt: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: any) => fmtPct(Number(v)) },
    grid: { top: 16, right: 48, bottom: 20, left: 120 },
    xAxis: { type: 'value', axisLabel: { fontSize: 10, formatter: (v: number) => fmtPct(v, 0) } },
    yAxis: { type: 'category', inverse: true, data: cashRows.map(r => r.label), axisLabel: { fontSize: 10 } },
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
  const dwellOpt: EChartsOption = {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: (p: any) => { const r = dwellList[p[0].dataIndex]; return `<b>${r.label}</b><br/>Trung bình: ${fmtNum(r.mean, 1)} phút<br/>Trung vị: ${fmtNum(r.median, 1)} phút<br/>Net/bàn/ngày: ${fmtTr(r.npt, 2)} tr đ`; } },
    legend: { top: 0, textStyle: { fontSize: 10, color: '#9E9B93' } },
    grid: { top: 40, right: 24, bottom: 20, left: 120 },
    xAxis: { type: 'value', name: 'phút', nameTextStyle: { fontSize: 10 }, axisLabel: { fontSize: 10 } },
    yAxis: { type: 'category', inverse: true, data: dwellList.map(r => r.label), axisLabel: { fontSize: 10 } },
    series: [
      { name: 'Trung bình', type: 'bar', barMaxWidth: 12, data: dwellList.map(r => r.mean), itemStyle: { color: '#AE8966' },
        label: { show: true, position: 'right', fontSize: 9, formatter: (p: any) => fmtNum(p.value, 1) },
        markLine: dwell.chain.mean == null ? undefined : { silent: true, symbol: 'none', lineStyle: { color: '#C5A059', type: 'dashed' },
          label: { formatter: `TB ${fmtNum(dwell.chain.mean, 1)}′`, position: 'insideStartTop', fontSize: 9, color: '#C5A059' }, data: [{ xAxis: dwell.chain.mean }] } },
      { name: 'Trung vị', type: 'bar', barMaxWidth: 12, data: dwellList.map(r => r.median), itemStyle: { color: '#6E6C65' },
        label: { show: true, position: 'right', fontSize: 9, formatter: (p: any) => fmtNum(p.value, 1) } },
    ],
  };
  const DOW = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
  const hLabel = (h: number) => (h < 0 ? '0–5h' : `${h}h`);
  const heatMax = Math.max(0, ...heat.grid.flat().map(c => c.avg ?? 0));
  const heatCell = (v: number | null) => {
    if (v == null) return {};
    const a = heatMax ? 0.08 + 0.72 * (v / heatMax) : 0;
    return { background: `rgba(197,160,89,${a.toFixed(3)})` };
  };

  const reconOk = (n: number, t: number) => Math.round(n - m1.net) === 0 && t - m1.tc === 0;

  return (
    <div className="space-y-4 sm:space-y-5 p-3 sm:p-6 max-w-[1600px] mx-auto">
      <style>{`@media print {
        @page { size: A4 landscape; margin: 12mm 8mm 10mm 8mm;
          @top-left { content: "${viewing.replace(/"/g, '')} · M3 Công suất & Kênh bán"; font-size: 8pt; color: #6B6963; }
          @bottom-right { content: "Trang " counter(page) "/" counter(pages); font-size: 8pt; color: #6B6963; } }
        aside, header, .sticky { display: none !important; }
        main { padding-left: 0 !important; }
        .m3-sec { break-inside: avoid; page-break-inside: avoid; }
        table { break-inside: auto; } tr { break-inside: avoid; }
      }`}</style>

      {/* Tiêu đề */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-lg sm:text-xl font-extrabold text-brand-text font-display">M3 · Công Suất &amp; Kênh Bán</h2>
        <div className="text-[11px] text-brand-muted">{viewing}</div>
      </div>

      {/* 1 · Dải đối soát */}
      <Card title="Đối soát với M1" description="Mọi khối M3 dựng từ bảng kê hoá đơn; TỔNG từng khối phải bằng Net · TC của M1 cho đúng phạm vi đang lọc." chip="ĐỐI SOÁT">
        <div className="overflow-x-auto">
          <table className="w-full text-[11px] sm:text-xs">
            <thead><tr className="border-b border-brand-border text-[10px] uppercase tracking-wide text-brand-muted">
              <th className="px-2 py-1.5 text-left">Nguồn</th><th className="px-2 py-1.5 text-right">{netH}</th>
              <th className="px-2 py-1.5 text-right">TC (HĐ)</th><th className="px-2 py-1.5 text-right">Chênh lệch vs M1</th>
            </tr></thead>
            <tbody>{recon.map(r => {
              const ok = r.base || reconOk(r.net, r.tc);
              const dn = Math.round(r.net - m1.net), dt = r.tc - m1.tc;
              return (
                <tr key={r.key} className={`border-b border-brand-border/50 ${r.base ? 'font-bold' : ''}`}>
                  <td className="px-2 py-1.5">{r.label}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{fmtTr(r.net)}</td>
                  <td className="px-2 py-1.5 text-right font-mono tabular-nums">{fmtNum(r.tc)}</td>
                  <td className={`px-2 py-1.5 text-right font-mono ${r.base ? 'text-brand-faint' : ok ? 'text-status-ok' : 'text-status-bad bg-status-badBg'}`}>
                    {r.base ? DASH : ok ? <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3" />0 ✓</span> : `${fmtDong(dn)} · ${fmtNum(dt)} HĐ`}
                  </td>
                </tr>);
            })}</tbody>
          </table>
        </div>
        {adj.cells.length > 0 && (
          <p className="mt-2 text-[10px] text-brand-faint leading-relaxed">
            Trong mỗi tổng có dòng <i>{ADJ_LABEL}</i> = {fmtDong(adj.net)} · {fmtNum(adj.tc)} HĐ:
            {' '}{adj.cells.map(c => `${fmtMonth(c.month)} ${storeName(c.store)} ${fmtDong(c.net)} / ${fmtNum(c.tc)} HĐ`).join(' · ')}.
            {' '}Bảng kê hoá đơn POS có HĐ mà báo cáo doanh thu ngày (nguồn M1) không ghi — đã báo nguồn kiểm (sổ D1).
          </p>
        )}
      </Card>

      {/* 2 · KPI */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-5 print:grid-cols-5">
        <Kpi label="Net" formula={B.cfg.net_label} value={fmtVND(cur.net)} delta={dK.net} deltaLabel={dLabel} warn={partial} />
        <Kpi label="TC" formula="Số hoá đơn" value={fmtNum(cur.tc)} delta={dK.tc} deltaLabel={dLabel} warn={partial} />
        <Kpi label="AOV" formula="AOV = Net ÷ TC" value={`${fmtK(cur.aov)} nghìn`} delta={dK.aov} deltaLabel={prevLabel ? `vs ${prevLabel}` : dLabel} />
        <Kpi label="TA" formula="TA = Net ÷ Guest (quy ước NOIRE)" value={`${fmtK(cur.ta)} nghìn`} delta={dK.ta} deltaLabel={prevLabel ? `vs ${prevLabel}` : dLabel} />
        <Kpi label="Net/bàn/ngày" formula="Net tại chỗ ÷ Σ(số bàn × số ngày có dữ liệu)" value={`${fmtTr(nptAll.value, 2)} tr`}
          delta={nptDelta} deltaLabel={prevLabel ? `vs ${prevLabel}` : dLabel}
          foot={`${fmtNum(nptAll.tables)} bàn ghi nhận trên POS · ${fmtNum(nptAll.tableDays)} bàn-ngày`} />
      </div>

      {/* So sánh cửa hàng */}
      {cmp.length > 0 && (
        <Card title="So sánh cửa hàng" description={`Net · TC · Guest theo M1; % tiền mặt từ bảng kê; Δ = Net bình quân/ngày ${prevLabel ? `so ${prevLabel}` : '(không có kỳ trước cùng độ dài)'}.`} chip={`${stores.length} CỬA HÀNG`} className="m3-sec">
          <Tbl cols={cmpCols} rows={cmp} file={`M3_so_sanh_cua_hang_${periodLabel}`} />
        </Card>
      )}

      {/* 3 · KÊNH */}
      <h3 className="pt-1 text-sm font-bold uppercase tracking-wider text-brand-gold">Kênh</h3>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Net theo kênh phục vụ × tháng" description="Mỗi hoá đơn thuộc đúng một kênh phục vụ: Tại chỗ · Mang về · Giao hàng · Corporate/Tiệc." chip="KÊNH × THÁNG" className="m3-sec">
          <EChartWrapper option={stackOpt} height={260} />
        </Card>
        <Card title="Cơ cấu kênh phục vụ" description={`${periodLabel} · tỷ trọng trên Net M1`} chip="KÊNH" className="m3-sec">
          <Tbl cols={rowCols} rows={chRows} file={`M3_kenh_phuc_vu_${periodLabel}`} />
        </Card>
      </div>
      <Card title="Kênh phục vụ theo tháng" description={`Net (tr đ). Δ = tháng cuối so tháng liền trước theo bình quân/ngày${cbm.partial ? ' ⚠ có tháng chưa trọn' : ''}.`} chip="BẢNG THÁNG" className="m3-sec">
        <Tbl
          cols={[
            { key: 'label', header: 'Kênh', render: (r: any) => r.label, csv: (r: any) => r.label },
            ...cbm.months.map((m, i) => ({ key: m, header: fmtMonth(m), align: 'right' as const, render: (r: any) => fmtTr(r.by[i]), csv: (r: any) => Math.round(r.by[i]) })),
            { key: 'total', header: 'Tổng', align: 'right', render: (r: any) => fmtTr(r.total), csv: (r: any) => Math.round(r.total) },
            { key: 'delta', header: cbm.deltaLabel ? `Δ ${fmtMonth(cbm.months[cbm.months.length - 1])} vs ${fmtMonth(cbm.months[cbm.months.length - 2])} (/ngày)` : 'Δ', align: 'right',
              render: (r: any) => <DeltaText change={r.delta} text={fmtDelta(r.delta)} />, csv: (r: any) => r.delta },
          ]}
          rows={[...cbm.lines.map(l => ({ ...l, kind: l.key === 'ADJ' ? 'adj' : 'detail' })), { key: 'TOTAL', label: 'TỔNG', ...cbm.total, kind: 'total' }]}
          file={`M3_kenh_theo_thang_${periodLabel}`} />
      </Card>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Nguồn khách (nhãn phụ)" description="Mỗi HĐ một nguồn; không cộng thêm vào tổng kênh. Grab Dine Out / GrabFood lấy cùng luật đối tác với M7 · M9." chip="NGUỒN" className="m3-sec">
          <Tbl cols={srcCols} rows={srcRows} file={`M3_nguon_khach_${periodLabel}`} />
        </Card>
        <Card title="Net thực thu theo kênh / phương thức" description="Phí = Net × tỷ lệ ở cấu hình phí (data_contract.json → $m3.fees, có ngày hiệu lực). Chưa khai tỷ lệ → '—' (không giả định)." chip="PHÍ" className="m3-sec">
          <Tbl cols={feeCols} rows={fees.map(r => ({ ...r, key: `${r.basis}|${r.key}` }))} file={`M3_net_thuc_thu_${periodLabel}`} />
        </Card>
      </div>

      {/* 4 · THANH TOÁN */}
      <h3 className="pt-1 text-sm font-bold uppercase tracking-wider text-brand-gold">Thanh toán</h3>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Phương thức thanh toán theo nhóm" description="Bấm nhóm để xem dòng gốc của POS. HĐ trả tách (vd 'VISA,TRANSFER') không có số tiền từng phần → nhóm Trả kết hợp." chip={`${pRows.filter(r => r.kind === 'detail').length} NHÓM`} className="m3-sec">
          <Tbl cols={payCols} rows={pRows} file={`M3_phuong_thuc_TT_${periodLabel}`} expandable />
        </Card>
        <Card title={single ? 'Tỷ trọng tiền mặt theo tháng' : 'Tỷ trọng tiền mặt theo cửa hàng'} description={`% Net thu bằng tiền mặt. Đường nét đứt = trung bình phạm vi đang chọn (${fmtPct(cash.avg)}).`} chip="TIỀN MẶT" className="m3-sec">
          <EChartWrapper option={cashOpt} height={Math.max(180, cashRows.length * 28 + 40)} />
        </Card>
      </div>

      {/* 5 · KHUNG GIỜ */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <h3 className="text-sm font-bold uppercase tracking-wider text-brand-gold">Khung giờ <span className="ml-1 text-[11px] font-semibold normal-case text-brand-muted">· {segLabel}</span></h3>
        <SegToggle seg={seg} set={setSeg} min={B.cfg.guest_party_min} />
      </div>
      <p className="-mt-2 text-[10px] text-brand-faint">Nút phân khúc chỉ tác động cụm Khung giờ (bảng khung giờ, Thứ × Giờ, thời gian ngồi, Net/bàn). Kênh · Thanh toán · KPI · đối soát luôn là Tất cả.</p>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card title="Khung giờ chuẩn hoá" description={`${segLabel} · ${fmtNum(dpSeg.days)} ngày có dữ liệu · Net/giờ = Net ÷ (số giờ × số ngày) · % thời gian mở cửa = số giờ ÷ 18 giờ (06:00–24:00)`} chip="KHUNG GIỜ" className="xl:col-span-2 m3-sec">
          <Tbl cols={dpCols} rows={dpSeg.rows} file={`M3_khung_gio_${seg}_${periodLabel}`} />
        </Card>
        <Card title="% thời gian mở cửa vs % Net" description={segLabel} chip="SO SÁNH" className="m3-sec">
          <EChartWrapper option={dualOpt} height={240} />
          <div className="mt-2 text-[10px] text-brand-faint">Net/bàn/ngày ({segLabel.toLowerCase()}): <b className="text-brand-text">{fmtTr(nptSeg.value, 2)} tr đ</b></div>
        </Card>
      </div>
      <Card title="Doanh thu theo Thứ × Giờ vào" description={`${segLabel} · ô = Net trung bình/ngày của thứ đó (tr đ) = Σ Net ÷ số ngày thứ đó có dữ liệu trong kỳ. Cột Tổng = Net TB/ngày của thứ; hàng Tổng = Net TB/ngày của giờ.`} chip="THỨ × GIỜ" className="m3-sec">
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0.5 text-[10px]">
            <thead><tr className="text-brand-muted">
              <th className="px-1 text-left">tr đ / ngày</th>
              {heat.cols.map(h => <th key={h} className="px-1 font-mono font-normal">{hLabel(h)}</th>)}
              <th className="px-1 font-bold text-brand-text">Tổng</th><th className="px-1 font-normal">Số ngày</th>
            </tr></thead>
            <tbody>
              {DOW.map((d, i) => (
                <tr key={d}>
                  <td className="px-1 py-1 font-bold text-brand-text whitespace-nowrap">{d}</td>
                  {heat.grid[i].map((c, j) => (
                    <td key={j} className="rounded px-1 py-1 text-center font-mono tabular-nums text-brand-text" style={heatCell(c.avg)}
                      title={`${d} · ${hLabel(heat.cols[j])}: Net TB ${fmtTr(c.avg, 2)} tr đ/ngày · Σ ${fmtTr(c.net)} tr đ · ${fmtNum(c.tc)} HĐ`}>
                      {c.avg == null ? '' : fmtTr(c.avg)}
                    </td>
                  ))}
                  <td className="px-1 py-1 text-center font-mono font-bold text-brand-text">{fmtTr(heat.rowTotal[i].avg)}</td>
                  <td className="px-1 py-1 text-center font-mono text-brand-faint">{fmtNum(heat.daysByDow[i])}</td>
                </tr>
              ))}
              <tr className="border-t border-brand-border">
                <td className="px-1 py-1 font-bold text-brand-text">Tổng</td>
                {heat.colTotal.map((c, j) => <td key={j} className="px-1 py-1 text-center font-mono font-bold text-brand-text">{fmtTr(c.avg)}</td>)}
                <td className="px-1 py-1 text-center font-mono font-bold text-brand-gold">{fmtTr(heat.grandAvg)}</td>
                <td className="px-1 py-1 text-center font-mono text-brand-faint">{fmtNum(heat.totalDays)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="mt-2 flex items-center gap-2 text-[10px] text-brand-faint">
          <span>Chú giải (tr đ/ngày):</span><span className="inline-block h-2.5 w-24 rounded" style={{ background: 'linear-gradient(90deg, rgba(197,160,89,0.08), rgba(197,160,89,0.8))' }} />
          <span>0 → {fmtTr(heatMax)}</span><span>· Σ ô × số ngày = {fmtTr(heat.sumNet)} tr đ (bảng kê){seg !== 'party' && adj.net ? ` · + đối soát ${fmtTr(adj.net)} = ${fmtTr(heat.sumNet + adj.net)} tr đ` : ''}</span>
        </div>
      </Card>

      {/* 6 · PHỤ LỤC */}
      <h3 className="pt-1 text-sm font-bold uppercase tracking-wider text-brand-gold">Phụ lục</h3>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Khu vực bàn (kênh Tại chỗ)" description="Top 14 + Khác; TỔNG = Net tại chỗ của kỳ lọc." chip="KHU VỰC" className="m3-sec">
          <Tbl cols={zoneCols} rows={zRows} file={`M3_khu_vuc_ban_${periodLabel}`} />
        </Card>
        <Card title={single ? 'Thời gian ngồi theo tháng' : 'Thời gian ngồi theo cửa hàng'}
          description={`${segLabel} · HĐ Tại chỗ · trung bình ${fmtNum(dwell.chain.mean, 1)} phút · trung vị ${fmtNum(dwell.chain.median, 1)} phút trên ${fmtNum(dwell.chain.n)} HĐ. Loại ${fmtNum(dwell.chain.over)} HĐ ngồi > ${B.cfg.dwell.max_min} phút (nghi đóng bill trễ) và ${fmtNum(dwell.chain.invalid)} HĐ thiếu giờ ra.`}
          chip="THỜI GIAN NGỒI" className="m3-sec">
          <EChartWrapper option={dwellOpt} height={Math.max(200, dwellList.length * 34 + 50)} />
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
        <Card title="Doanh thu theo tài khoản thu ngân" description="Tài khoản POS ghi trên hoá đơn (cột Nhân viên) — chưa có giờ công nên KHÔNG phải năng suất. Khoá = cửa hàng × tài khoản; gộp tài khoản đổi tên theo $m3.staff_alias." chip="THU NGÂN" className="m3-sec">
          <Tbl cols={staffCols} rows={sRows} file={`M3_tai_khoan_thu_ngan_${periodLabel}`} />
        </Card>
        <Card title="Nhãn Nguồn POS → kênh phục vụ" description="Bảng chuyển đổi để đối chiếu: nhãn gốc trên POS, kênh phục vụ và nguồn khách sau phân loại (luật $m3.service_rules)." chip="MAPPING" className="m3-sec">
          <Tbl
            cols={[
              { key: 'raw', header: 'Nguồn (POS)', render: (r: any) => r.raw, csv: (r: any) => r.raw },
              { key: 'service', header: 'Kênh phục vụ', render: (r: any) => B.cfg.service.find(s => s.code === r.service)?.label ?? r.service, csv: (r: any) => r.service },
              { key: 'source', header: 'Nguồn khách', render: (r: any) => B.cfg.source.find(s => s.code === r.source)?.label ?? r.source, csv: (r: any) => r.source },
              { key: 'net', header: netH, align: 'right', render: (r: any) => fmtTr(r.net), csv: (r: any) => Math.round(r.net) },
              { key: 'tc', header: 'TC (HĐ)', align: 'right', render: (r: any) => fmtNum(r.tc), csv: (r: any) => r.tc },
            ]}
            rows={[...rawMap.map(r => ({ ...r, key: `${r.raw}|${r.service}|${r.source}` })),
                   { key: 'TOTAL', raw: 'TỔNG (bảng kê)', service: '', source: '', net: rawMap.reduce((a, r) => a + r.net, 0), tc: rawMap.reduce((a, r) => a + r.tc, 0), kind: 'total' }] as any}
            file={`M3_mapping_kenh_${periodLabel}`} />
        </Card>
      </div>

      {/* Chân trang */}
      <div className="rounded-xl border border-brand-border bg-brand-surface p-3.5 text-[10px] leading-relaxed text-brand-muted m3-sec">
        <b className="text-brand-text">Nguồn & định nghĩa.</b>{' '}
        Nguồn: bảng kê hoá đơn POS iPOS (L0_input/01_DOANH_THU/03_POS_Hoa_Don) · chuẩn đối soát: báo cáo doanh thu ngày (M1).
        {' '}Kỳ dữ liệu: {fmtMonth(allMonths[0])} → {fmtMonth(allMonths[allMonths.length - 1])}{cov[allMonths[allMonths.length - 1]]?.partial ? ` (tháng cuối mới ${cov[allMonths[allMonths.length - 1]].days_data} ngày)` : ''}
        {' '}· ngày chốt dữ liệu: {HUB_DATA.meta.built} · phạm vi: {scopeLabel}: {stores.map(storeName).join(', ')}.
        {' '}<b>Net</b> = cột Tổng tiền ({B.cfg.net_label.replace('Net ', '')}). <b>TC</b> = số hoá đơn. <b>Guest</b> = Số khách trên HĐ.
        {' '}<b>AOV</b> = Net ÷ TC. <b>TA</b> = Net ÷ Guest (quy ước NOIRE). <b>Khung giờ</b> theo giờ vào: {B.cfg.daypart.map(d => `${d.label} ${d.range}`).join(' · ')}.
        {' '}<b>Khách tiệc</b> = HĐ ≥ {B.cfg.guest_party_min} khách (luật $guest_segment của M1); khách lẻ = phần còn lại (gồm dòng đối soát, đúng định nghĩa M1).
        {' '}<b>Thời gian ngồi</b> = giờ ra − giờ vào, chỉ HĐ Tại chỗ, loại HĐ &gt; {B.cfg.dwell.max_min} phút. <b>Số bàn</b> = mã bàn có HĐ Tại chỗ trong tháng (đo từ POS, chưa có sơ đồ bàn chính thức).
      </div>
    </div>
  );
};
