/**
 * NGHIỆM THU M3 · CÔNG SUẤT & KÊNH BÁN (brief "BẢN DÀNH CHO TÀI CHÍNH", mục 5)
 *   node scripts/test-m3.mjs            in bảng PASS/FAIL ra console
 *   node scripts/test-m3.mjs --md FILE  ghi thêm biên bản Markdown
 *
 * Chạy ĐÚNG hàm tính của màn hình (src/views/capacity/m3Model.ts — Node ≥ 23 tự bóc kiểu TS)
 * trên dữ liệu thật src/data/*.json. Test cần trình duyệt (T13 quét DOM, T18 in PDF,
 * T22–T24 thanh lọc) chạy ở bước kiểm trên localhost — script này ghi rõ là "BROWSER".
 */
import { readFileSync, writeFileSync } from 'node:fs';
import * as M from '../src/views/capacity/m3Model.ts';

const D = JSON.parse(readFileSync(new URL('../src/data/data.json', import.meta.url), 'utf8'));
const CAP = JSON.parse(readFileSync(new URL('../src/data/capacity.json', import.meta.url), 'utf8'));
const B = CAP.m3;
if (!B) { console.error('capacity.json chưa có khối m3 — chạy build_month --parts=pos rồi build-data'); process.exit(1); }
const SM = D.store_month, COV = D.coverage, ST = D.stores, ALLM = D.meta.months;
const CORE = Object.keys(ST).filter((k) => ['core', 'flagship'].includes(ST[k].tier));
const OTHER = Object.keys(ST).filter((k) => !CORE.includes(k));
const range = (a, b) => ALLM.filter((m) => m >= a && m <= b);

const SETS = {
  A: { label: 'Toàn chuỗi 7 CH · T1–T10', months: range('2026-01', '2026-10'), stores: CORE },
  B: { label: 'Toàn chuỗi 7 CH · T10–T10', months: range('2026-10', '2026-10'), stores: CORE },
  C: { label: 'NJFB (The Crest + SSV) · T8–T10', months: range('2026-08', '2026-10'), stores: ['NJFB_CRE', 'NJFB_SSV'] },
  D: { label: 'NDC + Cửa hàng khác bật · T5–T5', months: range('2026-05', '2026-05'), stores: ['NDC_NTMK', 'NDC_BKL', ...OTHER] },
  E: { label: '1 cửa hàng — NCB · The Mett · T1–T10', months: range('2026-01', '2026-10'), stores: ['NCB_MET'] },
  F: { label: 'Lẫn brand — NCB · SKC + NDC · The Berkley · T8–T10', months: range('2026-08', '2026-10'), stores: ['NCB_SKC', 'NDC_BKL'] },
};

const out = [];
const rec = (id, name, set, expect, actual, pass, note = '') => out.push({ id, name, set, expect: String(expect), actual: String(actual), res: pass === null ? 'BROWSER' : pass ? 'PASS' : 'FAIL', note });
const vnd = (x) => Math.round(x).toLocaleString('vi-VN');
const last = (rows) => rows[rows.length - 1];
const sumDetail = (rows) => rows.filter((r) => r.kind !== 'total').reduce((a, r) => ({ net: a.net + r.net, tc: a.tc + r.tc }), { net: 0, tc: 0 });
const eq0 = (a, b) => Math.round(a - b) === 0;

