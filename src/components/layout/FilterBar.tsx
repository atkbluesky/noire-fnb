import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, AlertTriangle, Store, ChevronDown, RotateCcw, Search, Info } from 'lucide-react';
import { useFilters, storeScopeLabel } from '../../context/FilterContext';
import { HUB_DATA, BRAND_NAMES, CORE_STORES, ALL_STORES } from '../../data';
import { formatMonthLabel } from '../../utils/formatters';

/* ════════════════════════════════════════════════════════════════════
   THANH LỌC CHUNG CỦA HUB (27/11/2026 — brief M3 bản Tài chính, mục 0B)
   Chỉ 2 cụm: "Ở đâu → Khi nào".  [ CỬA HÀNG ▾ ] │ [ KỲ ▾ ]   Đang xem: … [Đặt lại]
   - Cửa hàng: cây brand → cửa hàng đọc từ dim_store (HUB_DATA.stores, tier core/flagship = CH chính),
     "Cửa hàng khác" mặc định tắt. Map bằng mã dim_store, không dò tên.
   - Kỳ: 2 cột Từ / Đến + nút nhanh; Từ > Đến tự đổi chỗ; tháng chưa đủ ngày gắn ⚠.
   - Cấp lọc: module có dữ liệu thô hơn cấp đang chọn → dòng thông báo (data_contract.json → $filter_level).
   Props cũ giữ nguyên để App.tsx không phải đổi: showScope/showBrand = hiện cụm Cửa hàng.
   ════════════════════════════════════════════════════════════════════ */

interface FilterBarProps {
  showScope?: boolean;
  showBrand?: boolean;
  showDateRange?: boolean;
  showPerDay?: boolean;
  customNote?: string;
  allowedMonths?: string[];
}

type Level = 'store' | 'brand' | 'chain';
const LEVEL_TEXT: Record<Level, string> = { store: 'cửa hàng', brand: 'brand', chain: 'toàn chuỗi' };

const useClickOutside = (ref: React.RefObject<HTMLElement>, onOut: () => void) => {
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onOut(); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onOut(); };
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [ref, onOut]);
};

/** Checkbox có trạng thái "một phần" (indeterminate). */
const Tick: React.FC<{ state: 'on' | 'off' | 'some'; onChange: () => void; label: React.ReactNode; strong?: boolean; testId?: string }> =
  ({ state, onChange, label, strong, testId }) => {
    const ref = useRef<HTMLInputElement>(null);
    useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'some'; }, [state]);
    return (
      <label className={`flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-brand-dark/60 ${strong ? 'font-semibold text-brand-text' : 'text-brand-muted'}`}>
        <input ref={ref} type="checkbox" data-testid={testId} data-state={state} checked={state === 'on'} onChange={onChange}
          className="h-3.5 w-3.5 accent-[#C5A059]" />
        <span>{label}</span>
      </label>
    );
  };

