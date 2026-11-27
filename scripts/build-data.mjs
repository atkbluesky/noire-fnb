/**
 * NOIRE ANALYTICS HUB — LOADER TẦNG L1-PROCESSED
 * ==============================================
 * Đọc mọi workbook trong  data_input/*.xlsx  →  sinh  src/data/data.json + data_mkt.json
 *
 * Chạy tự động trước `npm run dev` và `npm run build` (npm lifecycle predev/prebuild),
 * nên Vercel chỉ cần kéo repo từ GitHub là có số mới — không cần Python, không cần commit JSON.
 *
 *   npm run build:data          chạy tay
 *   npm run build:data -- --v   in chi tiết từng sheet
 *
 * Hợp đồng dữ liệu: docs/15_PROCESSED_INPUT_CONTRACT.md
 * Nguyên tắc NT2  : công thức chỉ tồn tại ở tầng này, view không được tính lại.
 */
import ExcelJS from 'exceljs';
import { readdir, mkdir, writeFile, readFile, rename } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IN = path.join(ROOT, 'data_input');
const OUT = path.join(ROOT, 'src', 'data');
const VERBOSE = process.argv.includes('--v');
const STRICT = process.argv.includes('--strict');   // update.py: lỗi là lỗi, không giữ bản cũ rồi báo đạt

const log = (...a) => console.log(...a);
const vlog = (...a) => VERBOSE && console.log(...a);

/** Hợp đồng dữ liệu — dùng chung với tools/*.py. Sửa schema thì sửa ở đó, không sửa ở đây. */
const CONTRACT = JSON.parse(readFileSync(path.join(ROOT, 'data_contract.json'), 'utf8'));
const SPEC = CONTRACT.sheets;

/* ════════════════════════════════════════════════════════════════════
   1. ĐỌC WORKBOOK — gộp mọi sheet cùng tên từ mọi file
   ════════════════════════════════════════════════════════════════════ */

/** Ô rỗng của Excel về `null`; chuỗi rỗng cũng là null. `—` khác `0`. */
function cell(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object') {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (v.result !== undefined) return cell(v.result);   // ô công thức
    if (v.text !== undefined) return cell(v.text);       // rich text / hyperlink
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text).join('');
    return null;
  }
  if (typeof v === 'string') {
    const s = v.replace(/​|﻿/g, '').trim();
    return s === '' || s === '—' || s === '-' ? null : s;
  }
  return v;
}

/** Quét đệ quy data_input/ — trả về đường dẫn TƯƠNG ĐỐI, xếp theo alphabet.
 *  Thứ tự này quyết định ai thắng khi trùng khoá: file đọc SAU thắng.
 *  `01_master` < `02_snapshot` < `monthly/…` nên số liệu tháng luôn đè lên bản khai chung. */
async function listWorkbooks(dir, base = '') {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) { out.push(...(await listWorkbooks(path.join(dir, e.name), rel))); continue; }
    if (!e.name.toLowerCase().endsWith('.xlsx') || e.name.startsWith('~$')) continue;
    out.push(rel);
  }
  return out.sort((a, b) => a.localeCompare(b, 'en'));
}

/** `monthly/2026-08.xlsx` · `monthly/2026-08_v2.xlsx` → '2026-08'. Không có thì null. */
const monthFromName = (rel) => (path.basename(rel).match(/(\d{4})-(\d{2})/) || [])[0] ?? null;

async function readWorkbooks() {
  if (!existsSync(IN)) throw new Error(`Không thấy thư mục data_input/ tại ${IN}`);
  const files = await listWorkbooks(IN);
  if (!files.length) throw new Error('data_input/ chưa có file .xlsx nào');

  const tables = {};                            // { sheetName: [row, …] }
  const unknown = new Set();
  const stray = [];                             // dòng lạc tháng — báo ở chốt QA #14

  for (const f of files) {
    const fileMonth = monthFromName(f);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(IN, f));
    let n = 0;
    wb.eachSheet((ws) => {
      const name = ws.name.trim();
      if (name.startsWith('_HƯỚNG DẪN') || name.startsWith('_huong')) return;
      if (!SPEC[name]) unknown.add(name);

      const header = [];
      ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => {
        header[i - 1] = String(cell(c.value) ?? '').trim();
      });
      if (!header.filter(Boolean).length) return;

      const mc = SPEC[name]?.monthCol ?? null;
      const stampable = fileMonth && mc && mc !== 'date';

      const rows = [];
      ws.eachRow({ includeEmpty: false }, (row, idx) => {
        if (idx === 1) return;
        const o = {};
        let any = false;
        header.forEach((h, i) => {
          if (!h) return;
          const v = cell(row.getCell(i + 1).value);
          o[h] = v;
          if (v !== null) any = true;
        });
        if (!any) return;

        // ── Tháng lấy từ TÊN FILE ─────────────────────────────────────────
        // Đây là cơ chế khiến 'mỗi tháng chỉ cần thả một file' chạy được:
        // người nộp không phải gõ lại YYYY-MM vào từng dòng của 20 sheet.
        if (stampable) {
          if (o[mc] === null || o[mc] === undefined) o[mc] = fileMonth;
          else if (String(o[mc]).slice(0, 7) !== fileMonth) {
            stray.push(`${f} :: ${name} :: ${o[mc]}`);
          }
        }
        if (fileMonth && mc === 'date' && o.date && String(o.date).slice(0, 7) !== fileMonth) {
          stray.push(`${f} :: ${name} :: ${o.date}`);
        }
        rows.push(o);
      });
      if (!rows.length) return;
      (tables[name] ||= []).push(...rows);
      n += rows.length;
      vlog(`      ${f} :: ${name.padEnd(22)} ${rows.length} dòng`);
    });
    log(`   ✔ ${f.padEnd(30)} ${n.toLocaleString('vi-VN')} dòng`);
  }

  // ── Khử trùng theo khoá tự nhiên khai ở hợp đồng ────────────────────────
  // Nộp lại một tháng (file _v2) là THAY THẾ đúng những dòng đó, không cộng thêm.
  for (const [name, rows] of Object.entries(tables)) {
    const key = SPEC[name]?.key;
    if (!key?.length) continue;
    const before = rows.length;
    tables[name] = dedupe(rows, key);
    const dropped = before - tables[name].length;
    if (dropped) vlog(`      khử trùng ${name}: ${before} → ${tables[name].length} (−${dropped})`);
  }

  return { tables, unknown: [...unknown], stray, files };
}

/* ════════════════════════════════════════════════════════════════════
   2. TIỆN ÍCH
   ════════════════════════════════════════════════════════════════════ */
const T = (tables, name) => tables[name] ?? [];
const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const n0 = (v) => Number(v) || 0;
const nul = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));   // ô trống = null
const sum = (a, f) => a.reduce((s, r) => s + n0(f(r)), 0);
const div = (a, b) => (b ? a / b : null);          // chia 0 trả null, KHÔNG trả 0