for (const [k, s] of Object.entries(SETS)) {
  const q = { months: s.months, stores: s.stores, seg: 'ALL' };
  const m1 = M.m1Totals(SM, q);
  const ch = M.channelRows(B, q), pay = M.payRows(B, q), dp = M.daypartRows(B, q), heat = M.heatGrid(B, q);
  const adj = M.adjTotals(B, q);

  rec('T1', 'Σ Net bảng Kênh = Net M1', k, vnd(m1.net), vnd(last(ch).net), eq0(last(ch).net, m1.net), `lệch ${vnd(last(ch).net - m1.net)} đ`);
  rec('T2', 'Σ TC bảng Kênh = TC M1', k, m1.tc, last(ch).tc, last(ch).tc === m1.tc, `lệch ${last(ch).tc - m1.tc} HĐ`);
  const shareSum = pay.filter((r) => r.kind !== 'total').reduce((a, r) => a + (r.share ?? 0), 0);
  rec('T3', 'Σ Net PTTT (gồm đối soát) = Net M1; Σ% = 100,0%', k, `${vnd(m1.net)} · 100,0%`, `${vnd(last(pay).net)} · ${(shareSum * 100).toFixed(1).replace('.', ',')}%`,
      eq0(last(pay).net, m1.net) && Math.abs(shareSum - 1) < 0.0005);
  rec('T4', 'Σ TC PTTT = TC M1', k, m1.tc, last(pay).tc, last(pay).tc === m1.tc);
  const heatBack = heat.rowTotal.reduce((a, r) => a + (r.avg ?? 0) * r.days, 0) + adj.net;
  rec('T5', 'Σ khung giờ = Σ heatmap (TB/ngày × số ngày) = Net M1', k, vnd(m1.net), `${vnd(last(dp.rows).net)} · ${vnd(heatBack)}`,
      eq0(last(dp.rows).net, m1.net) && Math.abs(heatBack - m1.net) < 1);

  const dw = M.dwellStats(B, q);
  rec('T6', 'Số HĐ tính thời gian ngồi ≤ TC kỳ lọc', k, `≤ ${m1.tc}`, dw.chain.n, dw.chain.n <= m1.tc,
      `TB ${dw.chain.mean?.toFixed(1)}′ · trung vị ${dw.chain.median}′ · loại ${dw.chain.over} HĐ > 240′`);

  const z = M.zoneRows(B, q, 14);
  const taiCho = ch.find((r) => r.key === 'TAI_CHO')?.net ?? 0;
  rec('T7', 'Σ Net khu vực (gồm Khác) = Net tại chỗ', k, vnd(taiCho), vnd(last(z).net), eq0(last(z).net, taiCho));

  const sf = M.staffRows(B, q, 12);
  const maxAcc = Math.max(...sf.filter((r) => r.kind === 'detail').map((r) => r.net));
  rec('T8', 'Tài khoản thu ngân: max ≤ Net kỳ · Σ (gồm Khác) = Net M1', k, `≤ ${vnd(m1.net)} · ${vnd(m1.net)}`, `${vnd(maxAcc)} · ${vnd(last(sf).net)}`,
      maxAcc <= m1.net && eq0(last(sf).net, m1.net));

  const okSel = (r) => s.months.includes(r[0]) && s.stores.includes(r[1]);
  const tcCh = B.channel.filter(okSel).reduce((a, r) => a + r[7], 0);
  const tcPay = B.pay.filter(okSel).reduce((a, r) => a + r[5], 0);
  const tcDp = B.daypart.filter(okSel).reduce((a, r) => a + r[5], 0);
  const khac = B.channel.filter(okSel).filter((r) => r[3] === 'KHAC').reduce((a, r) => a + r[7], 0);
  rec('T9', 'Mỗi bill đúng 1 kênh phục vụ', k, '0 HĐ ngoài kênh; ΣTC kênh = ΣTC PTTT = ΣTC khung giờ', `${khac} · ${tcCh}/${tcPay}/${tcDp}`,
      khac === 0 && tcCh === tcPay && tcCh === tcDp);
  rec('T10', 'Không còn BOOKING trên trục Kênh phục vụ', k, 'không có', ch.map((r) => r.label).join(' | '),
      !ch.some((r) => /booking/i.test(r.key + r.label)));
  rec('T11', 'Không còn dòng PTTT chưa thuộc nhóm', k, 0, B.unmapped_pay.length + pay.filter((r) => r.key === 'UNMAPPED').length,
      !B.unmapped_pay.length && !pay.some((r) => r.key === 'UNMAPPED'));

  const tables = { Kênh: ch, 'Nguồn khách': M.sourceRows(B, q), PTTT: pay, 'Khung giờ': dp.rows, 'Khu vực': z, 'Thu ngân': sf };
  const bad12 = [];
  for (const [n, rows] of Object.entries(tables)) {
    const sd = sumDetail(rows);
    if (!eq0(sd.net, last(rows).net) || sd.tc !== last(rows).tc) bad12.push(n);
  }
  for (const g of pay) if (g.kind === 'detail' && g.children.length) {
    const c = g.children.reduce((a, r) => a + r.net, 0);
    if (!eq0(c, g.net)) bad12.push(`PTTT/${g.label}`);
  }
  const cbm = M.channelByMonth(B, q, COV);
  cbm.months.forEach((_, i) => { if (!eq0(cbm.lines.reduce((a, l) => a + l.by[i], 0), cbm.total.by[i])) bad12.push(`Kênh×tháng/${cbm.months[i]}`); });
  if (!eq0(cbm.total.total, m1.net)) bad12.push('Kênh×tháng/Tổng≠M1');
  if (s.stores.length > 1) {
    const cmp = M.storeCompare(B, SM, ST, q, M.prevMonths(ALLM, s.months), COV);
    const sumStores = cmp.filter((r) => r.kind === 'store').reduce((a, r) => a + r.net, 0);
    if (!eq0(sumStores, last(cmp).net) || !eq0(last(cmp).net, m1.net)) bad12.push('So sánh CH');
    for (const g of cmp.filter((r) => r.kind === 'group')) {
      const s2 = cmp.filter((r) => r.kind === 'store' && r.group === g.group).reduce((a, r) => a + r.net, 0);
      if (!eq0(s2, g.net)) bad12.push(`So sánh CH/${g.label}`);
    }
  }
  rec('T12', 'Dòng TỔNG mỗi bảng = Σ dòng chi tiết', k, 'lệch 0 ở mọi bảng', bad12.length ? bad12.join(', ') : 'lệch 0', !bad12.length);

  rec('T14', 'Heatmap: hàng đầu = Thứ 2 · có hàng/cột Tổng', k, 'Thứ 2 · 7 hàng + Tổng',
      `${heat.grid.length} hàng · cột Tổng ${heat.rowTotal.length} · hàng Tổng ${heat.colTotal.length}`, heat.grid.length === 7 && heat.rowTotal.length === 7 && heat.colTotal.length === heat.cols.length,
      'Nhãn "Thứ 2" đầu bảng + chú giải đơn vị kiểm trên DOM');

  // T16 — nút gạt phân khúc
  const qs = { ...q, seg: 'solo' }, qp = { ...q, seg: 'party' };
  const dS = M.daypartRows(B, qs).rows, dP = M.daypartRows(B, qp).rows;
  const hS = M.heatGrid(B, qs), hP = M.heatGrid(B, qp);
  const wS = M.dwellStats(B, qs).chain, wP = M.dwellStats(B, qp).chain;
  const segOk = eq0(last(dS).net + last(dP).net, last(dp.rows).net) && last(dS).tc + last(dP).tc === last(dp.rows).tc
    && eq0(hS.sumNet + hP.sumNet, heat.sumNet) && wS.n + wP.n === dw.chain.n;
  const isolated = JSON.stringify(M.payRows(B, qp)) === JSON.stringify(pay);
  rec('T16', 'Lẻ + Tiệc = Tất cả · nút gạt không đổi Kênh/TT/KPI/đối soát', k, 'bằng nhau · không đổi',
      `Lẻ ${vnd(last(dS).net)} + Tiệc ${vnd(last(dP).net)} = ${vnd(last(dS).net + last(dP).net)} (Tất cả ${vnd(last(dp.rows).net)})`,
      segOk && isolated, 'KPI · Kênh · đối soát dùng q cố định seg=ALL trong view');

  // T19 / T20 — cộng dồn cửa hàng / brand
  const perStore = s.stores.reduce((a, st) => a + last(M.channelRows(B, { ...q, stores: [st] })).net, 0);
  rec('T19', 'Net(phạm vi) = Σ Net từng cửa hàng lọc riêng', k, vnd(m1.net), vnd(perStore), eq0(perStore, m1.net));
}