const StorePicker: React.FC = () => {
  const { filters, setStores } = useFilters();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [warn, setWarn] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));

  const S = HUB_DATA.stores;
  const brands = useMemo(() => [...new Set(CORE_STORES.map(c => S[c].brand))], []);
  const others = useMemo(() => ALL_STORES.filter(c => !CORE_STORES.includes(c)), []);
  const sel = new Set(filters.stores);
  const stateOf = (list: string[]): 'on' | 'off' | 'some' => {
    const n = list.filter(c => sel.has(c)).length;
    return n === 0 ? 'off' : n === list.length ? 'on' : 'some';
  };
  const apply = (next: string[]) => {
    if (!next.length) { setStores([...CORE_STORES]); setWarn(true); return; }
    setWarn(false);
    setStores(next);
  };
  const toggleList = (list: string[]) => {
    const on = stateOf(list) === 'on';
    apply(on ? filters.stores.filter(c => !list.includes(c)) : [...new Set([...filters.stores, ...list])]);
  };
  const match = (c: string) => !q || `${S[c].name} ${S[c].brand} ${BRAND_NAMES[S[c].brand] ?? ''}`.toLowerCase().includes(q.toLowerCase());
  const short = (c: string) => S[c].name.replace(/^[A-Z]+ · /, '');

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} data-testid="store-picker"
        className="flex items-center gap-1.5 rounded-lg border border-brand-border bg-brand-dark/50 px-2 sm:px-2.5 py-1 sm:py-1.5 text-brand-text">
        <Store className="h-3.5 w-3.5 text-brand-muted" />
        <span className="text-brand-muted font-medium">Cửa hàng:</span>
        <span className="font-semibold text-brand-gold" data-testid="store-label">{storeScopeLabel(filters.stores)}</span>
        <ChevronDown className="h-3.5 w-3.5 text-brand-muted" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-[300px] rounded-xl border border-brand-border bg-brand-surface p-2 shadow-card text-[11px] sm:text-xs">
          <div className="mb-1.5 flex items-center gap-1.5 rounded-md border border-brand-border px-2 py-1">
            <Search className="h-3 w-3 text-brand-muted" />
            <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm cửa hàng…"
              className="w-full bg-transparent text-brand-text outline-none placeholder:text-brand-faint" />
          </div>
          {warn && <div className="mb-1 rounded bg-status-warningBg px-2 py-1 text-[10px] text-status-warning">Phải chọn ít nhất 1 cửa hàng — đã quay về Toàn chuỗi.</div>}
          <div className="max-h-[360px] overflow-y-auto">
            {!q && <Tick state={stateOf(CORE_STORES)} onChange={() => toggleList(CORE_STORES)} strong testId="tick-chain"
              label={`Toàn chuỗi (${CORE_STORES.length} cửa hàng chính)`} />}
            {brands.map(b => {
              const list = CORE_STORES.filter(c => S[c].brand === b);
              const shown = list.filter(match);
              if (!shown.length) return null;
              return (
                <div key={b} className="ml-3">
                  <Tick state={stateOf(list)} onChange={() => toggleList(list)} strong testId={`tick-brand-${b}`}
                    label={<>{b} <span className="font-normal text-brand-faint">— {BRAND_NAMES[b]}</span></>} />
                  <div className="ml-4">
                    {shown.map(c => <Tick key={c} state={sel.has(c) ? 'on' : 'off'} onChange={() => toggleList([c])} label={short(c)} testId={`tick-store-${c}`} />)}
                  </div>
                </div>
              );
            })}
            {others.some(match) && (
              <div className="mt-1 border-t border-brand-border pt-1">
                <Tick state={stateOf(others)} onChange={() => toggleList(others)} strong testId="tick-other"
                  label={<>Cửa hàng khác ({others.length}) <span className="font-normal text-brand-faint">— mặc định tắt, hiện thành nhóm "Khác"</span></>} />
                <div className="ml-4">
                  {others.filter(match).map(c => <Tick key={c} state={sel.has(c) ? 'on' : 'off'} onChange={() => toggleList([c])} label={S[c].name} testId={`tick-store-${c}`} />)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const PeriodPicker: React.FC<{ months: string[] }> = ({ months }) => {
  const { filters, setPeriod, isPartialMonth } = useFilters();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  const last = months[months.length - 1];
  const idx = (m: string) => { const [y, mm] = m.split('-').map(Number); return y * 12 + mm - 1; };
  const mOf = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
  const quick: [string, () => [string, string] | null][] = [
    ['Tháng này', () => [last, last]],
    ['Tháng trước', () => (months.length > 1 ? [months[months.length - 2], months[months.length - 2]] : null)],
    ['Quý này', () => { const q0 = mOf(idx(last) - (idx(last) % 3)); const ms = months.filter(m => m >= q0 && m <= last); return ms.length ? [ms[0], last] : null; }],
    ['YTD', () => { const ms = months.filter(m => m.slice(0, 4) === last.slice(0, 4)); return ms.length ? [ms[0], last] : null; }],
    ['12 tháng gần nhất', () => { const ms = months.slice(-12); return [ms[0], last]; }],
  ];
  const n = idx(filters.to) - idx(filters.from) + 1;
  const pFrom = mOf(idx(filters.from) - n), pTo = mOf(idx(filters.from) - 1);
  const partial = [filters.from, filters.to].some(isPartialMonth);
  const lab = (a: string, b: string) => (a === b ? formatMonthLabel(a) : `${formatMonthLabel(a)} → ${formatMonthLabel(b)}`);
  const col = (which: 'from' | 'to') => (
    <div className="flex-1">
      <div className="mb-1 text-[10px] font-bold uppercase tracking-wide text-brand-muted">{which === 'from' ? 'Từ' : 'Đến'}</div>
      <div className="max-h-[220px] overflow-y-auto pr-1">
        {months.map(m => {
          const on = filters[which] === m;
          return (
            <button key={m} data-testid={`period-${which}-${m}`}
              onClick={() => (which === 'from' ? setPeriod(m, filters.to) : setPeriod(filters.from, m))}
              className={`flex w-full items-center justify-between rounded px-2 py-1 text-left ${on ? 'bg-brand-gold/15 font-semibold text-brand-gold' : 'text-brand-text hover:bg-brand-dark/60'}`}>
              <span>{formatMonthLabel(m)}</span>
              {isPartialMonth(m) && <span title={`Mới có ${HUB_DATA.coverage[m]?.days_data}/${HUB_DATA.coverage[m]?.days_month} ngày`} className="text-status-warning">⚠</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(o => !o)} data-testid="period-picker"
        className="flex items-center gap-1.5 rounded-lg border border-brand-border bg-brand-dark/50 px-2 sm:px-2.5 py-1 sm:py-1.5 text-brand-text">
        <Calendar className="h-3.5 w-3.5 text-brand-muted" />
        <span className="text-brand-muted font-medium">Kỳ:</span>
        <span className="font-semibold text-brand-text" data-testid="period-label">{lab(filters.from, filters.to)}</span>
        {partial && <span className="text-status-warning" title="Kỳ có tháng chưa đủ ngày">⚠</span>}
        <ChevronDown className="h-3.5 w-3.5 text-brand-muted" />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-[300px] rounded-xl border border-brand-border bg-brand-surface p-2.5 shadow-card text-[11px] sm:text-xs">
          <div className="mb-2 flex flex-wrap gap-1">
            {quick.map(([l, f]) => {
              const r = f();
              return <button key={l} disabled={!r} onClick={() => r && setPeriod(r[0], r[1])}
                className="rounded-md border border-brand-border px-2 py-0.5 text-[10px] text-brand-muted hover:text-brand-text disabled:opacity-40">{l}</button>;
            })}
          </div>
          <div className="flex gap-2">{col('from')}{col('to')}</div>
          <div className="mt-2 border-t border-brand-border pt-1.5 text-[10px] text-brand-faint" data-testid="period-compare">
            So với: {lab(pFrom, pTo)} {partial ? '(bình quân/ngày)' : `(cùng độ dài ${n} tháng)`}
          </div>
        </div>
      )}
    </div>
  );
};

/** Dòng thông báo cấp lọc: chọn chi tiết hơn mức dữ liệu của module cho phép → nói rõ đang hiển thị gì. */
function levelNotice(view: string, stores: string[], brand: string): string | null {
  const FL = (HUB_DATA as unknown as { filter_level?: Record<string, { name: string; store: Level }> }).filter_level ?? {};
  const v = view === 'm101' ? 'm11' : view;
  const lv = FL[v]?.store;
  if (!lv || lv === 'store') return null;
  const main = stores.filter(c => CORE_STORES.includes(c));
  const fullChain = main.length === CORE_STORES.length;
  const name = FL[v].name;
  if (lv === 'chain') {
    return fullChain && main.length === stores.length ? null
      : `${name} chỉ có số liệu ${LEVEL_TEXT.chain} — đang hiển thị toàn chuỗi, không theo cửa hàng đã chọn.`;
  }
  // lv === 'brand'
  if (brand !== 'ALL') {
    const all = CORE_STORES.filter(c => HUB_DATA.stores[c]?.brand === brand);
    const exact = all.every(c => stores.includes(c)) && stores.every(c => all.includes(c));
    return exact ? null : `${name} chỉ lọc tới cấp brand — đang hiển thị ${brand} (cả ${all.length} cửa hàng).`;
  }
  return fullChain ? null : `${name} chỉ lọc tới cấp brand — phạm vi đang chọn lẫn nhiều brand nên đang hiển thị toàn chuỗi.`;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  showScope = true,
  showBrand = true,
  showDateRange = true,
  showPerDay = true,
  customNote,
  allowedMonths,
}) => {
  const { filters, togglePerday, isPartialMonth, resetFilters, scopeText, activeView } = useFilters();
  const months = allowedMonths || HUB_DATA.meta.months;
  const isEndPartial = isPartialMonth(filters.to);
  const notice = levelNotice(activeView, filters.stores, filters.brand);

  return (
    <>
      <div className="sticky top-14 z-10 border-b border-brand-border bg-brand-surface/95 px-2.5 sm:px-6 py-2 sm:py-2.5 backdrop-blur-md print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs">
            {(showScope || showBrand) && <StorePicker />}
            {(showScope || showBrand) && showDateRange && <span className="text-brand-faint">│</span>}
            {showDateRange && <PeriodPicker months={months} />}
            {showPerDay && (
              <button
                onClick={togglePerday}
                className={`flex items-center gap-1.5 rounded-lg px-2 sm:px-2.5 py-1 sm:py-1.5 font-semibold transition-all duration-150 border text-[11px] sm:text-xs ${
                  filters.perday
                    ? 'border-brand-gold bg-brand-gold/15 text-brand-gold shadow-glow-sm'
                    : 'border-brand-border bg-brand-dark/50 text-brand-muted hover:text-brand-text'
                }`}
              >
                <div className={`h-2 w-2 rounded-full ${filters.perday ? 'bg-brand-gold' : 'bg-brand-faint'}`} />
                <span>Chuẩn hoá / ngày</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] w-full sm:w-auto">
            <span className="text-brand-muted" data-testid="viewing">Đang xem: <b className="text-brand-text">{scopeText}</b></span>
            <button onClick={resetFilters} data-testid="reset-filters"
              className="inline-flex items-center gap-1 rounded-md border border-brand-border px-2 py-0.5 text-[10px] text-brand-muted hover:text-brand-text">
              <RotateCcw className="h-3 w-3" /> Đặt lại
            </button>
          </div>
        </div>

        {(isEndPartial || customNote || notice) && (
          <div className="mt-1.5 flex flex-col gap-1 text-[11px]">
            {notice && (
              <div className="flex items-center gap-1.5 text-status-info" data-testid="level-notice">
                <Info className="h-3.5 w-3.5 flex-shrink-0" /><span>{notice}</span>
              </div>
            )}
            {isEndPartial && (
              <div className="flex items-center gap-1.5 text-status-warning">
                <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                <span>
                  Tháng {formatMonthLabel(filters.to)} chưa trọn kỳ (mới có {HUB_DATA.coverage[filters.to]?.days_data}/
                  {HUB_DATA.coverage[filters.to]?.days_month} ngày) — so sánh nên theo bình quân/ngày.
                </span>
              </div>
            )}
            {customNote && <div className="italic text-brand-muted">{customNote}</div>}
          </div>
        )}
      </div>
      {/* In Báo Cáo: in dòng chữ thay cho dropdown */}
      <div className="hidden print:block px-6 pt-2 text-[10px] text-black">Đang xem: {scopeText}{notice ? ` · ${notice}` : ''}</div>
    </>
  );
};