function median(arr) {
  const a = arr.filter((x) => x !== null && !Number.isNaN(x)).sort((x, y) => x - y);
  if (!a.length) return 0;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Sheet `_stats` cho phép ghi đè con số tổng mà bảng đã cắt top-N không suy lại được.
 *  Giá trị dạng JSON (list/object) được giải mã ngược. */
function statsOf(tables) {
  const out = {};
  for (const r of T(tables, '_stats')) {
    const t = r.table, f = r.field;
    if (!t || !f) continue;
    let v = r.value;
    if (typeof v === 'string' && /^[[{]/.test(v)) {
      try { v = JSON.parse(v); } catch { /* để nguyên chuỗi */ }
    }
    (out[t] ||= {})[f] = v;
  }
  return out;
}
const applyStats = (obj, over) => (over ? { ...obj, ...over } : obj);

/** Khử trùng theo khoá tự nhiên — dòng sau thắng (file mới nộp đè bản cũ). */
function dedupe(rows, keys) {
  const m = new Map();
  for (const r of rows) m.set(keys.map((k) => r[k]).join(''), r);
  return [...m.values()];
}

const daysInMonth = (m) => {
  const [y, mm] = m.split('-').map(Number);
  return new Date(y, mm, 0).getDate();
};

/* ════════════════════════════════════════════════════════════════════
   3. KIỂM TRA SCHEMA — thay cho 9 bẫy của lane dữ liệu thô
   ════════════════════════════════════════════════════════════════════ */
const SCHEMA = {
  dim_store:   { req: ['code', 'brand', 'tier', 'name'], must: true },
  store_month: { req: ['month', 'store', 'net', 'guest', 'tc'], must: true },
  daily:       { req: ['date', 'store', 'net'], must: false },
  daily_party: { req: ['date', 'store', 'net', 'tc'], must: false },
  product:     { req: ['ma', 'name', 'qty', 'rev'], must: false },
  product_month: { req: ['month', 'store', 'ma', 'qty', 'rev'], must: false },
  daypart:     { req: ['month', 'daypart', 'net', 'tc'], must: false },
  heat:        { req: ['dow', 'hour_in', 'net'], must: false },
  channel:     { req: ['month', 'channel', 'net'], must: false },
  nature:      { req: ['month', 'nature', 'brand', 'rev'], must: false },
  identify:    { req: ['month', 'bills', 'id_bills'], must: false },
  recon:       { req: ['month', 'store', 'net'], must: false },
  dim_target:  { req: ['month', 'store', 'target'], must: false },
};

/* Bản chất CTKM đọc từ hợp đồng, KHÔNG gõ lại ở đây. Trước đây danh sách này là
   một hằng cứng và nó đã lệch với lane Python thật: thêm nhãn CARE ở Python thì
   loader vẫn báo "nhãn lạ" cho tới khi có người nhớ ra phải sửa cả file này. */
const NATURE_META = CONTRACT.$promo_nature.labels;
const NATURES = new Set(NATURE_META.map((n) => n.code));
const NATURE_RULES = CONTRACT.$promo_nature.rules.map((r) => ({
  nature: r.nature,
  partner: r.partner ?? null,
  re: r.re.map((x) => new RegExp(x)),
}));
const PARTNER = CONTRACT.$partner;

/** Chuan hoa ten de so khop — phai TRUNG KHOP monthly_lib.norm() ben Python. */
function normName(v) {
  return String(v ?? '')
    .normalize('NFKC')
    .replace(/[​﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Ten CTKM -> ban chat. Cung bang luat, cung thu tu voi lane Python.
 *
 *  Vi sao loader phai tu suy lai thay vi tin cot `nature` co san: sheet
 *  `campaigns` cua 02_snapshot.xlsx la anh chup do lane cu sinh ra, nature trong
 *  do dong cung theo luat CU. Sua luat o hop dong ma van doc cot cu thi bang
 *  Top 25 se hien nhan sai trong khi bieu do ben canh da hien nhan dung. */
function classifyNature(name) {
  const n = normName(name);
  if (!n) return null;
  for (const r of NATURE_RULES) if (r.re.some((x) => x.test(n))) return r.nature;
  return CONTRACT.$promo_nature.default;
}

/** Ten CTKM -> Ma DT neu CTKM thuoc ban chat PARTNER. Cung bang luat voi monthly_lib.classify_partner(). */
function classifyPartner(name) {
  const n = normName(name);
  if (!n) return null;
  for (const r of NATURE_RULES) {
    if (r.re.some((x) => x.test(n))) return r.nature === 'PARTNER' ? (r.partner ?? PARTNER.other.code) : null;
  }
  return null;
}
const TIERS = new Set(['flagship', 'core', 'satellite', 'popup']);

function validate(tables, stores, over, scan = {}) {
  const qa = [];
  const add = (no, name, ok, detail) => qa.push({ no, name, ok: !!ok, detail });

  // ❶ sheet bắt buộc + cột bắt buộc
  const missing = [];
  for (const [name, s] of Object.entries(SCHEMA)) {
    const rows = T(tables, name);
    if (!rows.length) { if (s.must) missing.push(`${name} (thiếu sheet)`); continue; }
    const have = new Set(Object.keys(rows[0]));
    const lack = s.req.filter((c) => !have.has(c));
    if (lack.length) missing.push(`${name}: thiếu cột ${lack.join(', ')}`);
  }
  add(1, 'Đủ sheet và cột bắt buộc', missing.length === 0,
      missing.length ? missing.join(' · ') : `${Object.keys(tables).length} sheet hợp lệ`);

  // ❷ mọi store trong số liệu phải có trong dim_store
  const known = new Set(Object.keys(stores));
  const unk = new Set();
  for (const name of ['store_month', 'daily', 'daily_party', 'zone', 'staff', 'recon', 'dwell', 'dim_target']) {
    for (const r of T(tables, name)) if (r.store && !known.has(r.store)) unk.add(r.store);
  }
  add(2, 'Mọi cửa hàng khớp dim_store', unk.size === 0,
      unk.size ? `chưa khai báo: ${[...unk].join(', ')}` : `${known.size} cửa hàng`);

  // ❸ tier hợp lệ
  const badTier = Object.values(stores).filter((s) => !TIERS.has(s.tier)).map((s) => s.code);
  add(3, 'tier hợp lệ (flagship/core/satellite/popup)', badTier.length === 0,
      badTier.length ? badTier.join(', ') : 'hợp lệ');

  // ❹ không trùng khoá month × store
  const sm = T(tables, 'store_month');
  const seen = new Map();
  const dup = [];
  for (const r of sm) {
    const k = `${r.month}|${r.store}`;
    if (seen.has(k)) dup.push(k); else seen.set(k, 1);
  }
  add(4, 'Không trùng khoá month × store', dup.length === 0,
      dup.length ? `${dup.length} khoá trùng — bản sau ghi đè` : `${sm.length} dòng duy nhất`);

  // ❺ net > 0 và guest/tc hợp lý
  const bad = sm.filter((r) => n0(r.net) <= 0 || n0(r.guest) < 0 || n0(r.tc) < 0);
  add(5, 'Giá trị doanh thu hợp lệ', bad.length === 0,
      bad.length ? `${bad.length} dòng net ≤ 0` : 'không có dòng bất thường');

  // ❻ chuỗi tháng liền mạch theo từng cửa hàng
  const byStore = {};
  for (const r of sm) (byStore[r.store] ||= []).push(r.month);
  const gaps = [];
  for (const [st, ms] of Object.entries(byStore)) {
    if (stores[st]?.tier === 'popup') continue;         // store đã đóng
    const s = [...new Set(ms)].sort();
    const idx = (m) => { const [y, mm] = m.split('-').map(Number); return y * 12 + mm; };
    for (let i = idx(s[0]); i <= idx(s.at(-1)); i++) {
      const y = Math.floor((i - 1) / 12), mm = ((i - 1) % 12) + 1;
      const m = `${y}-${String(mm).padStart(2, '0')}`;
      if (!s.includes(m)) gaps.push(`${st}:${m}`);
    }
  }
  add(6, 'Không có tháng thiếu trong chuỗi', gaps.length === 0,
      gaps.length ? gaps.slice(0, 8).join(' · ') : 'liền mạch');

  // ❼ đối soát rollup ↔ báo cáo tháng (bỏ tháng chưa trọn kỳ)
  const cov = Object.fromEntries(T(tables, 'coverage').map((r) => [r.month, r]));
  const rec = T(tables, 'recon').filter((r) => {
    const c = cov[r.month];
    return !c || n0(c.days_data) >= daysInMonth(r.month) - 1;
  });
  const off = rec.filter((r) => {
    const d = div(n0(r.net_bill) - n0(r.net), n0(r.net));
    return d !== null && Math.abs(d) >= 0.005;
  });
  add(7, 'Rollup khớp báo cáo tháng (<0,5%)', off.length === 0,
      rec.length ? `${rec.length - off.length}/${rec.length} dòng khớp` : 'chưa có sheet recon');

  // ❽ độ phủ giá vốn — ưu tiên số khai ở _stats vì sheet product có thể đã cắt top-N
  const pr = T(tables, 'product');
  const revAll = sum(pr, (r) => r.rev);
  const revCov = sum(pr.filter((r) => num(r.cogs) !== null && n0(r.cogs) > 0), (r) => r.rev);
  const declared = num(over?.meta?.cogs_coverage);
  const covPct = declared ?? div(revCov, revAll) ?? 0;
  add(8, 'Độ phủ giá vốn ≥ 90%', covPct >= 0.9,
      `hiện ${(covPct * 100).toFixed(1)}% doanh thu món` + (declared !== null ? ' (khai ở _stats)' : ''));

  // ❾ nhãn bản chất CTKM hợp lệ
  const badNat = [...new Set(T(tables, 'nature').map((r) => r.nature).filter((x) => x && !NATURES.has(x)))];
  add(9, 'Nhãn bản chất CTKM hợp lệ', badNat.length === 0,
      badNat.length ? `nhãn lạ: ${badNat.join(', ')}` : `${NATURES.size} nhãn chuẩn`);

  /* ⓯ khối POS phụ phải khớp store_month của CÙNG tháng
     Đây là cái bẫy đã bắt được T8/2026: store_month lấy từ file tracking (đủ 31 ngày)
     trong khi daypart/channel còn là bản cũ dựng từ export thiếu ngày. Hai khối
     lệch nhau 49,5% mà không có chốt nào kêu — biểu đồ M3 im lặng vẽ sai một nửa. */
  const netOf = (rows) => {
    const m = {};
    for (const r of rows) m[r.month] = (m[r.month] ?? 0) + n0(r.net);
    return m;
  };
  const smNet = netOf(sm);
  const drift = [];
  for (const [name, rows] of [['daypart', T(tables, 'daypart')], ['channel', T(tables, 'channel')]]) {
    if (!rows.length) continue;
    for (const [m, v] of Object.entries(netOf(rows))) {
      const base = smNet[m];
      if (!base) continue;
      const d = (v - base) / base;
      if (Math.abs(d) > 0.02) drift.push(`${name}·${m}: ${(d * 100).toFixed(1)}%`);
    }
  }
  add(15, 'Khối POS phụ khớp store_month (<2%)', drift.length === 0,
      drift.length ? drift.slice(0, 6).join(' · ') : `${Object.keys(smNet).length} tháng khớp`);

  /* ❿ hợp đồng file: sheet lạ và dòng lạc tháng
     Dòng lạc tháng = dòng nằm trong monthly/2026-08.xlsx nhưng cột month ghi tháng khác.
     Hầu như luôn là copy-paste sót, và nó âm thầm nhân đôi số của tháng bị chép nhầm. */
  const { unknown = [], stray = [] } = scan;
  const ok14 = !unknown.length && !stray.length;
  add(14, 'Hợp đồng file: sheet quen · dòng đúng tháng của file', ok14,
      ok14 ? `${Object.keys(tables).length} sheet khớp data_contract.json`
           : [unknown.length && `sheet chưa khai: ${unknown.join(', ')}`,
              stray.length && `${stray.length} dòng lạc tháng — ${stray.slice(0, 3).join(' · ')}`]
             .filter(Boolean).join(' · '));

  /* ⓰ hai lane phân loại CTKM phải cho cùng kết quả
     Bảng luật nằm ở data_contract.json, nhưng nó được THI HÀNH hai lần: một lần
     bằng Python khi dựng fact_promo_day, một lần bằng JS ngay tại file này. Hai
     engine regex không giống nhau tuyệt đối (`` cạnh ký tự có dấu là ví dụ),
     nên phải có chốt canh. `nature` trong fact là kết quả của Python; ở đây phân
     loại lại `name_pos` bằng JS rồi đối chiếu. Lệch một dòng là báo ngay. */
  const fpd = T(tables, 'fact_promo_day');
  const mismatch = [];
  const seenName = new Set();
  for (const r of fpd) {
    if (!r.name_pos || seenName.has(r.name_pos)) continue;
    seenName.add(r.name_pos);
    const js = classifyNature(r.name_pos);
    if (r.nature && js !== r.nature) mismatch.push(`${r.name_pos}: py=${r.nature} js=${js}`);
  }
  add(16, 'Phân loại CTKM: lane Python ≡ lane JS', mismatch.length === 0,
      mismatch.length ? mismatch.slice(0, 4).join(' · ')
                      : `${seenName.size} tên CTKM cho cùng kết quả`);

  /* ⓱ Đối tác: phần nhận qua tên CTKM của fact_partner PHẢI bằng đúng bản chất PARTNER
     của fact_promo_day, từng tháng. Hai bảng dựng cùng lúc từ cùng bảng kê, cùng luật —
     lệch là có hoá đơn đối tác bị rơi (hoặc bị tính hai lần) giữa M7 và M9. */
  const fpt = T(tables, 'fact_partner');
  if (fpt.length) {
    const a = {}, b = {};
    for (const r of fpt) if (r.basis === 'CTKM') a[r.month] = n0(a[r.month]) + n0(r.net);
    for (const r of fpd) if (classifyNature(r.name_pos) === 'PARTNER' && n0(r.bills)) {
      const m = String(r.date).slice(0, 7);
      b[m] = n0(b[m]) + n0(r.net);
    }
    const ms = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    const bad = ms.filter((m) => Math.abs(n0(a[m]) - n0(b[m])) > 1);
    const badName = [...new Set(fpt.filter((r) => r.basis === 'CTKM' && r.camp && classifyPartner(r.camp) !== r.partner)
      .map((r) => `${r.camp}: py=${r.partner} js=${classifyPartner(r.camp)}`))];
    add(17, 'Đối tác: fact_partner (CTKM) ≡ bản chất PARTNER · Python ≡ JS', !bad.length && !badName.length,
        bad.length ? bad.slice(0, 3).map((m) => `${m}: ${Math.round(n0(a[m]))} ≠ ${Math.round(n0(b[m]))}`).join(' · ')
          : badName.length ? badName.slice(0, 3).join(' · ')
          : `${ms.length} tháng khớp từng đồng · ${new Set(fpt.map((r) => r.partner)).size} đối tác`);
  }

  return { qa, covPct };
}

/* ════════════════════════════════════════════════════════════════════
   4. DỰNG data.json  (khối POS)
   ════════════════════════════════════════════════════════════════════ */
/* ════════════════════════════════════════════════════════════════════
   M3 · CÔNG SUẤT & KÊNH BÁN — gói cấp hoá đơn theo tháng × cửa hàng (thêm 27/11/2026)
   Luật ở data_contract.json → $m3. Mọi khối dựng từ CÙNG một danh sách hoá đơn
   (tools/build_month.py → m3_sheets) nên Σ kênh = Σ PTTT = Σ khung giờ = Σ thứ×giờ.
   Phần bảng kê lệch báo cáo doanh thu ngày (nguồn M1) đi thành dòng `adj` riêng —
   không vá số trong view (NT1/NT2), không giấu.
   ════════════════════════════════════════════════════════════════════ */
function buildM3(tables, store_month, daily, qaAdd) {
  const C = CONTRACT.$m3 ?? {};
  const ch = T(tables, 'm3_channel');
  if (!ch.length) return null;
  const lc = (v) => normName(v);
  const payRules = (C.pay_rules ?? []).map((r) => ({ re: new RegExp(r.re, 'u'), group: r.group }));
  const corpNorm = (C.corp_name_norm ?? []).map(([a, b]) => [new RegExp(a, 'giu'), b]);
  const payGroup = (p) => {
    const n = lc(p);
    for (const r of payRules) if (r.re.test(n)) return r.group;
    return null;
  };
  const payLabel = (p, g) => {
    let s = String(p ?? '').trim();
    if (g === 'CORP_DEBT') for (const [re, b] of corpNorm) s = s.replace(re, b);
    return s.trim() || '(không ghi)';
  };
  const alias = new Map((C.staff_alias ?? []).map((a) => [`${a.store}|${a.from}`, a.to]));

  const pay = [], unmapped = new Set();
  for (const r of T(tables, 'payment')) {
    const g = payGroup(r.pttt);
    if (!g) unmapped.add(r.pttt);
    pay.push([r.month, r.store, g ?? 'UNMAPPED', payLabel(r.pttt, g), n0(r.net), n0(r.tc)]);
  }
  // Đối soát với M1: store_month (báo cáo doanh thu ngày) − Σ bảng kê, từng tháng × cửa hàng
  const bill = {};
  for (const r of ch) {
    const k = `${r.month}|${r.store}`;
    const o = (bill[k] ||= { net: 0, tc: 0, guest: 0 });
    o.net += n0(r.net); o.tc += n0(r.tc); o.guest += n0(r.guest);
  }
  const m3Months = new Set(ch.map((r) => r.month));
  const adj = [];
  for (const r of store_month) {
    if (!m3Months.has(r.month)) continue;
    const b = bill[`${r.month}|${r.store}`] ?? { net: 0, tc: 0, guest: 0 };
    const d = [r.net - b.net, r.tc - b.tc, r.guest - b.guest];
    if (d.some((x) => Math.abs(x) > 0.5)) adj.push([r.month, r.store, ...d.map((x) => Math.round(x))]);
  }
  for (const k of Object.keys(bill)) {
    const [m, s] = k.split('|');
    if (!store_month.some((r) => r.month === m && r.store === s))
      adj.push([m, s, -Math.round(bill[k].net), -bill[k].tc, -bill[k].guest]);
  }
  // Ngày có dữ liệu (nguồn M1) — mặt nạ bit ngày-trong-tháng, để cộng hợp nhiều cửa hàng
  const mask = {};
  for (const r of daily) {
    if (!(r.net > 0)) continue;
    const m = r.date.slice(0, 7), d = Number(r.date.slice(8, 10));
    const k = `${m}|${r.store}`;
    mask[k] = (mask[k] ?? 0) | (1 << (d - 1));
  }
  const svcKnown = new Set((C.service ?? []).filter((s) => s.code !== C.service_default).map((s) => s.code));
  const svcBad = ch.filter((r) => !svcKnown.has(r.service));
  qaAdd(18, 'M3: mỗi HĐ đúng 1 kênh phục vụ · mọi PTTT thuộc nhóm',
    !svcBad.length && !unmapped.size,
    [svcBad.length ? `${sum(svcBad, (r) => r.tc)} HĐ chưa phân loại kênh (${[...new Set(svcBad.map((r) => r.chan_raw))].join(', ')})` : '',
     unmapped.size ? `PTTT chưa map nhóm: ${[...unmapped].slice(0, 5).join(' · ')}` : '',
     adj.length ? `${adj.length} ô tháng×CH bảng kê ≠ DT ngày (dòng đối soát)` : ''].filter(Boolean).join(' · ')
      || `${sum(ch, (r) => r.tc).toLocaleString('vi-VN')} HĐ · ${pay.length} dòng PTTT đã map`);

  return {
    cfg: {
      net_label: C.net_label, daypart: C.daypart, service: C.service, source: C.source,
      pay_groups: C.pay_groups, cash_group: C.cash_group, fees: C.fees, dwell: C.dwell,
      guest_party_min: CONTRACT.$guest_segment?.party_min_guests ?? 10,
    },
    channel: ch.map((r) => [r.month, r.store, r.seg, r.service, r.source, r.chan_raw, n0(r.net), n0(r.tc), n0(r.guest), n0(r.commission)]),
    daypart: T(tables, 'm3_daypart').map((r) => [r.month, r.store, r.seg, r.daypart, n0(r.net), n0(r.tc), n0(r.guest)]),
    heat: T(tables, 'm3_heat').map((r) => [r.month, r.store, r.seg, n0(r.dow), n0(r.hour_in), n0(r.net), n0(r.tc)]),
    dwell: T(tables, 'm3_dwell').map((r) => [r.month, r.store, r.seg, n0(r.n), n0(r.sum_min), n0(r.n_over), n0(r.n_invalid), String(r.hist ?? '')]),
    zone: T(tables, 'm3_zone').map((r) => [r.month, r.store, r.service, String(r.zone ?? '').trim(), n0(r.net), n0(r.tc)]),
    staff: T(tables, 'm3_staff').map((r) => {
      const nm = String(r.staff ?? '').trim();
      return [r.month, r.store, alias.get(`${r.store}|${nm}`) ?? nm, n0(r.net), n0(r.tc), n0(r.guest)];
    }),
    cap: T(tables, 'm3_cap').map((r) => [r.month, r.store, n0(r.tables), n0(r.days)]),
    pay,
    adj,
    days: Object.entries(mask).map(([k, v]) => [...k.split('|'), v]),
    unmapped_pay: [...unmapped],
  };
}

function buildHub(tables, over, scan) {
  const stores = {};
  for (const r of T(tables, 'dim_store')) {
    if (!r.code) continue;
    stores[r.code] = {
      code: r.code, brand: r.brand, tier: r.tier,
      name: r.name, open: r.open ? String(r.open).slice(0, 7) : '',
    };
  }

  const { qa, covPct } = validate(tables, stores, over, scan);

  // ---- store_month + chỉ số dẫn xuất (NT2: tính đúng một lần, ở đây) ----
  const store_month = dedupe(T(tables, 'store_month'), ['month', 'store']).map((r) => ({
    month: r.month, store: r.store,
    net: n0(r.net), guest: n0(r.guest), tc: n0(r.tc),
    gross: num(r.gross), disc: num(r.disc), voucher: num(r.voucher),
    ta: div(n0(r.net), n0(r.guest)),
    aov: div(n0(r.net), n0(r.tc)),
    brand: stores[r.store]?.brand ?? null,
    tier: stores[r.store]?.tier ?? null,
  })).sort((a, b) => a.month.localeCompare(b.month) || a.store.localeCompare(b.store));

  const months = [...new Set(store_month.map((r) => r.month))].sort();
  const days = Object.fromEntries(months.map((m) => [m, daysInMonth(m)]));

  // ---- coverage: ưu tiên sheet khai báo, không có thì suy từ daily ----
  const daily = T(tables, 'daily').map((r) => ({
    date: String(r.date).slice(0, 10), store: r.store,
    net: n0(r.net), guest: n0(r.guest), tc: n0(r.tc),
  }));
  // Phần KHÁCH TIỆC của daily (HĐ ≥ $guest_segment.party_min_guests khách).
  // Khách lẻ = daily − daily_party — màn hình M1 tự trừ, không lưu bản thứ hai.
  const daily_party = T(tables, 'daily_party').map((r) => ({
    date: String(r.date).slice(0, 10), store: r.store,
    net: n0(r.net), guest: n0(r.guest), tc: n0(r.tc),
  })).sort((a, b) => a.date.localeCompare(b.date) || a.store.localeCompare(b.store));
  const coverage = {};
  for (const r of T(tables, 'coverage')) {
    const dm = n0(r.days_month) || daysInMonth(r.month);
    coverage[r.month] = {
      days_data: n0(r.days_data), days_month: dm,
      first: r.first ?? null, last: r.last ?? null,
      partial: n0(r.days_data) < dm - 1,
    };
  }
  for (const m of months) {
    if (coverage[m]) continue;
    const ds = [...new Set(daily.filter((d) => d.date.startsWith(m)).map((d) => d.date))].sort();
    const dm = days[m];
    coverage[m] = ds.length
      ? { days_data: ds.length, days_month: dm, first: ds[0], last: ds.at(-1), partial: ds.length < dm - 1 }
      : { days_data: dm, days_month: dm, first: null, last: null, partial: false };
  }

  // ---- product + menu engineering (cắt tại TRUNG VỊ của nhóm có giá vốn) ----
  const product = T(tables, 'product').map((r) => {
    const rev = n0(r.rev), cogs = num(r.cogs);
    const has = cogs !== null && cogs > 0;
    return {
      ma: r.ma, name: r.name, cat: r.cat ?? null, grp: r.grp ?? null,
      qty: n0(r.qty), rev, cogs: has ? cogs : 0, has_cogs: has,
      cm: has ? rev - cogs : null,
      cm_pct: has && rev > 0 ? (rev - cogs) / rev : null,
    };
  }).sort((a, b) => b.rev - a.rev);

  // Trung vị cắt ma trận: ưu tiên số khai ở _stats — sheet product có thể đã cắt top-N,
  // tính lại trên tập đã cắt sẽ đẩy trung vị lên và xếp sai hạng món.
  const withCogs = product.filter((p) => p.has_cogs && p.qty > 0);
  const qMed = num(over.menu_median?.qty) ?? median(withCogs.map((p) => p.qty));
  const mMed = num(over.menu_median?.cm_pct) ?? median(withCogs.map((p) => p.cm_pct));
  for (const p of product) {
    if (!p.has_cogs || p.cm_pct === null) { p.mclass = 'Chưa xếp hạng'; continue; }
    const hq = p.qty >= qMed, hm = p.cm_pct >= mMed;
    p.mclass = hq && hm ? 'Star' : hq ? 'Plow-horse' : hm ? 'Puzzle' : 'Dog';
  }

  const px = product.filter((p) => p.cat !== 'NO SERVICE CHARGE');
  const totRev = sum(px, (p) => p.rev);
  const n20 = Math.max(1, Math.round(px.length * 0.2));
  let acc = 0, n80 = 0;
  for (const p of px) { acc += p.rev; n80++; if (acc / totRev >= 0.8) break; }
  const slow = px.filter((p) => p.qty < 10 * months.length);
  const cls = {}, cls_rev = {};
  for (const p of px) { cls[p.mclass] = (cls[p.mclass] ?? 0) + 1; cls_rev[p.mclass] = (cls_rev[p.mclass] ?? 0) + p.rev; }

  const product_stat = applyStats({
    sku: px.length, sku_cogs: px.filter((p) => p.has_cogs).length,
    rev: totRev, rev20: div(sum(px.slice(0, n20), (p) => p.rev), totRev) ?? 0,
    n20, n80, slow: slow.length, slow_rev: div(sum(slow, (p) => p.rev), totRev) ?? 0,
    cls, cls_rev, months: months.length,
  }, over.product_stat);

  // ---- gộp theo loại món / nhóm món ----
  // Ưu tiên sheet khai sẵn (tính trên TOÀN BỘ SKU); không có thì suy từ sheet product.
  const rollup = (key, sheetName) => {
    const declared = T(tables, sheetName);
    if (declared.length) {
      return declared.map((r) => ({ [key]: r[key], qty: n0(r.qty), rev: n0(r.rev) }))
        .sort((a, b) => b.rev - a.rev);
    }
    const m = new Map();
    for (const p of product) {
      const k = p[key] ?? '(không rõ)';
      const o = m.get(k) ?? { [key]: k, qty: 0, rev: 0 };
      o.qty += p.qty; o.rev += p.rev; m.set(k, o);
    }
    return [...m.values()].sort((a, b) => b.rev - a.rev);
  };

  // ---- M2 theo tháng × cửa hàng: bộ lọc brand · phạm vi · kỳ lọc được thật ----
  // `product` ở trên là bảng LUỸ KẾ toàn chuỗi (top-700) — chỉ còn nuôi product_stat cho
  // các màn tổng quan. M2 tự gộp từ product_month theo bộ lọc. Dòng nén thành mảng
  // [tháng, cửa hàng, món, qty, rev, cogs] vì ~1.400 dòng/tháng × N tháng.
  const pmRows = T(tables, 'product_month').filter((r) => r.month && r.store && r.ma);
  const pmMonths = [...new Set(pmRows.map((r) => String(r.month).slice(0, 7)))].sort();
  const pmStores = [...new Set(pmRows.map((r) => r.store))].sort();
  const itemIdx = new Map();
  const items = [];
  for (const r of [...pmRows].sort((a, b) => String(a.month).localeCompare(String(b.month)))) {
    let i = itemIdx.get(r.ma);
    if (i === undefined) { i = items.length; itemIdx.set(r.ma, i); items.push({ ma: r.ma }); }
    // Tên / nhóm theo kỳ MỚI NHẤT — menu đổi tên món giữa các tháng.
    Object.assign(items[i], { name: r.name ?? items[i].name ?? r.ma, cat: r.cat ?? items[i].cat ?? null,
                              grp: r.grp ?? items[i].grp ?? null });
  }
  const mI = new Map(pmMonths.map((m, i) => [m, i]));
  const sI = new Map(pmStores.map((s, i) => [s, i]));
  const productBundle = {
    months: pmMonths,
    stores: pmStores,
    items,
    rows: pmRows.map((r) => [mI.get(String(r.month).slice(0, 7)), sI.get(r.store), itemIdx.get(r.ma),
                             n0(r.qty), n0(r.rev), num(r.cogs)]),
  };

  // ---- dwell: dòng không có store là số toàn chuỗi ----
  const dwRows = T(tables, 'dwell');
  const chain = dwRows.find((r) => !r.store);
  const dwell_store = dwRows.filter((r) => r.store)
    .map((r) => ({ store: r.store, dwell: num(r.mean) }))
    .sort((a, b) => (b.dwell ?? 0) - (a.dwell ?? 0));
  const dwell = chain
    ? { n: n0(chain.n), mean: num(chain.mean), median: num(chain.median) }
    : { n: dwell_store.length, mean: median(dwell_store.map((d) => d.dwell)), median: null };

  const identify = T(tables, 'identify').map((r) => ({
    month: r.month, bills: n0(r.bills), id_bills: n0(r.id_bills), items: num(r.items),
    rate: div(n0(r.id_bills), n0(r.bills)) ?? 0,
  })).sort((a, b) => a.month.localeCompare(b.month));
  // Đếm dòng đã xử lý suy từ chính dữ liệu. Bản trước khai cứng ở `_stats`, nên
  // thẻ đếm ở tab D1 đóng băng ở kỳ mà lane cũ chạy lần cuối.
  const rowsBill = sum(identify, (r) => r.bills) || null;
  const rowsItem = identify.some((r) => r.items !== null)
    ? sum(identify, (r) => r.items) : null;

  const repeat = T(tables, 'repeat').map((r) => ({ label: r.label, n: n0(r.n) }));
  const totCust = sum(repeat, (r) => r.n);
  const rep2 = sum(repeat.filter((r) => !/^1 /.test(String(r.label))), (r) => r.n);
  const repeat_stat = applyStats(
    { customers: totCust, repeat: rep2, rate: div(rep2, totCust) ?? 0, max: null },
    over.repeat_stat);

  const D = {
    meta: applyStats({
      built: new Date().toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }),
      months, latest: months.at(-1) ?? null,
      cogs_coverage: Number(covPct.toFixed(4)),
      source: 'data_input/**/*.xlsx (L1-processed)',
      rows_item: rowsItem, rows_bill: rowsBill,
    }, over.meta),
    qa,
    stores,
    core7: Object.values(stores).filter((s) => ['core', 'flagship'].includes(s.tier)).map((s) => s.code),
    days,
    coverage,
    store_month,
    daily: daily.sort((a, b) => a.date.localeCompare(b.date)),
    daily_party,
    guest_segment: {
      party_min_guests: CONTRACT.$guest_segment.party_min_guests,
      min_sample_bills: CONTRACT.$guest_segment.min_sample_bills,
      labels: CONTRACT.$guest_segment.labels,
    },
    daypart: T(tables, 'daypart').map((r) => ({
      month: r.month, store: r.store ?? null, daypart: r.daypart, net: n0(r.net), tc: n0(r.tc), guest: n0(r.guest),
    })),
    daypart_order: [...new Set(T(tables, 'daypart').map((r) => r.daypart))].filter(Boolean),
    // heat · payment: tháng × cửa hàng — tách sang capacity.json ở main() (chỉ M3 tải).
    // heat nén mảng [tháng, cửa hàng, dow, giờ, net, tc]: ~750 ô/tháng.
    capacity: {
      heat: T(tables, 'heat').map((r) => [r.month ?? null, r.store ?? null, n0(r.dow), n0(r.hour_in), n0(r.net), n0(r.tc)]),
      payment: T(tables, 'payment').map((r) => ({
        month: r.month ?? null, store: r.store ?? null, pttt: r.pttt, net: n0(r.net), tc: n0(r.tc),
      })),
      // M3 bản Tài chính (27/11/2026) — gói cấp hoá đơn tháng × cửa hàng, xem buildM3()
      m3: buildM3(tables, store_month, daily,
        (no, name, ok, detail) => qa.push({ no, name, ok: !!ok, detail })),
    },
    channel: T(tables, 'channel').map((r) => ({
      month: r.month, store: r.store ?? null, channel: r.channel, net: n0(r.net), tc: n0(r.tc),
    })),
    menu_median: { qty: qMed, cm_pct: mMed },
    product,
    product_bundle: productBundle,
    product_stat,
    category: rollup('cat', 'category'),
    group: rollup('grp', 'group').slice(0, 30),
    cogs_cov: T(tables, 'cogs_cov').map((r) => ({
      month: r.month, rev: n0(r.rev), rev_cov: n0(r.rev_cov),
      sku: n0(r.sku), sku_cov: n0(r.sku_cov),
      pct: div(n0(r.rev_cov), n0(r.rev)) ?? 0,
    })).sort((a, b) => a.month.localeCompare(b.month)),
    cogs_flags: T(tables, 'dim_cogs')
      .filter((r) => num(r.pct) !== null)
      .sort((a, b) => n0(b.pct) - n0(a.pct)).slice(0, 12)
      .map((r) => ({ brand: r.brand, ma: r.ma, name: r.name, cogs: n0(r.cogs), pct: n0(r.pct) })),
    bom_stat: applyStats({
      rows: T(tables, 'dim_cogs').length,
      codes: new Set(T(tables, 'dim_cogs').map((r) => r.ma)).size,
      over45: T(tables, 'dim_cogs').filter((r) => n0(r.pct) > 0.45).length,
      loss: T(tables, 'dim_cogs').filter((r) => n0(r.pct) >= 1).length,
      nocost: T(tables, 'dim_cogs').filter((r) => !n0(r.cogs)).length,
    }, over.bom_stat),
    /* Nhãn, màu và THỨ TỰ hiển thị của bản chất CTKM đi kèm dữ liệu, để màn hình
       không phải khai lại lần nữa. Thêm một bản chất = sửa data_contract.json,
       không đụng tới .tsx. */
    nature_meta: NATURE_META,
    /* Doanh thu gắn CTKM theo bản chất — CÙNG ĐỊNH NGHĨA với M7.2 và store_month:
       `rev` = Σ Tổng tiền CẢ hoá đơn gắn tên CTKM (bảng kê hoá đơn, gồm VAT/phí) · `disc` = giảm giá + phiếu GG
       · `bills` = số hoá đơn. Tháng có fact_promo_day dùng số cấp hoá đơn; sheet `nature` (Thành tiền dòng món,
       trước VAT) chỉ còn làm dự phòng cho tháng chưa có bảng kê — hai nền này KHÔNG so được với nhau. */
    nature: (() => {
      const fpd = T(tables, 'fact_promo_day');
      const billMonths = new Set(fpd.map((r) => String(r.date).slice(0, 7)));
      const m = {};
      for (const r of fpd) {
        const month = String(r.date).slice(0, 7);
        const nature = classifyNature(r.name_pos) ?? r.nature;
        const k = `${month}|${nature}|${r.brand}`;
        const x = (m[k] ||= { month, nature, brand: r.brand, rev: 0, disc: 0, bills: 0, basis: 'BILL' });
        x.rev += n0(r.net); x.disc += n0(r.disc) + n0(r.voucher); x.bills += n0(r.bills);
      }
      /* Đối tác = Aggregator + Partner: hoá đơn nền tảng KHÔNG gắn CTKM đối tác (Nguồn/PTTT Grab ·
         báo cáo Dining City) cộng vào PARTNER để thẻ M7 bằng đúng tổng M9. Hoá đơn Grab có gắn CTKM
         khác (quà sinh nhật…) được RÚT khỏi bản chất của CTKM đó — một hoá đơn chỉ nằm ở một ô. */
      for (const r of buildPartner(tables).rows) {
        if (r.basis === 'CTKM' || r.basis === 'PHI') continue;
        const move = (nat, sign) => {
          const k = `${r.month}|${nat}|${r.brand}`;
          const x = (m[k] ||= { month: r.month, nature: nat, brand: r.brand, rev: 0, disc: 0, bills: 0, basis: 'BILL' });
          x.rev += sign * r.net; x.disc += sign * (r.disc + r.voucher); x.bills += sign * r.bills;
        };
        move('PARTNER', 1);
        const from = r.camp ? classifyNature(r.camp) : null;
        if (from && from !== 'PARTNER') move(from, -1);
      }
      const legacy = T(tables, 'nature').filter((r) => !billMonths.has(r.month)).map((r) => ({
        month: r.month, nature: r.nature, brand: r.brand, rev: n0(r.rev), disc: n0(r.disc), bills: n0(r.bills), basis: 'ITEM',
      }));
      return [...Object.values(m), ...legacy].sort((a, b) => (a.month + a.nature + a.brand).localeCompare(b.month + b.nature + b.brand));
    })(),
    /* CTKM theo THÁNG × tên × brand — cùng định nghĩa với M7.2: `net` = Σ Tổng tiền CẢ hoá đơn gắn
       tên CTKM (gồm VAT) · `disc` = giảm giá + chiết khấu · `voucher` = phần trả bằng phiếu GG.
       Thay cho `campaigns` (doanh thu chạm theo THÀNH TIỀN dòng món, không lọc được theo tháng). */
    promo_month: Object.values(T(tables, 'fact_promo_day').reduce((m, r) => {
      if (!n0(r.bills)) return m;
      const month = String(r.date).slice(0, 7);
      const k = `${month}|${r.name_pos}|${r.brand}`;
      const x = (m[k] ||= { month, name: r.name_pos, brand: r.brand, nature: classifyNature(r.name_pos) ?? r.nature,
        bills: 0, net: 0, disc: 0, voucher: 0 });
      x.bills += n0(r.bills); x.net += n0(r.net); x.disc += n0(r.disc); x.voucher += n0(r.voucher);
      return m;
    }, {})),
    campaigns: T(tables, 'campaigns').map((r) => ({
      name: r.name, nature: classifyNature(r.name) ?? r.nature, brand: r.brand,
      rev: n0(r.rev), bills: n0(r.bills),
    })).sort((a, b) => b.rev - a.rev),
    staff: T(tables, 'staff').map((r) => ({
      store: r.store, name: r.name, net: n0(r.net), tc: n0(r.tc), guest: n0(r.guest),
      aov: div(n0(r.net), n0(r.tc)),
    })).sort((a, b) => b.net - a.net),
    zone: T(tables, 'zone').map((r) => ({
      store: r.store, zone: r.zone, net: n0(r.net), tc: n0(r.tc),
    })).sort((a, b) => b.net - a.net),
    dwell,
    dwell_store,
    // Cấp lọc tối đa từng module (data_contract.json → $filter_level) — thanh lọc chung đọc để báo cấp lọc.
    filter_level: CONTRACT.$filter_level?.modules ?? {},
    identify,
    repeat,
    repeat_stat,
    ...buildBooking(tables),
    target: dedupe(T(tables, 'dim_target'), ['month', 'store'])
      .map((r) => ({ month: r.month, store: r.store, target: n0(r.target) })),
    recon: T(tables, 'recon').map((r) => ({
      month: r.month, store: r.store,
      net: n0(r.net), net_item: num(r.net_item), net_bill: num(r.net_bill),
      tc: num(r.tc), tc_bill: num(r.tc_bill),
      guest: num(r.guest), guest_bill: num(r.guest_bill),
      // Chưa đối soát ≠ lệch 100%: bỏ trống net_bill thì d_bill là null, không phải −1.
      // Bản trước dùng n0() nên tháng chưa chạy bảng kê hiện thành 'lệch −100%'.
      d_bill: num(r.net_bill) === null ? null : div(n0(r.net_bill) - n0(r.net), n0(r.net)),
    })),
  };
  return D;
}

/* ════════════════════════════════════════════════════════════════════
   4b. KHỐI BOOKING TIỆC & SỰ KIỆN  (nuôi màn hình M10)
   ════════════════════════════════════════════════════════════════════

   Ba nguồn, MỘT phễu:
     ads_campaign_detail (funnel = 'booking')  → chi phí · hiển thị · click · hội thoại/lead form
     social_month (code ∈ $booking.ads.pages)   → fanpage chuyên tiệc (NEC): liên hệ, tin nhắn
     booking                                     → lead Sales ghi sổ · chốt · doanh thu

   Grain `booking`: tháng NHẬN LEAD × tháng DIỄN RA × cửa hàng × phân khúc × loại ×
   nguồn × trạng thái. Nối ba nguồn theo THÁNG NHẬN LEAD — tháng chi tiền ads mới sinh
   ra lead đó. Không nối được tới từng khách (sổ Sales không ghi mã hội thoại).

   Mọi luật (chốt là gì · đặt bàn nhỏ · ads nào là booking) ở data_contract.json →
   $booking. ETL đã gắn nhãn `stage` · `seg`; ở đây chỉ dự phòng cho sheet khai tay. */
const BK = CONTRACT.$booking;
const BK_STAGE = new Map(BK.stages.flatMap((s) => s.match.map((m) => [m, s.code])));
const BK_PAGES = new Set(BK.ads.pages.map((x) => x.toUpperCase()));
const stageOf = (status) => BK_STAGE.get(normName(status)) ?? BK.stage_default;

function buildBooking(tables) {
  const booking = T(tables, 'booking').map((r) => ({
    month: r.month, ev_month: r.ev_month ?? null,
    ev_month_plan: r.ev_month_plan ?? r.ev_month ?? null,   // THÊM 05/11/2026: trục tháng diễn ra của M10
    store: r.store ?? null, brand: r.brand ?? null, outlet: r.outlet ?? null,
    seg: r.seg ?? 'event', etype: r.etype ?? null, source: r.source ?? null,
    status: r.status ?? null, stage: r.stage ?? stageOf(r.status),
    lost_reason: r.lost_reason ?? null,
    leads: n0(r.leads), guests: n0(r.guests),
    exp: n0(r.exp), exp_n: num(r.exp_n) ?? (n0(r.exp) > 0 ? n0(r.leads) : 0),
    closed: n0(r.closed), closed_n: num(r.closed_n) ?? (n0(r.closed) > 0 ? n0(r.leads) : 0),
    inq_est: n0(r.inq_est),
  })).filter((r) => r.month);

  const booking_ads = T(tables, 'ads_campaign_detail')
    .filter((r) => r.funnel === 'booking')
    .map((r) => ({
      month: r.month, campaign: r.campaign, page: r.page ?? null, brand: r.brand ?? null,
      rkind: r.rkind ?? BK.result_default,
      spend: n0(r.spend), impr: n0(r.impr), reach: n0(r.reach), clicks: n0(r.clicks), result: n0(r.result),
    }))
    .sort((a, b) => String(a.month).localeCompare(String(b.month)) || b.spend - a.spend);

  /* Tháng chưa có file Meta Ads: lấy từ Postgres M5.1 (scripts/build-booking-ads.mjs → booking_ads_api.json).
     Chỉ dùng khi sheet tháng đó KHÔNG có dòng ads booking — file Meta Ads về sau luôn thắng. */
  const ads_api_months = [];
  const apiFile = path.join(IN, 'booking_ads_api.json');
  if (existsSync(apiFile)) {
    const have = new Set(booking_ads.map((r) => r.month));
    for (const [month, v] of Object.entries(JSON.parse(readFileSync(apiFile, 'utf8')).months ?? {})) {
      if (have.has(month)) continue;
      ads_api_months.push(month);
      for (const c of v.campaigns) {
        booking_ads.push({
          month, campaign: c.campaign, page: c.page ?? null, brand: c.brand ?? null,
          rkind: c.rkind ?? BK.result_default,
          spend: n0(c.spend), impr: n0(c.impr), reach: 0, clicks: n0(c.clicks), result: n0(c.result),
        });
      }
    }
    booking_ads.sort((a, b) => String(a.month).localeCompare(String(b.month)) || b.spend - a.spend);
  }

  const booking_page = dedupe(T(tables, 'social_month'), ['month', 'platform', 'brand', 'page'])
    .filter((r) => BK_PAGES.has(String(r.code ?? '').toUpperCase()))
    .map((r) => ({
      month: r.month, code: String(r.code).toUpperCase(), page: r.page ?? null,
      views: num(r.views), reach: num(r.reach), engage: num(r.engage), clicks: num(r.clicks),
      profile_views: num(r.profile_views), follows: num(r.follows),
      contacts: num(r.contacts), msgs: num(r.msgs),
    }))
    .sort((a, b) => String(a.month).localeCompare(String(b.month)));

  const ev = booking.filter((r) => r.seg === 'event');
  const won = ev.filter((r) => r.stage === 'won');
  const leads = sum(ev, (r) => r.leads);

  return {
    booking,
    booking_ads,
    booking_page,
    /* Nhãn, màu, thứ tự đi kèm dữ liệu — màn hình không khai lại. */
    booking_meta: {
      stages: BK.stages.map(({ code, label, color, desc }) => ({ code, label, color, desc })),
      segment: { table_max_guests: BK.segment.table_max_guests, table_types: BK.segment.table_types,
                 labels: BK.segment.labels },
      mkt_sources: BK.mkt_sources,
      result_kinds: BK.result_kinds.map(({ code, label, contact }) => ({ code, label, contact })),
      lost_reasons: [...BK.lost_reasons.map((x) => x.label), BK.lost_default, BK.lost_blank],
      pages: [...BK_PAGES],
      ads_api_months,
    },
    booking_stat: {
      leads,
      won: sum(won, (r) => r.leads),
      win_rate: div(sum(won, (r) => r.leads), leads),
      closed: sum(won, (r) => r.closed),
      table_rows: sum(booking.filter((r) => r.seg === 'table'), (r) => r.leads),
      ads_spend: sum(booking_ads, (r) => r.spend),
      months: [...new Set(booking.map((r) => r.month))].sort(),
    },
  };
}

/* ════════════════════════════════════════════════════════════════════
   5. DỰNG data_mkt.json  (khối marketing)
   ════════════════════════════════════════════════════════════════════ */
function buildMkt(tables, over) {
  const qa = [];
  const add = (no, name, ok, detail) => qa.push({ no, name, ok: !!ok, detail });

  const social = buildSocial(tables, over);

  const detail = T(tables, 'ads_campaign_detail');
  const groupBy = (rows, keyFn, agg) => {
    const m = new Map();
    for (const r of rows) {
      const k = keyFn(r);
      if (k === null) continue;
      m.set(k, agg(m.get(k), r));
    }
    return [...m.values()];
  };

  const ads_month = T(tables, 'ads_month').map((r) => ({
    month: r.month, spend: n0(r.spend), reach: n0(r.reach), impr: n0(r.impr), n: n0(r.n),
  })).sort((a, b) => String(a.month).localeCompare(String(b.month)));

  const ads_campaign = detail.length
    ? groupBy(detail, (r) => `${r.campaign}|${r.brand}|${r.objective}`,
        (o, r) => ({
          campaign: r.campaign, brand: r.brand, objective: r.objective,
          spend: n0(o?.spend) + n0(r.spend), result: n0(o?.result) + n0(r.result),
          reach: n0(o?.reach) + n0(r.reach),
        }))
        .map((r) => ({ ...r, cpr: div(r.spend, r.result) }))
        .sort((a, b) => b.spend - a.spend)
    : [];

  const totSpend = ads_month.length ? sum(ads_month, (r) => r.spend) : sum(ads_campaign, (r) => r.spend);
  const unknown = div(sum(ads_campaign.filter((r) => r.brand === 'Không xác định'), (r) => r.spend), totSpend) ?? 0;
  add(10, 'Nhận diện brand từ tên chiến dịch', unknown < 0.05,
      `${(unknown * 100).toFixed(1)}% chi tiêu chưa gán được brand`);

  const gads = T(tables, 'ads_google').map((r) => ({
    month: r.month ?? null,
    campaign: r.campaign, store: r.store ?? null, brand: r.brand, status: r.status,
    budget_day: n0(r.budget_day), spend: n0(r.spend), conv: n0(r.conv),
    clicks: n0(r.clicks), impr: n0(r.impr), cpa: div(n0(r.spend), n0(r.conv)),
  })).sort((a, b) => String(a.month).localeCompare(String(b.month)) || b.spend - a.spend);
  const gadsMonths = [...new Set(gads.map((r) => r.month).filter(Boolean))].sort();

  const vj = T(tables, 'voucher_join').map((r) => ({
    m: r.m, n: n0(r.n), hit: n0(r.hit), rate: div(n0(r.hit), n0(r.n)) ?? 0,
  })).sort((a, b) => String(a.m).localeCompare(String(b.m)));
  const vjTot = sum(vj, (r) => r.n), vjHit = sum(vj, (r) => r.hit);
  const joinRate = div(vjHit, vjTot) ?? 0;
  if (vj.length) {
    add(11, `Voucher khớp hoá đơn (${vj[0].m}–${vj.at(-1).m})`, joinRate > 0.9,
        `${vjHit}/${vjTot} lượt khớp = ${(joinRate * 100).toFixed(1)}%`);
  }

  // BẪY: báo cáo Google có xen các dòng cộng dồn 'Tổng số: …' ở cả bảng kênh
  // lẫn bảng cụm từ. Không loại thì đứng đầu bảng xếp hạng là mấy dòng tổng.
  const isTotalRow = (v) => /^tổng số\s*:/i.test(String(v ?? '').trim());
  const kwRows = T(tables, 'gads_kw')
    .filter((r) => !isTotalRow(r.kw))
    .map((r) => ({
      kw: r.kw, clicks: n0(r.clicks), impr: n0(r.impr), spend: n0(r.spend), conv: n0(r.conv),
    }))
    .sort((a, b) => b.clicks - a.clicks);

  const voucher_prog = T(tables, 'voucher_prog').map((r) => ({
    prog: r.prog, brand: r.brand, issued: n0(r.issued), used: n0(r.used),
    rev: n0(r.rev), disc: n0(r.disc), rate: div(n0(r.used), n0(r.issued)) ?? 0,
  })).sort((a, b) => b.issued - a.issued);

  const bRows = (n) => T(tables, n);

  /* Chi phí NGOÀI media (KOL/KOC · POSM & in ấn · sản xuất nội dung · sự kiện).
     Tách khỏi media spend vì Ad Cost Ratio chỉ được tính trên tiền MUA lượt tiếp cận —
     gộp tiền in POSM vào đó là thổi phồng chi phí quảng cáo. */
  const nonmedia = T(tables, 'budget_nonmedia').map((r) => ({
    month: r.month, item: r.item, budget: num(r.budget), actual: num(r.actual),
    use_rate: div(n0(r.actual), n0(r.budget)),
  })).sort((a, b) => String(a.month).localeCompare(String(b.month)) || n0(b.actual) - n0(a.actual));

  const budget = {
    ...applyStats({ total: null, plan: null }, over.budget),
    brand: bRows('budget_brand'), extra: bRows('budget_extra'),
    channel: bRows('budget_channel'), store_ads: bRows('budget_store'),
    nonmedia,
    nonmedia_stat: {
      months: [...new Set(nonmedia.map((r) => r.month))].sort(),
      budget: sum(nonmedia, (r) => r.budget),
      actual: sum(nonmedia, (r) => r.actual),
      use_rate: div(sum(nonmedia, (r) => r.actual), sum(nonmedia, (r) => r.budget)),
    },
  };
  budget.gap = budget.total !== null && budget.plan !== null ? n0(budget.plan) - n0(budget.total) : null;

  const PTN = buildPartner(tables);

  // Kế hoạch khuyến mãi đọc từ `pre_plan` (tools/campaign.py đọc thẳng file Pre-Analysis S16).
  // Sheet `pre_analytics` trong 01_master chép tay — không dùng nữa, tránh hai nguồn lệch nhau.
  const pre_q3 = T(tables, 'pre_plan').map((r) => ({
    name: r.name, brand: r.brand, kind: r.kind, roi: num(r.roi), nc: n0(r.net_contrib),
  }));
  const neg = pre_q3.filter((r) => r.roi !== null && r.roi < 0);

  const sysRows = T(tables, 'system_tools');
  const system = applyStats({
    tools: sysRows.map((r) => ({
      root: r.root, files: n0(r.files), loc: n0(r.loc),
      dirs: String(r.dirs ?? '').split(' · ').filter(Boolean),
    })),
    dashboards: T(tables, 'system_dashboards'),
    caches: T(tables, 'system_caches'),
    total_py: sum(sysRows, (r) => r.files),
    total_loc: sum(sysRows, (r) => r.loc),
    cache_mb: null, dup_json: {},
  }, over.system);

  qa.push(...social.qa);

  return {
    meta: { built: new Date().toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) },
    qa,
    ads_month,
    ads_brand: T(tables, 'ads_brand').map((r) => ({
      month: r.month, brand: r.brand, spend: n0(r.spend), reach: n0(r.reach),
    })),
    ads_objective: T(tables, 'ads_objective').map((r) => ({
      month: r.month, objective: r.objective, spend: n0(r.spend), result: n0(r.result),
    })),
    ads_campaign,
    ads_stat: applyStats({ spend: totSpend, unknown, campaigns: ads_campaign.length }, over.ads_stat),
    gads,
    gads_month: gadsMonths.map((m) => {
      const rs = gads.filter((r) => r.month === m);
      return {
        month: m, spend: sum(rs, (r) => r.spend), conv: sum(rs, (r) => r.conv),
        clicks: sum(rs, (r) => r.clicks), impr: sum(rs, (r) => r.impr),
        cpa: div(sum(rs, (r) => r.spend), sum(rs, (r) => r.conv)),
      };
    }),
    gads_stat: applyStats({
      // `period` suy từ chính dữ liệu — bản trước khai cứng ở _stats nên đóng băng
      // ở kỳ 01–26/08 và nói dối mỗi lần nộp tháng mới.
      period: gadsMonths.length
        ? (gadsMonths.length === 1 ? gadsMonths[0] : `${gadsMonths[0]} → ${gadsMonths.at(-1)}`)
        : '',
      months: gadsMonths,
      n: new Set(gads.map((r) => r.campaign)).size,
      spend: sum(gads, (r) => r.spend), conv: sum(gads, (r) => r.conv),
      clicks: sum(gads, (r) => r.clicks), impr: sum(gads, (r) => r.impr),
      cpa: div(sum(gads, (r) => r.spend), sum(gads, (r) => r.conv)),
      paused_spend: sum(gads.filter((r) => /tạm dừng|paused/i.test(String(r.status))), (r) => r.spend),
      unmapped: gads.filter((r) => !r.store).map((r) => r.campaign),
    }, over.gads_stat),
    gads_channel: T(tables, 'gads_channel')
      .filter((r) => !isTotalRow(r.channel))
      .map((r) => ({
        channel: r.channel, impr: n0(r.impr), clicks: n0(r.clicks), conv: n0(r.conv), spend: n0(r.spend),
      })).sort((a, b) => b.spend - a.spend),
    gads_kw: kwRows,
    gads_kw_stat: applyStats({
      terms: kwRows.length,
      brand_terms: kwRows.filter((r) => /noire/i.test(String(r.kw))).length,
    }, over.gads_kw_stat),
    budget,
    voucher_prog,
    voucher_month: T(tables, 'voucher_month').map((r) => ({
      m: r.m, brand: r.brand, used: n0(r.used), rev: n0(r.rev), disc: n0(r.disc),
    })),
    voucher_stat: applyStats({
      progs: voucher_prog.length,
      issued: sum(voucher_prog, (r) => r.issued),
      used: sum(voucher_prog, (r) => r.used),
      rate: div(sum(voucher_prog, (r) => r.used), sum(voucher_prog, (r) => r.issued)) ?? 0,
      rev: sum(voucher_prog, (r) => r.rev), disc: sum(voucher_prog, (r) => r.disc),
    }, over.voucher_stat),
    voucher_join: applyStats({
      rate: joinRate, in_window: vjTot, in_matched: vjHit,
      window: vj.length ? [vj[0].m, vj.at(-1).m] : [], by_month: vj,
    }, over.voucher_join),
    oa: T(tables, 'oa').map((r) => ({
      month: r.month, follows: n0(r.follows), msgs: n0(r.msgs), views: n0(r.views),
      menu: n0(r.menu), content: n0(r.content), days: n0(r.days),
    })).sort((a, b) => String(a.month).localeCompare(String(b.month))),
    // M8.1 khi OpenAPI/Webhook chưa nối: export Tổng quan theo ngày + sổ tổng follower nhập tay.
    // Ô trống giữ null — không có tổng follower thì màn hình xin số, không suy từ luỹ kế Quan tâm.
    oa_daily: T(tables, 'oa_daily').map((r) => ({
      date: String(r.date).slice(0, 10), follows: n0(r.follows), msgs: n0(r.msgs), views: n0(r.views),
      menu: n0(r.menu), content: n0(r.content),
    })).sort((a, b) => a.date.localeCompare(b.date)),
    // OA Manager › Người quan tâm › Giới tính & độ tuổi: TỶ LỆ trên tổng follower (cả tháng cộng = 1).
    oa_demo: T(tables, 'oa_demo').map((r) => ({
      month: r.month, age: String(r.age), male: Number(r.male) || 0, female: Number(r.female) || 0,
    })),
    oa_follower: T(tables, 'oa_follower').map((r) => ({
      date: String(r.date).slice(0, 10),
      follower_total: r.follower_total == null || r.follower_total === '' ? null : Number(r.follower_total),
      unfollows: r.unfollows == null || r.unfollows === '' ? null : Number(r.unfollows),
    })).sort((a, b) => a.date.localeCompare(b.date)),
    member_month: T(tables, 'member').map((r) => ({
      month: r.month, member: n0(r.member), oa: n0(r.oa), days: n0(r.days),
    })),
    member_stat: applyStats({
      months_filled: T(tables, 'member').filter((r) => n0(r.member) || n0(r.oa)).length,
      total: sum(T(tables, 'member'), (r) => r.member),
      months_template: null,
    }, over.member_stat),
    /* M8 · CRM khách hàng theo tháng (tools/crm_reader.py). Ô nguồn không có = null — KHÔNG ép 0:
       T8 thiếu cơ cấu lượt, T1–T5 thiếu voucher… phải hiện "—" chứ không phải 0. */
    crm_month: T(tables, 'crm_month').map((r) => {
      const o = { month: r.month, src: r.src ?? null, note: r.note ?? null };
      for (const k of ['spend_total', 'spend_first', 'spend_second', 'spend_third', 'mem_rev', 'mem_disc',
        'mem_inv', 'v_issued', 'v_used', 'v_rev_before', 'v_rev_after', 'v_disc']) o[k] = nul(r[k]);
      return o;
    }).sort((a, b) => String(a.month).localeCompare(String(b.month))),
    crm_store: T(tables, 'crm_store').map((r) => {
      const o = { month: r.month, store: r.store };
      for (const k of ['spend_first', 'spend_second', 'spend_third', 'spend_total', 'mem_rev', 'mem_disc',
        'mem_inv', 'v_used', 'v_rev_before', 'v_rev_after', 'v_disc']) o[k] = nul(r[k]);
      return o;
    }),
    crm_snapshot: T(tables, 'crm_snapshot').map((r) => {
      const o = { month: r.month };
      for (const k of ['customers', 'cum_rev', 'cum_inv', 'aov', 'seg3_n', 'seg3_rev', 'seg3_inv', 'seg2_n',
        'seg2_rev', 'seg2_inv', 'seg1_n', 'seg1_rev', 'seg1_inv']) o[k] = nul(r[k]);
      return o;
    }).sort((a, b) => String(a.month).localeCompare(String(b.month))),
    crm_dist: T(tables, 'crm_dist').map((r) => ({
      month: r.month, grp: String(r.grp), label: String(r.label), n: nul(r.n),
    })),
    crm_rank: T(tables, 'crm_rank').map((r) => ({
      month: r.month, kind: String(r.kind), from_rank: r.from_rank ?? null, to_rank: r.to_rank ?? null, n: nul(r.n),
    })),
    crm_target: T(tables, 'crm_target').map((r) => ({
      month: r.month, kpi: r.kpi, target: n0(r.target),
    })),
    partner_meta: PTN.meta,
    partners: PTN.partners,
    partner_fact: PTN.rows,
    partner_voucher: PTN.voucher,
    partner_campaigns: PTN.campaigns,
    partner_check: PTN.check,
    partner_plan: PTN.plan,
    /* Cổng chuẩn hoá đầu vào (tools/l0_ingest.py): file lạ trong thư mục nguồn đã được chuyển
       sang schema chuẩn — hiện ở chân màn M9 để biết số nào đến từ file nào, còn thiếu gì. */
    partner_ingest: T(tables, 'partner_ingest').map((r) => ({
      source: r.source ?? null, file: r.file ?? null, adapter: r.adapter ?? null,
      rows: n0(r.rows), note: r.note ?? null, applied: r.applied ?? null, miss: r.miss ?? null,
    })),
    pre_q3,
    pre_stat: applyStats({
      n: pre_q3.length, neg: neg.length,
      neg_nc: sum(neg, (r) => r.nc),
      pos_nc: sum(pre_q3.filter((r) => r.roi !== null && r.roi >= 0), (r) => r.nc),
    }, over.pre_stat),
    system,
    social,
  };
}

/* ════════════════════════════════════════════════════════════════════
   5a. ĐỐI TÁC = AGGREGATOR + PARTNER  (nuôi M7 thẻ "Đối tác" và M9)
   ════════════════════════════════════════════════════════════════════

   Một bảng duy nhất `partner_fact` cho cả hai màn hình → số M7 và M9 luôn bằng nhau.
   Nguồn — mỗi đối tác đúng MỘT nguồn doanh thu (khai cột `Nguồn số liệu` ở file đối tác):
     · POS          fact_partner — hoá đơn nhận theo tên CTKM → Nguồn → PTTT + hoa hồng
     · TU_THONG_KE  partner_agg  — số team nhập (Dining City: POS không ghi nhận được)
   Hoá đơn basis XAC_NHAN (chỉ khớp PTTT, Nguồn = TẠI CHỖ, không hoa hồng) KHÔNG cộng vào
   doanh thu — tách ra `check` để kiểm lại. Trước 18/09/2026 chúng bị cộng: Grab Dine Out
   T8 lên 164,4 tr trong khi POS theo Nguồn chỉ có 92,1 tr (team báo cáo 81,1 tr trước VAT).

   `net`  = Tổng tiền cả hoá đơn (gồm VAT & phí phục vụ — cùng base Net Sales của store_month)
   `cost` = ưu đãi NOIRE chịu: (giảm giá + phiếu GG) × % NOIRE chịu · tự thống kê: cột Ưu đãi NOIRE chịu
   `fee`  = phí đối tác / nền tảng: hoa hồng thực trả (file Aggregator · AGG_THANG) → cột Hoa hồng trên POS → ước tính
            % hoa hồng × (trước giảm giá − giảm giá), gắn cờ fee_est · + phí hợp tác / phí cố định tháng
*/
function buildPartner(tables) {
  const cat = T(tables, 'partners').filter((r) => r.code);
  const CAT = Object.fromEntries(cat.map((p) => [p.code, p]));
  const other = PARTNER.other;
  const chanOf = (code) =>
    String(CAT[code]?.channel || (code === other.code ? other.channel : PARTNER.default_channel)).toUpperCase();
  const share = (code) => num(CAT[code]?.noire_share) ?? 1;
  const selfRep = (code) => CAT[code]?.source === 'TU_THONG_KE';
  const COUNT = new Set(PARTNER.bases.filter((b) => b.count !== false).map((b) => b.code));
  const months = [...new Set(T(tables, 'store_month').map((r) => r.month))].sort();
  const lastMonth = months.at(-1) ?? null;
  const inTerm = (p, m) => (!p.start || String(p.start).slice(0, 7) <= m) && (!p.end || String(p.end).slice(0, 7) >= m);

  // ① POS — hoá đơn thật
  const posAll = T(tables, 'fact_partner').map((r) => {
    const gross = n0(r.gross), disc = n0(r.disc), voucher = n0(r.voucher), comm = n0(r.commission);
    const pct = num(CAT[r.partner]?.commission_pct);
    // POS ghi Hoa hồng (GrabFood giao hàng) thì Tổng tiền ĐÃ TRỪ hoa hồng (T1: 5.972.000 − 1.493.000
    // = 4.479.000) → không trừ lần nữa vào chi phí; giữ riêng ở fee_netted để hiện tỷ lệ nền tảng giữ.
    const netted = comm > 0;
    const est = !comm && pct ? pct * Math.max(gross - disc, 0) : null;
    return {
      month: r.month, partner: r.partner, channel: chanOf(r.partner), brand: r.brand ?? null, store: r.store ?? null,
      basis: r.basis, camp: r.camp ?? null, bills: n0(r.bills), guests: n0(r.guests),
      gross, disc, voucher, net: n0(r.net),
      cost: (disc + voucher) * share(r.partner), fee: netted ? 0 : est || 0, fee_est: !netted && !!est,
      fee_netted: netted ? comm : 0,
    };
  });
  const pos = posAll.filter((r) => COUNT.has(r.basis) && !selfRep(r.partner));
  const check = Object.values(posAll.filter((r) => !COUNT.has(r.basis)).reduce((m, r) => {
    const k = `${r.month}|${r.partner}|${r.store}`;
    const x = (m[k] ||= { month: r.month, partner: r.partner, brand: r.brand, store: r.store, basis: r.basis, bills: 0, net: 0 });
    x.bills += r.bills; x.net += r.net;
    return m;
  }, {})).sort((a, b) => b.month.localeCompare(a.month) || b.net - a.net);

  // ② Tự thống kê — nền tảng không có dấu vết trên POS
  const agg = T(tables, 'partner_agg').filter((r) => r.month && r.code);
  const manual = agg.filter((r) => selfRep(r.code)).map((r) => {
    const p = CAT[r.code] ?? {};
    const actual = num(r.commission) !== null || num(r.fee_other) !== null;
    const per = String(p.fee_unit ?? '').toLowerCase();
    const unit = n0(p.fee_unit_amount) * (per.includes('khách') ? n0(r.guests) : per.includes('booking') ? n0(r.bookings) : 0);
    return {
      month: r.month, partner: r.code, channel: chanOf(r.code), brand: r.brand ?? null, store: r.store ?? null,
      basis: 'TU_THONG_KE', camp: null, bills: n0(r.bills), guests: n0(r.guests),
      bookings: num(r.bookings), cancels: num(r.cancels), method: r.method ?? null,
      gross: n0(r.net) + n0(r.disc_noire), disc: n0(r.disc_noire), voucher: 0, net: n0(r.net),
      cost: n0(r.disc_noire), fee: actual ? n0(r.commission) + n0(r.fee_other) : unit, fee_est: !actual && unit > 0,
      fee_netted: 0,
    };
  });

  // ③ Sao kê nền tảng nguồn POS (Grab…): ưu đãi NOIRE tài trợ trên app (POS không thấy) và hoa hồng /
  //    phí thực trả — THAY số POS / số ước tính của đúng tháng × brand, chia theo doanh thu.
  const feeRow = (month, code, brand, fee, why, cost = 0) => ({
    month, partner: code, channel: chanOf(code), brand, store: null, basis: 'PHI', camp: null, note: why,
    bills: 0, guests: 0, gross: 0, disc: 0, voucher: 0, net: 0, cost, fee, fee_est: false, fee_netted: 0,
  });
  const fees = [];
  for (const f of agg.filter((r) => !selfRep(r.code))) {
    const hasFee = num(f.commission) !== null || num(f.fee_other) !== null;
    const hasDisc = num(f.disc_noire) !== null;
    if (!hasFee && !hasDisc) continue;
    const amt = n0(f.commission) + n0(f.fee_other);
    const tg = pos.filter((p) => p.month === f.month && p.partner === f.code
      && (!f.brand || p.brand === f.brand) && (!f.store || p.store === f.store));
    const tot = sum(tg, (p) => p.net);
    const part = (p) => (tot ? p.net / tot : 1 / tg.length);
    if (tg.length) {
      tg.forEach((p) => {
        if (hasFee) {
          if (p.fee_netted) p.fee_netted = amt * part(p);
          else { p.fee = amt * part(p); p.fee_est = false; }
        }
        if (hasDisc) p.cost = n0(f.disc_noire) * part(p);
      });
    } else fees.push(feeRow(f.month, f.code, f.brand ?? null, amt, 'sao kê nền tảng', n0(f.disc_noire)));
  }
  // ④ Phí hợp tác (1_PARTNER) · phí cố định tháng (2_AGGREGATOR) — trong kỳ hạn hợp đồng
  for (const p of cat) {
    const period = String(p.fee_period ?? '').toLowerCase();
    for (const m of months) {
      if (!inTerm(p, m)) continue;
      if (n0(p.fee) && period.includes('tháng')) fees.push(feeRow(m, p.code, null, n0(p.fee), 'phí hợp tác'));
      if (n0(p.fee) && period.includes('một lần') && String(p.start ?? '').slice(0, 7) === m)
        fees.push(feeRow(m, p.code, null, n0(p.fee), 'phí hợp tác'));
      if (n0(p.fee_month)) fees.push(feeRow(m, p.code, null, n0(p.fee_month), 'phí cố định tháng'));
    }
  }
  const rows = [...pos, ...manual, ...fees].sort((a, b) =>
    String(a.month).localeCompare(String(b.month)) || a.channel.localeCompare(b.channel) || b.net - a.net);

  // ⑤ Log eVoucher — phát theo ngày phát hành, dùng theo ngày sử dụng
  const voucher = T(tables, 'partner_voucher').map((r) => ({
    cid: r.cid ? String(r.cid) : null, campaign: r.campaign ?? null, partner: r.partner ?? null, brand: r.brand ?? null,
    kind: r.kind, month: r.month, store: r.store ?? null, issued: n0(r.issued), used: n0(r.used),
    locked: n0(r.locked), gross: n0(r.gross), disc: n0(r.disc), expire: r.expire ?? null,
  }));
  const progs = T(tables, 'partner_program').filter((r) => r.code);
  const campaigns = Object.values(voucher.reduce((m, r) => {
    const x = (m[r.cid] ||= { cid: r.cid, campaign: r.campaign, partner: r.partner, brand: r.brand, expire: r.expire,
      issued: 0, used: 0, locked: 0, gross: 0, disc: 0, first: null, last_use: null });
    x.issued += r.issued; x.used += r.used; x.locked += r.locked; x.gross += r.gross; x.disc += r.disc;
    if (r.kind === 'PHAT' && (!x.first || r.month < x.first)) x.first = r.month;
    if (r.kind === 'DUNG' && (!x.last_use || r.month > x.last_use)) x.last_use = r.month;
    return m;
  }, {})).map((c) => {
    const p = progs.find((g) => String(g.cid ?? '').split(/[,;| ]+/).includes(c.cid));
    return { ...c, prog: p?.prog ?? null, offer: p?.offer ?? null, use_rate: div(c.used, c.issued) };
  }).sort((a, b) => (a.partner ?? '').localeCompare(b.partner ?? '') || (a.brand ?? '').localeCompare(b.brand ?? ''));

  // ⑥ Danh mục + chương trình + cờ đối chiếu danh mục ↔ thực tế
  const nextM = (m) => {
    const [y, mm] = m.split('-').map(Number);
    return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`;
  };
  const codes = [...cat.map((p) => p.code), ...[...new Set(rows.map((r) => r.partner))].filter((c) => !CAT[c])];
  const partners = codes.map((code) => {
    const p = CAT[code] ?? { code, name: code === other.code ? other.name : code, status: null };
    const rs = rows.filter((r) => r.partner === code && r.basis !== 'PHI');
    const ms = [...new Set(rs.map((r) => r.month))].sort();
    const brands = [...new Set(rs.map((r) => r.brand).filter(Boolean))].sort();
    const status = p.status ?? null;
    const flags = [];
    if (!rs.length) flags.push(/đang chạy/i.test(status ?? '') ? 'Khai "Đang chạy" nhưng chưa có số nào' : 'Chưa phát sinh');
    if (rs.length && /chuẩn bị/i.test(status ?? '')) flags.push(`Khai "Chuẩn bị" nhưng đã phát sinh từ ${ms[0]}`);
    if (rs.length && /đang chạy/i.test(status ?? '') && lastMonth && ms.at(-1) < lastMonth && !selfRep(code))
      flags.push(`Không phát sinh từ ${nextM(ms.at(-1))}`);
    if (rs.length && p.end && ms.at(-1) > String(p.end).slice(0, 7)) flags.push(`Hết hạn ${p.end} nhưng vẫn phát sinh`);
    const decl = String(p.brand ?? '');
    if (rs.length && decl && !/tất cả/i.test(decl)) {
      const out = brands.filter((b) => !decl.includes(b));
      if (out.length) flags.push(`Phát sinh ở brand chưa khai: ${out.join(', ')}`);
    }
    if (selfRep(code) && /đang chạy/i.test(status ?? '')) {
      const have = new Set(agg.filter((r) => r.code === code).map((r) => r.month));
      const miss = months.filter((m) => m < lastMonth && inTerm(p, m) && !have.has(m));
      if (miss.length) flags.push(`Chưa nhập số tháng ${miss.join(', ')} (file Aggregator · AGG_THANG)`);
    }
    // Đối chiếu log eVoucher ↔ hoá đơn POS — chỉ các tháng ĐÃ ĐỦ bảng kê (tháng cuối thường dở:
    // log xuất 17/09 nhưng bảng kê T9 mới tới 13/09 → lệch giả).
    const vc = voucher.filter((r) => r.partner === code && lastMonth && r.month < lastMonth);
    if (vc.length) {
      const usedV = sum(vc, (r) => r.used);
      const posB = sum(pos.filter((r) => r.partner === code && r.basis === 'CTKM' && r.month < lastMonth), (r) => r.bills);
      if (usedV !== posB) flags.push(`Log eVoucher ${usedV} lượt dùng ≠ POS gắn CTKM ${posB} hoá đơn (các tháng đã đủ bảng kê)`);
    }
    if (!status && code !== other.code) flags.push('Chưa khai trạng thái · kỳ hợp đồng');
    if (code === other.code && rs.length) flags.push('CTKM có chữ "đối tác" nhưng chưa khai danh mục');
    return {
      code, name: p.name ?? code, channel: chanOf(code), kind: p.kind ?? null, brand: p.brand ?? null,
      stores: p.stores ?? null, start: p.start ?? null, end: p.end ?? null, status,
      noire_share: share(code), fee: num(p.fee), fee_period: p.fee_period ?? null,
      commission_pct: num(p.commission_pct), fee_month: num(p.fee_month), fee_unit: p.fee_unit ?? null,
      fee_unit_amount: num(p.fee_unit_amount), sponsor: p.sponsor ?? null, source: p.source ?? 'POS',
      media: num(p.media), owner: p.owner ?? null, note: p.note ?? null,
      programs: progs.filter((g) => g.code === code).map((g) => ({
        prog: g.prog, name: g.name ?? null, brand: g.brand ?? null, mech: g.mech ?? null, offer: g.offer ?? null,
        rate: num(g.rate), cap: num(g.cap), min_bill: num(g.min_bill), condition: g.condition ?? null,
        start: g.start ?? null, end: g.end ?? null, codes: num(g.codes), cid: g.cid ? String(g.cid) : null,
        pos_name: g.pos_name ?? null, note: g.note ?? null,
      })),
      first: ms[0] ?? null, last: ms.at(-1) ?? null, active_brands: brands,
      bases: [...new Set(rs.map((r) => r.basis))],
      flags,
    };
  });

  const plan = T(tables, 'partner_plan').map((r) => ({
    month: r.month, code: r.code, scenario: r.scenario ?? null, issued: num(r.issued), use_rate: num(r.use_rate),
    aov: num(r.aov), cost: num(r.cost), rev: num(r.rev), gp: num(r.gp),
  }));

  return {
    rows, partners, voucher, campaigns, check, plan,
    meta: { channels: PARTNER.channels, bases: PARTNER.bases, other: PARTNER.other, last_month: lastMonth },
  };
}

/* ════════════════════════════════════════════════════════════════════
   5b. KHỐI SOCIAL — Fanpage & TikTok  (nuôi màn hình M6)
   ════════════════════════════════════════════════════════════════════

   BẪY GỐC CỦA KHỐI NÀY: hai nền tảng KHÔNG đo cùng một thứ.
   Facebook Page Insights đếm "người tiếp cận" (reach — số TÀI KHOẢN duy nhất).
   TikTok đếm "lượt xem video" (views — một tài khoản xem 5 lần là 5 lượt).
   Cộng hai con số này thành một KPI "tổng tiếp cận" là sai về BẢN CHẤT,
   không phải sai số. Loader vì thế không bao giờ cộng chéo nền tảng:
   nó chọn đúng mẫu số cho từng nền tảng và luôn giữ `platform` trong khoá.

   Xem docs/modules/M6_Social_Media.md §2.
*/
const PLATFORMS = new Set(['FACEBOOK', 'TIKTOK', 'INSTAGRAM', 'YOUTUBE', 'ZALO']);

/** Nền tảng nào lấy con số nào làm mẫu số của tỷ lệ tương tác.
 *  Facebook KHÔNG lùi về `views`: tháng thiếu reach (vd. T9/2026 chỉ có CSV ngày) thì để
 *  trống — lấy lượt xem thế chỗ là đem số LƯỢT cộng vào số TÀI KHOẢN ở mọi tổng nhiều tháng. */
const audienceOf = (r) =>
  r.platform === 'TIKTOK' || r.platform === 'YOUTUBE'
    ? (n0(r.views) || n0(r.reach) || n0(r.impr))
    : (n0(r.reach) || n0(r.impr));

/** Tên đơn vị đi kèm con số — để màn hình không tự bịa nhãn. */
const audienceLabel = (p) => (p === 'TIKTOK' || p === 'YOUTUBE' ? 'lượt xem' : 'tài khoản tiếp cận');

/** Tử số ER chỉ gồm tháng CÓ mẫu số — tháng thiếu reach (FB T9/2026) mà vẫn cộng tương
 *  tác vào tử thì ER nhiều tháng bị thổi lên. */
const engageWithAudience = (rs) => sum(rs.filter((r) => r.audience), (r) => r.engage);

function buildSocial(tables, over) {
  const qa = [];
  const add = (no, name, ok, detail) => qa.push({ no, name, ok: !!ok, detail });

  const raw = T(tables, 'social_month');
  if (!raw.length) {
    // Chưa nộp dữ liệu: trả khung rỗng để màn hình hiện "chưa có số" — không dựng số giả.
    return {
      qa: [], month: [], platform_month: [], page: [], post: [], format: [], target: [],
      stat: { months: [], platforms: [], pages: 0, posts: 0, spend: 0, engage: 0,
              net_follow: null, er: null, audience_by_platform: {} },
      empty: true,
    };
  }

  const norm = (v) => String(v ?? '').trim().toUpperCase();

  const month = dedupe(raw, ['month', 'platform', 'brand', 'page']).map((r) => {
    const platform = norm(r.platform);
    // Ô trống ≠ 0: chỉ cộng bốn thành phần khi có ít nhất một ô được đo.
    const detail = [r.likes, r.comments, r.shares, r.saves].some((x) => num(x) !== null)
      ? n0(r.likes) + n0(r.comments) + n0(r.shares) + n0(r.saves)
      : null;
    const engage = num(r.engage) !== null ? n0(r.engage) : detail;
    const row = {
      month: r.month, platform, brand: r.brand ?? 'OTHER', page: r.page ?? null,
      followers: num(r.followers), follows: num(r.follows), unfollows: num(r.unfollows),
      reach: num(r.reach), impr: num(r.impr), views: num(r.views),
      profile_views: num(r.profile_views), clicks: num(r.clicks),
      likes: num(r.likes), comments: num(r.comments), shares: num(r.shares), saves: num(r.saves),
      engage, posts: num(r.posts), spend: num(r.spend), days: num(r.days),
      contacts: num(r.contacts), msgs: num(r.msgs),
    };
    // ---- chỉ số dẫn xuất (NT2: tính đúng một lần, ở đây) ----
    row.audience = audienceOf(row) || null;
    row.unit = audienceLabel(platform);
    row.net_follow = row.follows !== null || row.unfollows !== null
      ? n0(row.follows) - n0(row.unfollows) : null;
    row.er = div(n0(engage), row.audience);                    // mẫu số ĐÚNG của từng nền tảng
    row.reach_rate = div(n0(row.reach), n0(row.followers));    // chỉ có nghĩa với Facebook
    row.per_post = div(row.audience, n0(row.posts));
    row.cpm = div(n0(row.spend) * 1000, row.audience);         // chỉ có nghĩa khi có chi boost
    return row;
  }).sort((a, b) => String(a.month).localeCompare(String(b.month))
    || a.platform.localeCompare(b.platform) || String(a.brand).localeCompare(String(b.brand)));

  const months = [...new Set(month.map((r) => r.month))].sort();
  const platforms = [...new Set(month.map((r) => r.platform))].sort();

  /* ---- gộp theo THÁNG × NỀN TẢNG — mức duy nhất được phép cộng ----
     Cộng trong cùng một nền tảng là hợp lệ (nhiều page, nhiều brand).
     Cộng chéo nền tảng thì không, nên `platform` luôn nằm trong khoá. */
  const platform_month = [...new Set(month.map((r) => `${r.month}|${r.platform}`))]
    .map((k) => {
      const [m, p] = k.split('|');
      const rs = month.filter((r) => r.month === m && r.platform === p);
      const audience = sum(rs, (r) => r.audience);
      const engage = sum(rs, (r) => r.engage);
      const posts = sum(rs, (r) => r.posts);
      return {
        month: m, platform: p, unit: audienceLabel(p),
        followers: sum(rs, (r) => r.followers),
        net_follow: rs.some((r) => r.net_follow !== null) ? sum(rs, (r) => r.net_follow) : null,
        audience, engage, posts, spend: sum(rs, (r) => r.spend),
        clicks: sum(rs, (r) => r.clicks), profile_views: sum(rs, (r) => r.profile_views),
        er: div(engageWithAudience(rs), audience), per_post: div(audience, posts),
      };
    }).sort((a, b) => a.month.localeCompare(b.month) || a.platform.localeCompare(b.platform));

  /* ---- danh mục kênh: mỗi (platform × brand × page) là một kênh ---- */
  /* Gom bằng Map giữ nguyên bộ ba, KHÔNG nối chuỗi rồi split ngược:
     tên Fanpage rất hay chứa dấu `|` ("Noire | Bistro") và split sẽ cắt nhầm. */
  const pageKeys = new Map();
  for (const r of month) {
    const t = [r.platform, r.brand, r.page ?? ''];
    pageKeys.set(JSON.stringify(t), t);
  }
  const page = [...pageKeys.values()]
    .map(([platform, brand, pg]) => {
      const rs = month.filter((r) => r.platform === platform && r.brand === brand
        && (r.page ?? '') === pg);
      const last = rs[rs.length - 1];
      const audience = sum(rs, (r) => r.audience);
      const engage = sum(rs, (r) => r.engage);
      return {
        platform, brand, page: pg || null, unit: audienceLabel(platform),
        followers: last?.followers ?? null,
        net_follow: rs.some((r) => r.net_follow !== null) ? sum(rs, (r) => r.net_follow) : null,
        audience, engage, posts: sum(rs, (r) => r.posts), spend: sum(rs, (r) => r.spend),
        clicks: sum(rs, (r) => r.clicks),
        profile_views: sum(rs, (r) => r.profile_views),
        contacts: rs.some((r) => r.contacts !== null) ? sum(rs, (r) => r.contacts) : null,
        msgs: rs.some((r) => r.msgs !== null) ? sum(rs, (r) => r.msgs) : null,
        er: div(engageWithAudience(rs), audience), months: rs.length,
      };
    }).sort((a, b) => b.audience - a.audience);

  /* ---- bài đăng / video ---- */
  const post = T(tables, 'social_post').map((r) => {
    const platform = norm(r.platform);
    const engage = num(r.engage) !== null ? n0(r.engage)
      : n0(r.likes) + n0(r.comments) + n0(r.shares) + n0(r.saves);
    const audience = audienceOf({ platform, reach: r.reach, views: r.views, impr: r.impr }) || null;
    return {
      date: r.date ? String(r.date).slice(0, 10) : null,
      month: r.date ? String(r.date).slice(0, 7) : (r.month ?? null),
      platform, brand: r.brand ?? 'OTHER', page: r.page ?? null,
      format: norm(r.format) || null, title: r.title ?? r.caption ?? null,
      reach: num(r.reach), views: num(r.views), impr: num(r.impr),
      likes: num(r.likes), comments: num(r.comments), shares: num(r.shares), saves: num(r.saves),
      clicks: num(r.clicks), watch_avg: num(r.watch_avg), spend: num(r.spend),
      link: r.link ?? null,
      engage, audience, unit: audienceLabel(platform), er: div(engage, audience),
    };
  }).sort((a, b) => (b.audience ?? 0) - (a.audience ?? 0));

  /* ---- gộp theo ĐỊNH DẠNG: ưu tiên sheet khai sẵn, không có thì suy từ post ---- */
  const declaredFmt = T(tables, 'social_format');
  const format = (declaredFmt.length
    ? declaredFmt.map((r) => {
        const audience = n0(r.reach) || n0(r.views) || n0(r.impr);
        return {
          platform: norm(r.platform), format: norm(r.format), posts: n0(r.posts),
          audience, engage: n0(r.engage), er: div(n0(r.engage), audience),
        };
      })
    : [...new Map(post.filter((p) => p.format)
        .map((p) => [JSON.stringify([p.platform, p.format]), [p.platform, p.format]])).values()]
        .map(([platform, fmt]) => {
          const rs = post.filter((p) => p.platform === platform && p.format === fmt);
          const audience = sum(rs, (r) => r.audience);
          const engage = sum(rs, (r) => r.engage);
          return { platform, format: fmt, posts: rs.length, audience, engage, er: div(engage, audience) };
        })
  ).sort((a, b) => (b.er ?? 0) - (a.er ?? 0));

  const target = T(tables, 'social_target').map((r) => ({
    month: r.month, platform: norm(r.platform) || null, kpi: r.kpi, target: n0(r.target),
  }));

  /* ════ CHỐT QA 12 — khoá và nhãn hợp lệ ════ */
  const badPlatform = [...new Set(month.map((r) => r.platform).filter((p) => !PLATFORMS.has(p)))];
  const seen = new Set(); const dup = [];
  for (const r of raw) {
    const k = JSON.stringify([r.month, norm(r.platform), r.brand, r.page ?? '']);
    if (seen.has(k)) dup.push(`${r.month}·${norm(r.platform)}·${r.brand}`); else seen.add(k);
  }
  const badMonth = [...new Set(month.map((r) => r.month)
    .filter((m) => !/^\d{4}-\d{2}$/.test(String(m))))];
  const ok12 = !badPlatform.length && !dup.length && !badMonth.length;
  add(12, 'Social: khoá month × platform × brand hợp lệ', ok12,
      ok12 ? `${month.length} dòng · ${platforms.length} nền tảng · ${page.length} kênh`
           : [badPlatform.length && `nền tảng lạ: ${badPlatform.join(', ')}`,
              dup.length && `${dup.length} khoá trùng — bản sau ghi đè`,
              badMonth.length && `tháng sai định dạng: ${badMonth.join(', ')}`]
             .filter(Boolean).join(' · '));

  /* ════ CHỐT QA 13 — số liệu tự nó nhất quán ════
     Hai phép thử rẻ nhưng bắt được gần hết lỗi dán nhầm cột của bảng làm tay:
     (a) tương tác không thể nhiều hơn mẫu số tiếp cận;
     (b) chênh lệch follower giữa hai tháng phải khớp net_follow đã khai (±10%). */
  const impossible = month.filter((r) => r.audience && n0(r.engage) > r.audience)
    .map((r) => `${r.month}·${r.platform}·${r.brand}`);
  const drift = [];
  for (const p of page) {
    const rs = month.filter((r) => r.platform === p.platform && r.brand === p.brand
      && (r.page ?? null) === p.page && r.followers !== null);
    for (let i = 1; i < rs.length; i++) {
      const declared = rs[i].net_follow;
      if (declared === null) continue;
      const actual = n0(rs[i].followers) - n0(rs[i - 1].followers);
      const base = Math.max(Math.abs(actual), Math.abs(declared));
      // Bỏ qua biến động nhỏ: trên nền vài chục follower, lệch vài đơn vị là chuyện thường.
      if (base >= 20 && Math.abs(actual - declared) / base > 0.1) {
        drift.push(`${rs[i].month}·${p.platform}·${p.brand}: khai ${declared}, thực ${actual}`);
      }
    }
  }
  const ok13 = !impossible.length && !drift.length;
  add(13, 'Social: tương tác ≤ tiếp cận · follower khớp net_follow', ok13,
      ok13 ? `${month.length} dòng nhất quán`
           : [impossible.length && `tương tác > tiếp cận: ${impossible.slice(0, 4).join(' · ')}`,
              drift.length && `lệch follower: ${drift.slice(0, 3).join(' · ')}`]
             .filter(Boolean).join(' · '));

  const audienceAll = sum(month, (r) => r.audience);
  const engageAll = sum(month, (r) => r.engage);
  const stat = applyStats({
    months, platforms, pages: page.length,
    posts: sum(month, (r) => r.posts) || post.length,
    spend: sum(month, (r) => r.spend),
    engage: engageAll,
    net_follow: month.some((r) => r.net_follow !== null) ? sum(month, (r) => r.net_follow) : null,
    er: div(engageAll, audienceAll),
    // KHÔNG khai một con số `audience` tổng: cộng chéo nền tảng là số vô nghĩa.
    audience_by_platform: Object.fromEntries(platforms.map((p) =>
      [p, sum(month.filter((r) => r.platform === p), (r) => r.audience)])),
  }, over.social_stat);

  return { qa, month, platform_month, page, post, format, target, stat, empty: false };
}

/* ════════════════════════════════════════════════════════════════════
   6. CHẠY
   ════════════════════════════════════════════════════════════════════ */
/* ════════════════════════════════════════════════════════════════════
   6. KHỐI M7.2 · PROMOTION TRACKING  →  src/data/campaign.json
   ════════════════════════════════════════════════════════════════════
   Số đã TÍNH SẴN ở tools/campaign.py (kỳ nền · đối chứng · lift · ROI · nhãn).
   Loader chỉ ghép khai báo + kết quả + chuỗi ngày, gắn danh mục từ hợp đồng, và đo
   ĐỘ PHỦ: bao nhiêu % doanh thu CTKM thương mại đã được khai thành chương trình. */
function buildCampaign(tables) {
  const C = CONTRACT.$campaign;
  const res = T(tables, 'campaign_result');
  const dim = new Map(T(tables, 'dim_campaign').map((r) => [r.campaign_id, r]));
  const tgt = new Map(T(tables, 'campaign_target').map((r) => [r.campaign_id, r]));
  const costBy = {};
  for (const r of T(tables, 'campaign_cost')) (costBy[r.campaign_id] ||= []).push({
    type: r.cost_type, planned: num(r.planned), actual: num(r.actual), note: r.note ?? null,
  });
  const campaigns = res.map((r) => {
    const d = dim.get(r.campaign_id) || {};
    const t = tgt.get(r.campaign_id) || null;
    return {
      id: r.campaign_id, name: d.name ?? r.campaign_id, name_pos: d.name_pos ?? null,
      pre_id: d.pre_id ?? null, source: d.source ?? null, match_note: d.match_note ?? null,
      eval_scope: r.eval_scope ?? 'STORE', eval_note: r.eval_note ?? null,
      prog: {
        sales: num(r.act_sales ?? r.promo_sales), base: num(r.base_sales), plan: num(r.plan_sales),
        store_net: num(r.store_net), store_tc: num(r.store_tc), gross: num(r.promo_gross),
        basis: r.revenue_basis ?? 'CTKM', lto_qty: num(r.lto_qty), lto_rev: num(r.lto_rev), lto_items: num(r.lto_items),
        bills: num(r.promo_bills), plan_tc: num(r.plan_tc), share: num(r.promo_share),
        disc: num(r.promo_disc), voucher: num(r.promo_voucher), breakeven: num(r.breakeven_sales),
      },
      store: { incr: num(r.store_incr_net), lift: num(r.store_lift_pct), flow: num(r.store_flow_through) },
      brand: d.brand ?? null, nature: d.nature ?? null,
      lever: d.lever_primary ?? null, lever2: d.lever_secondary ?? null,
      mechanic: d.mechanic ?? null, window: d.window ?? null,
      // nhịp chạy do engine SUY từ POS (không còn là cột khai tay) — chỉ dùng chọn cách đo
      cadence: r.cadence ?? d.cadence ?? null, recur_dow: num(r.recur_dow ?? d.recur_dow),
      objective: r.objective ?? d.objective ?? null, content: d.content ?? null,
      plan_group: r.plan_group ?? null, plan_primary: r.plan_primary === undefined || r.plan_primary === null ? null : n0(r.plan_primary),
      date_from: d.date_from ?? null, date_to: d.date_to ?? null,
      status: d.status ?? null, owner: d.owner ?? null, hypothesis: d.hypothesis ?? null,
      discount_rule: d.discount_rule ?? null, cost_owner: d.cost_owner ?? null,
      label: r.label, measurable: !!n0(r.measurable), reason: r.reason ?? null,
      // trạng thái vận hành ($campaign.run_states) + nhãn tạm tính khi đang chạy (tools/campaign.py · infer_end)
      run_state: r.run_state ?? null, end_source: r.end_source ?? null, last_bill: r.last_bill ?? null,
      label_prov: r.label_prov ?? null,
      period_from: r.period_from ?? null, period_to: r.period_to ?? null, days_run: num(r.days_run),
      base_from: r.base_from ?? null, base_to: r.base_to ?? null,
      stores: String(r.stores ?? '').split('|').filter(Boolean),
      control: r.control_stores ?? null, control_factor: num(r.control_factor),
      overlap: String(r.overlap ?? '').split('|').filter(Boolean), ramp_warning: !!n0(r.ramp_warning),
      act: { net: num(r.act_net), tc: num(r.act_tc), guest: num(r.act_guest) },
      exp: { net: num(r.exp_net), tc: num(r.exp_tc), guest: num(r.exp_guest) },
      incr: num(r.incr_net), lift: num(r.lift_pct),
      dec: { tc: num(r.d_tc), aov: num(r.d_aov), party: num(r.d_party), ta: num(r.d_ta), mix: num(r.d_mix) },
      driver: r.driver ?? null, lever_note: r.lever_note ?? null,
      promo: { bills: num(r.promo_bills), guests: num(r.promo_guests), net: num(r.promo_net) },
      cost: {
        discount: num(r.cost_discount), voucher: num(r.cost_voucher), manual: num(r.cost_manual),
        ads_auto: num(r.cost_ads_auto), total: num(r.cost_total), planned_used: r.cost_planned_used ?? null,
        promo_actual: num(r.cost_promo_actual), fixed_actual: num(r.cost_fixed_actual),
        lines: costBy[r.campaign_id] || [],
      },
      cm_pct: num(r.cm_pct), flow: num(r.flow_through), roi: num(r.roi), breakeven: num(r.breakeven_lift),
      // bảng chuẩn Nền · Target · Thực tế · % đạt theo $metrics.rows (tools/promo_eval.py) — MỘT bảng cho M7.1 và M7.2
      basis: r.basis ?? null,
      u: r.u ? JSON.parse(r.u) : null,
      target: t ? {
        net: num(t.tgt_net), tc: num(t.tgt_tc), aov: num(t.tgt_aov), ta: num(t.tgt_ta),
        incr: num(t.tgt_incr_net), submitted: t.submitted ?? null, note: t.note ?? null,
        verified: r.target_verified === null || r.target_verified === undefined ? null : !!n0(r.target_verified),
      } : null,
      att: { net: num(r.att_net), tc: num(r.att_tc), aov: num(r.att_aov), ta: num(r.att_ta), incr: num(r.att_incr) },
      quarter: r.quarter ?? null,
      // kế hoạch M7.1 ĐÃ KHOÁ cạnh thực tế tính cùng công thức EBITDA (tools/campaign.py · plan_vs_actual)
      m71: r.plan_program_id ? {
        program_id: r.plan_program_id, locked_at: r.plan_locked_at ?? null, lock_reason: r.plan_lock_reason ?? null,
        decision: r.plan_decision ?? null,
        plan: { bills: num(r.plan_bills), part: num(r.plan_part), cannib: num(r.plan_cannib), net_incr: num(r.plan_net_incr),
                ebitda: num(r.plan_ebitda), ebitda_low: num(r.plan_ebitda_low), roi: num(r.plan_roi) },
        act: { bills: num(r.promo_bills), part: num(r.act_part), cannib: num(r.act_cannib), net_incr: num(r.act_net_incr_ex),
               ebitda: num(r.act_ebitda), roi: num(r.act_roi_m71) },
      } : null,
    };
  }).sort((a, b) => String(b.period_from).localeCompare(String(a.period_from)));

  // độ phủ khai báo: doanh thu CTKM COMMERCIAL/LOYALTY/PARTNER trên POS đã được gắn vào chương trình
  const ROI_NAT = new Set(['COMMERCIAL', 'LOYALTY', 'PARTNER']);
  const fpd = T(tables, 'fact_promo_day').filter((r) => ROI_NAT.has(r.nature));
  const unmapped = T(tables, 'campaign_unmapped').map((r) => ({
    name_pos: r.name_pos, nature: r.nature, brand: r.brand, first: r.first, last: r.last,
    days: num(r.days), bills: num(r.bills), net: num(r.net), disc: num(r.disc),
  }));
  const totNet = sum(fpd, (r) => r.net);
  const unNet = sum(unmapped, (r) => r.net);

  return {
    meta: {
      demo: res.some((r) => n0(r.demo) === 1),
      empty: !res.length,
      default_cm_pct: C.default_cm_pct, maturity_days: C.maturity_days, end_gap_days: C.end_gap_days ?? null,
    },
    taxonomy: {
      levers: C.levers, mechanics: C.mechanics, windows: C.windows, cadences: C.cadences,
      cost_types: C.cost_types, labels: C.labels, natures: CONTRACT.$promo_nature.labels,
      run_states: C.run_states ?? [],
      pre_kinds: C.pre_kinds, sources: C.sources, objectives: C.objectives,
      // quy chuẩn tên · đơn vị · công thức từng dòng của bảng chấm (docs/modules/M7_QUY_CHUAN.md)
      metrics: CONTRACT.$metrics,
    },
    // M7.1 · kế hoạch Pre-Analysis + kết quả thực tế nối qua campaign_id
    // M7.1 · phiếu đánh giá trước khi chạy (tools/preeval.py — khung PP672 × SALES = TC × AOV)
    preeval: {
      scenarios: CONTRACT.$preeval.scenarios,
      decisions: CONTRACT.$preeval.decisions,
      gates: CONTRACT.$preeval.gates,
      input_fields: CONTRACT.$preeval.input_fields.fields,
      input_levels: CONTRACT.$preeval.input_fields.levels,
      fix_levers: CONTRACT.$preeval.fix_levers,
      fix_targets: CONTRACT.$preeval.fix_targets,
      calib_min_n: CONTRACT.$preeval.calib_min_n,
      // bảng hiệu chỉnh: dự báo (bản khoá) cạnh thực tế của các chương trình M7.1 đã nối M7.2
      calib: T(tables, 'pre_calib').map((r) => ({
        program_id: r.program_id, campaign_id: r.campaign_id, quarter: r.quarter ?? null, brand: r.brand ?? null,
        lever: r.lever ?? null, label: r.label ?? null, locked_at: r.locked_at ?? null, lock_reason: r.lock_reason ?? null,
        plan_bills: num(r.plan_bills), act_bills: num(r.act_bills), plan_part: num(r.plan_part), act_part: num(r.act_part),
        plan_cannib: num(r.plan_cannib), act_cannib: num(r.act_cannib), plan_net_incr: num(r.plan_net_incr),
        act_net_incr: num(r.act_net_incr), plan_ebitda: num(r.plan_ebitda), act_ebitda: num(r.act_ebitda),
        err_ebitda: num(r.err_ebitda), usable: !!n0(r.usable), note: r.note ?? null,
      })),
      programs: Object.values(T(tables, 'pre_eval').reduce((m, r) => {
        const x = (m[r.program_id] ||= {
          id: r.program_id, name: r.name, brand: r.brand, stores: String(r.stores ?? '').split('|').filter(Boolean),
          date_from: r.date_from, date_to: r.date_to, days: num(r.days), objective: r.objective ?? null,
          lever: r.lever ?? null, status: r.status ?? null, decision: r.decision, decision_note: r.decision_note ?? null,
          // file đánh giá quý bản Final (S16): cột 'Việc cần làm' của file — null với chương trình bộ tính tự chấm
          action: r.action ?? null,
          campaign_id: r.campaign_id ?? null, quarter: r.quarter ?? null, season_factor: num(r.season_factor),
          scheme_mode: r.scheme_mode ?? null, tc_base: num(r.tc_base), participation_src: r.participation_src ?? null,
          cannib_src: r.cannib_src ?? null, other_cogs_pct: num(r.other_cogs_pct), opex_pct: num(r.opex_pct),
          base_note: r.base_note ?? null, input_source: r.input_source ?? null,
          missing: String(r.missing ?? '').split('|').filter(Boolean), scn: {}, fin: {}, schemes: [], base: [], inputs: [], fix: [],
        });
        if (r.decision === 'THIEU_SO') return m;            // chưa tính được — không có số kịch bản
        x.scn[r.scenario] = {
          bills: num(r.bills), bills_incr: num(r.bills_incr), cannib: num(r.cannib_pct), rev_incl: num(r.rev_incl),
          net_incr: num(r.net_incr), gp_incr: num(r.gp_incr), promo_cost: num(r.promo_cost),
          program_cost: num(r.program_cost), opex_incr: num(r.opex_incr), ebitda: num(r.ebitda_incr),
          ebitda_pct: num(r.ebitda_pct), roi: num(r.roi), breakeven_bills: num(r.breakeven_bills),
          max_cannib: num(r.max_cannib), redemption_needed: num(r.redemption_needed), stock_days: num(r.stock_days),
          gate_flags: r.gate_flags ?? null, tc_share: num(r.tc_share), safety_bills: num(r.safety_bills),
        };
        return m;
      }, {})).map((p) => {
        p.fin = T(tables, 'pre_eval_fin').filter((r) => r.program_id === p.id).reduce((m, r) => {
          (m[r.scenario] ||= []).push({
            row: r.row, label: r.label, base: num(r.base), without: num(r.without), with: num(r.with_promo),
            total: num(r.total), cannib: num(r.cannib_pct), incr: num(r.incr), incr_pct: num(r.incr_pct),
          });
          return m;
        }, {});
        p.schemes = T(tables, 'pre_eval_scheme').filter((r) => r.program_id === p.id).map((r) => ({
          id: r.scheme_id, name: r.scheme_name, condition: r.condition, benefit: r.benefit, bills: num(r.bills),
          bill_value: num(r.bill_value), discount: num(r.discount), rev: num(r.rev_after_disc), ta: num(r.ta),
          cogs: num(r.cogs), cogs_pct: num(r.cogs_pct), margin_pct: num(r.margin_pct), merch: num(r.merch_cost),
          promo_cost: num(r.promo_cost), note: r.basis_note ?? null,
        }));
        p.fix = T(tables, 'pre_eval_fix').filter((r) => r.program_id === p.id).map((r) => ({
          target: r.target, lever: r.lever, current: num(r.current), required: num(r.required),
          change: num(r.change), feasible: !!n0(r.feasible), best: !!n0(r.best), text: r.text ?? '',
        }));
        const lk = T(tables, 'pre_plan_lock').find((r) => r.program_id === p.id);
        p.lock = lk ? { locked_at: lk.locked_at, reason: lk.lock_reason, ebitda: num(lk.ebitda), bills: num(lk.bills) } : null;
        p.inputs = T(tables, 'pre_eval_input').filter((r) => r.program_id === p.id).map((r) => ({
          field: r.field, value: r.value ?? null, source: r.source ?? null, level: r.level, status: r.status,
          hint: r.hint ?? null,
        }));
        p.base = T(tables, 'pre_eval_base').filter((r) => r.program_id === p.id).map((r) => ({
          store: r.store, from: r.base_from ?? null, to: r.base_to ?? null, days: num(r.base_days),
          net: num(r.net_incl), tc: num(r.tc), guests: num(r.guests), aov: num(r.aov_incl), ta: num(r.ta_incl),
          tc_day: num(r.tc_day), tax_factor: num(r.tax_factor), disc_share: num(r.disc_share), note: r.note ?? null,
        }));
        return p;
      }),
      // file đánh giá quý bản Final đã trình CEO (tools/preeval_final.py): HĐ MKT mang về theo tháng + thông tin file
      tc: T(tables, 'pre_eval_tc').map((r) => ({
        program_id: r.program_id, quarter: r.quarter ?? null, month: r.month, mkt_bills: num(r.mkt_bills),
        bills_used: num(r.bills_used), unit_per_bill: num(r.unit_per_bill), incr_share: num(r.incr_share),
        mkt_bills_total: num(r.mkt_bills_total), tc_section: r.tc_section ?? null, note: r.note ?? null,
      })),
      final: T(tables, 'pre_eval_final').map((r) => ({
        quarter: r.quarter ?? null, key: r.key, label: r.label ?? null, value: r.value ?? null,
      })),
    },
    plan: T(tables, 'pre_plan').map((r) => ({
      pre_id: r.pre_id, campaign_id: r.campaign_id ?? null, name: r.name, brand: r.brand, kind: r.kind,
      plan_status: r.plan_status ?? null, est_tc: num(r.est_tc), base: num(r.base_gross), growth: num(r.growth),
      target: num(r.target_gross), incr: num(r.incr_gross), aov: num(r.target_aov), cogs: num(r.cogs_pct),
      promo_cost: num(r.promo_cost), fixed_cost: num(r.fixed_cost), total_cost: num(r.total_cost),
      nc: num(r.net_contrib), roi: num(r.roi), breakeven: num(r.breakeven_incr), driver: num(r.driver),
      assessment: r.assessment ?? null, file: r.source_file ?? null,
      label: r.label ?? null, period_from: r.period_from ?? null, period_to: r.period_to ?? null,
      act_sales: num(r.act_net), act_bills: num(r.act_promo_bills ?? r.act_tc), act_incr: num(r.incr_net),
      act_promo_net: num(r.act_promo_net),
      act_cost: num(r.cost_total), act_nc: num(r.flow_through), act_roi: num(r.roi_actual),
    })),
    // tên CTKM POS → chương trình (M7 tra ngược bảng CTKM theo doanh thu chạm)
    pos_map: Object.fromEntries(T(tables, 'dim_campaign').flatMap((d) => String(d.name_pos ?? '')
      .split('|').map((x) => x.trim()).filter(Boolean).map((x) => [x.toLowerCase(), d.campaign_id]))),
    campaigns,
    // số POS theo tháng × cửa hàng — màn hình cộng đúng kỳ + brand đang lọc
    month: T(tables, 'campaign_month').map((r) => ({
      id: r.campaign_id, m: r.month, s: r.store, bills: n0(r.bills), guests: n0(r.guests), net: n0(r.net),
      gross: n0(r.gross), disc: n0(r.disc), voucher: n0(r.voucher),
      dup_bills: n0(r.dup_bills), dup_guests: n0(r.dup_guests), dup_net: n0(r.dup_net),
    })),
    daily: T(tables, 'campaign_daily').map((r) => ({
      id: r.campaign_id, date: r.date, p: n0(r.in_period), act: num(r.act_net), exp: num(r.exp_net),
      bills: num(r.promo_bills),
    })),
    unmapped,
    issues: T(tables, 'campaign_issue').map((r) => ({ id: r.campaign_id, field: r.field, level: r.level, msg: r.msg })),
    coverage: { promo_net: totNet, unmapped_net: unNet, mapped_pct: div(totNet - unNet, totNet) },
  };
}

async function main() {
  const t0 = Date.now();
  log('─'.repeat(72));
  log('NOIRE — dựng dữ liệu từ data_input/*.xlsx');
  log('─'.repeat(72));

  const { tables, unknown, stray, files } = await readWorkbooks();
  const over = statsOf(tables);
  const hub = buildHub(tables, over, { unknown, stray });
  const mkt = buildMkt(tables, over);
  const campaign = buildCampaign(tables);

  await mkdir(OUT, { recursive: true });

  /* Hai bảng NẶNG tách ra file riêng.
     `daily` (2.373 dòng) chỉ M1 Doanh thu dùng, `product` (700 SKU) chỉ M2 Menu dùng —
     cộng lại chiếm ~80% dung lượng data.json. Để chung thì mọi người mở dashboard
     đều phải tải và phân tích cả hai, kể cả khi chỉ xem Scorecard.
     Tách ra, Rollup gói mỗi file vào đúng chunk của màn hình import nó. */
  // daily_party + guest_segment chỉ M1 dùng → đi cùng chunk với daily.
  const daily = { rows: hub.daily, party: hub.daily_party, segment: hub.guest_segment };
  // product.json = gói M2 theo tháng × cửa hàng; `legacy` là bảng luỹ kế cũ, chỉ dùng khi
  // data_input/ chưa có sheet product_month nào. capacity.json = heat · payment cho M3.
  const product = { ...hub.product_bundle, legacy: hub.product };
  const capacity = hub.capacity;
  delete hub.daily;
  delete hub.daily_party;
  delete hub.guest_segment;
  delete hub.product;
  delete hub.product_bundle;
  delete hub.capacity;

  // Chốt của hai khối được gộp lại, sắp theo SỐ chốt — không phải theo thứ tự
  // dựng — để bảng in ra đọc được từ trên xuống.
  const allQA = [...hub.qa, ...mkt.qa].sort((a, b) => a.no - b.no);
  const pass = allQA.filter((q) => q.ok).length;

  log('');
  log(`   ${files.length} file · ${hub.meta.months.length} tháng · ` +
      `${Object.keys(hub.stores).length} cửa hàng · ${product.items.length || product.legacy.length} SKU · ` +
      `${hub.store_month.length} dòng store×tháng` +
      (mkt.social.empty ? '' : ` · ${mkt.social.stat.pages} kênh social`));
  log('');
  log(`   CHỐT QA: ${pass}/${allQA.length} đạt`);
  for (const q of allQA) log(`     ${q.ok ? '✔' : '✖'} ${q.no}. ${q.name} — ${q.detail}`);

  const partial = Object.entries(hub.coverage).filter(([, v]) => v.partial).map(([m]) => m);
  if (partial.length) log(`\n   Tháng chưa trọn kỳ (loại khỏi mặc định): ${partial.join(', ')}`);

  // Chốt gác cổng kiểm TRƯỚC khi ghi — bản trước ghi JSON rồi mới chặn, nên Vercel
  // dừng deploy nhưng `npm run dev` ở máy vẫn hiện số sai. Nay fail là giữ nguyên bản cũ.
  const blocking = hub.qa.filter((q) => !q.ok && [1, 2, 3, 4].includes(q.no));
  if (blocking.length) {
    console.error('\n✖ Chốt gác cổng không đạt — KHÔNG ghi src/data/, giữ nguyên bản đang chạy:');
    for (const q of blocking) console.error(`   ${q.no}. ${q.name} — ${q.detail}`);
    process.exit(1);
  }

  // Ghi nguyên khối: ra .tmp hết rồi mới tráo — lỗi giữa chừng không để lại bộ JSON
  // nửa mới nửa cũ (data.json tháng mới đi cùng daily.json tháng cũ).
  const outputs = { 'daily.json': daily, 'product.json': product, 'capacity.json': capacity, 'data.json': hub,
                    'data_mkt.json': mkt, 'campaign.json': campaign };
  for (const [f, o] of Object.entries(outputs)) {
    await writeFile(path.join(OUT, f + '.tmp'), JSON.stringify(o), 'utf8');
  }
  for (const f of Object.keys(outputs)) {
    await rename(path.join(OUT, f + '.tmp'), path.join(OUT, f));
  }

  log('');
  const kb = (o) => (JSON.stringify(o).length / 1024).toFixed(0);
  log(`   → src/data/data.json      ${kb(hub)} KB   (tải ngay khi mở dashboard)`);
  log(`   → src/data/data_mkt.json  ${kb(mkt)} KB   (tải ngay khi mở dashboard)`);
  log(`   → src/data/daily.json     ${kb(daily)} KB   (chỉ tải khi mở M1 Doanh thu)`);
  log(`   → src/data/product.json   ${kb(product)} KB   (chỉ tải khi mở M2 Menu)`);
  log(`   → src/data/capacity.json  ${kb(capacity)} KB   (chỉ tải khi mở M3 Công suất)`);
  log(`   → src/data/campaign.json  ${kb(campaign)} KB   (chỉ tải khi mở cụm M7)${campaign.meta.demo ? ' · DỮ LIỆU MẪU' : ''}`);
  log(`   xong trong ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  log('─'.repeat(72));
}

main().catch(async (e) => {
  console.error('\n✖ Lỗi dựng dữ liệu:', e.message);
  const keep = path.join(OUT, 'data.json');
  // Giữ bản cũ và thoát 0 chỉ để `npm run dev` vẫn mở được app. update.py chạy với
  // --strict: lỗi phải trả mã 1, nếu không update.py tưởng thành công, ghi nhớ
  // thay đổi, và lần sau KHÔNG tự làm lại bước này.
  if (existsSync(keep) && !STRICT) {
    const kb = (await readFile(keep)).length / 1024;
    console.error(`  Giữ nguyên bản cũ src/data/data.json (${kb.toFixed(0)} KB) để app vẫn chạy được.`);
    process.exit(0);
  }
  process.exit(1);
});