// T6 / T7 — đổi theo bộ lọc A ↔ B
{
  const qa = { months: SETS.A.months, stores: SETS.A.stores }, qb = { months: SETS.B.months, stores: SETS.B.stores };
  const a = M.dwellStats(B, qa).chain, b = M.dwellStats(B, qb).chain;
  rec('T6', 'Thời gian ngồi đổi theo lọc (A ≠ B)', 'A↔B', 'A ≠ B', `A ${a.mean?.toFixed(2)}′/${a.n} HĐ · B ${b.mean?.toFixed(2)}′/${b.n} HĐ`, a.mean !== b.mean && a.n !== b.n);
  const zi = (q) => M.zoneRows(B, q, 99).find((r) => r.store === 'NCB_MET' && /^inside$/i.test(r.label))?.net ?? 0;
  rec('T7', '"Inside · The Mett" ở B < ở A', 'A↔B', 'B < A', `A ${vnd(zi(qa))} · B ${vnd(zi(qb))}`, zi(qb) < zi(qa));
  const top = (q) => Math.max(...M.staffRows(B, q, 12).filter((r) => r.kind === 'detail').map((r) => r.net));
  rec('T8', 'Tài khoản lớn nhất đổi theo lọc', 'A↔B', 'B < A', `A ${vnd(top(qa))} · B ${vnd(top(qb))}`, top(qb) < top(qa));
}

// T17 — kỳ chưa đủ ngày
{
  const ms = ['2026-11'], pv = M.prevMonths(ALLM, ms);
  const q = { months: ms, stores: CORE };
  const cur = M.kpi(SM, q, COV), prev = M.kpi(SM, { months: pv, stores: CORE }, COV);
  const partial = [...ms, ...pv].some((m) => COV[m]?.partial);
  const d = M.kpiDelta(cur, prev, partial);
  const want = (cur.net / COV['2026-11'].days_data) / (prev.net / COV['2026-10'].days_data) - 1;
  rec('T17', 'Kỳ chưa đủ ngày → Δ theo bình quân/ngày + ⚠', 'T11/26', `⚠ · Δ ${(want * 100).toFixed(2)}%`, `${partial ? '⚠' : 'không cờ'} · Δ ${(d.net * 100).toFixed(2)}%`,
      partial && Math.abs(d.net - want) < 1e-9, `T11 có ${COV['2026-11'].days_data}/${COV['2026-11'].days_month} ngày`);
}

// T20 — cộng dồn brand
for (const br of ['NCB', 'NDC', 'NJFB']) {
  const list = CORE.filter((c) => ST[c].brand === br), q = { months: SETS.A.months, stores: list };
  const net = last(M.channelRows(B, q)).net;
  const per = list.reduce((a, s) => a + last(M.channelRows(B, { ...q, stores: [s] })).net, 0);
  rec('T20', `Net(brand ${br}) = Σ Net cửa hàng của brand`, `${br} · T1–T10`, vnd(M.m1Totals(SM, q).net), `${vnd(net)} · Σ ${vnd(per)}`, eq0(net, per) && eq0(net, M.m1Totals(SM, q).net));
}

// T21 — map cửa hàng
{
  const known = new Set(Object.keys(ST));
  const bad = [...new Set(B.channel.filter((r) => !known.has(r[1])).map((r) => r[1]))];
  const net = (s, ms) => B.channel.filter((r) => r[1] === s && ms.includes(r[0])).reduce((a, r) => a + r[6], 0);
  const act = { NCB_SKC: range('2026-02', '2026-10'), NJFB_CRE: range('2026-04', '2026-10'), NDC_BKL: range('2026-08', '2026-10') };
  const z = Object.entries(act).map(([s, ms]) => `${s} ${vnd(net(s, ms))}`);
  rec('T21', 'Mọi bill có store_id hợp lệ · SKC/Crest/Berkley > 0', 'T1–T10', '0 bill lạ · cả 3 > 0', `${bad.length} mã lạ · ${z.join(' · ')}`,
      !bad.length && Object.entries(act).every(([s, ms]) => net(s, ms) > 0), 'ETL map qua dim_store.aliases (store_code), không dò chuỗi trong JS');
}

// T25 — Cửa hàng khác
{
  const ms = SETS.D.months;
  const on = M.m1Totals(SM, { months: ms, stores: SETS.D.stores }).net, off = M.m1Totals(SM, { months: ms, stores: ['NDC_NTMK', 'NDC_BKL'] }).net;
  const oth = M.m1Totals(SM, { months: ms, stores: OTHER }).net;
  const cmp = M.storeCompare(B, SM, ST, { months: ms, stores: SETS.D.stores }, M.prevMonths(ALLM, ms), COV);
  const grp = cmp.find((r) => r.kind === 'group' && r.group === 'Khác');
  const mixed = cmp.some((r) => r.kind === 'store' && OTHER.includes(r.key) && r.group !== 'Khác');
  rec('T25', 'Bật "Cửa hàng khác": Net tăng đúng bằng nhóm Khác · nhóm Khác riêng', 'D', vnd(oth), `${vnd(on - off)} · nhóm Khác ${vnd(grp?.net ?? 0)}`,
      eq0(on - off, oth) && grp && eq0(grp.net, oth) && !mixed);
}

// T27 — bảng cấp lọc trong hợp đồng + đã chép sang data.json cho thanh lọc
{
  const C = JSON.parse(readFileSync(new URL('../data_contract.json', import.meta.url), 'utf8'));
  const need = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9', 'm10', 'm11', 'r1'];
  const FL = C.$filter_level?.modules ?? {};
  const miss = need.filter((k) => !FL[k] || !['store', 'brand', 'chain'].includes(FL[k].store) || !FL[k].time);
  const inHub = need.filter((k) => !D.filter_level?.[k]);
  rec('T27', 'data_contract.json đủ 13 module filter_level (không còn "?") · đã vào data.json', '—', '13/13',
      `${need.length - miss.length}/13 · data.json ${need.length - inHub.length}/13`, !miss.length && !inHub.length,
      miss.length ? `thiếu: ${miss.join(', ')}` : '');
}

// Test chạy trên trình duyệt (localhost) — kết quả ghi ở docs/modules/M3_nghiem_thu/ket_qua_test_browser.md
const pend = [
  ['T13', 'Định dạng số (quét DOM M3)'], ['T15', 'Không còn thẻ "Thiếu …" màu đỏ'], ['T18', 'In Báo Cáo A4 ngang'],
  ['T22', 'Logic cây chọn cửa hàng'], ['T23', 'Kỳ: Từ > Đến tự đổi chỗ · kỳ so sánh'], ['T24', 'Giữ state qua M0…M11 · URL hash'],
  ['T26', 'Toàn Hub: bộ lọc E → M0 = M1 = M3 + thông báo cấp lọc'],
];
for (const [id, n] of pend) rec(id, n, '—', '—', '—', null, 'kiểm trên localhost — xem ket_qua_test_browser.md');

const order = (id) => Number(id.slice(1));
out.sort((a, b) => order(a.id) - order(b.id));
const pass = out.filter((r) => r.res === 'PASS').length, fail = out.filter((r) => r.res === 'FAIL').length;
console.log('\nNGHIỆM THU M3 — dữ liệu', D.meta.built);
for (const r of out) console.log(`${r.res.padEnd(7)} ${r.id.padEnd(4)} [${r.set}] ${r.name}\n          kỳ vọng: ${r.expect}\n          thực tế: ${r.actual}${r.note ? `\n          ghi chú: ${r.note}` : ''}`);
console.log(`\nTỔNG: ${pass} PASS · ${fail} FAIL · ${out.length - pass - fail} cần trình duyệt/chờ duyệt\n`);

const md = process.argv.indexOf('--md');
if (md > 0) {
  const lines = ['| # | Bộ lọc | Kiểm tra | Kỳ vọng | Thực tế | Kết quả |', '|---|---|---|---|---|---|',
    ...out.map((r) => `| ${r.id} | ${r.set} | ${r.name}${r.note ? ` <br><small>${r.note}</small>` : ''} | ${r.expect} | ${r.actual} | **${r.res}** |`)];
  writeFileSync(process.argv[md + 1], lines.join('\n') + '\n');
}
process.exit(fail ? 1 : 0);
