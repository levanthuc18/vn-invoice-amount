import assert from 'node:assert/strict';
import test from 'node:test';
import { parseVietnameseAmountInWords as parse } from '../dist/index.js';

const ok = {
  'Không đồng': 0n,
  'Mười đồng': 10n,
  'mười lăm đồng': 15n,
  'Hai mươi mốt nghìn đồng': 21_000n,
  'Một trăm lẻ năm đồng': 105n,
  'một trăm linh năm đồng': 105n,
  'Một triệu hai trăm ba mươi tư nghìn năm trăm đồng chẵn': 1_234_500n,
  'MOT TRIEU HAI TRAM NGAN DONG': 1_200_000n,
  'Ba tỷ không trăm linh hai triệu đồng./.': 3_002_000_000n,
};
for (const [text, value] of Object.entries(ok)) test(`đọc: ${text}`, () => {
  const r = parse(text);
  assert.equal(r.ok, true, JSON.stringify(r, (_k, v) => typeof v === 'bigint' ? `${v}` : v));
  assert.equal(r.value, value);
});

test('không đoán: từ chối kèm lý do, không ném lỗi', () => {
  for (const [text, reason] of [
    ['', 'EMPTY'], [null, 'EMPTY'], [undefined, 'EMPTY'], ['   ', 'EMPTY'],
    ['xin chào', 'UNSUPPORTED'], ['Một triệu phẩy năm đồng', 'UNSUPPORTED'], ['1000 đồng', 'UNSUPPORTED'],
    ['Một nghìn hai triệu đồng', 'UNSUPPORTED'], ['Một hai ba đồng', 'UNSUPPORTED'], ['triệu đồng', 'UNSUPPORTED'],
    ['Một nghìn tỷ đồng', 'UNSUPPORTED'], ['Một tỉ đồng', 'UNSUPPORTED'],
  ]) {
    const r = parse(text);
    assert.equal(r.ok, false, String(text));
    assert.equal(r.reason, reason, String(text));
  }
});

test('số âm trả trị tuyệt đối riêng', () => {
  for (const text of ['Âm một trăm nghìn đồng', 'Điều chỉnh giảm một trăm nghìn đồng']) {
    const r = parse(text);
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'NEGATIVE');
    assert.equal(r.magnitude, 100_000n);
  }
});

test('ngoại tệ được nhận ra, không quy đổi', () => {
  const r = parse('Một trăm đô la');
  assert.equal(r.ok, true);
  assert.equal(r.unit, 'FOREIGN');
  assert.equal(r.value, 100n);
});

// Bộ viết số thành chữ chỉ dùng trong test, độc lập với bộ đọc, để thử vòng khép kín.
const D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
function group(n, full) {
  const h = Math.floor(n / 100), t = Math.floor(n / 10) % 10, u = n % 10, out = [];
  if (h || full) out.push(D[h], 'trăm');
  if (t === 0) { if (u) { if (h || full) out.push('lẻ'); out.push(D[u]); } }
  else {
    if (t === 1) out.push('mười'); else out.push(D[t], 'mươi');
    if (u) out.push(t > 1 && u === 1 ? 'mốt' : u === 5 ? 'lăm' : t > 1 && u === 4 ? 'tư' : D[u]);
  }
  return out;
}
function write(value) {
  if (value === 0) return 'Không đồng';
  const parts = [[1e9, 'tỷ'], [1e6, 'triệu'], [1e3, 'nghìn'], [1, '']];
  const out = [];
  let rest = value;
  for (const [size, name] of parts) {
    const n = Math.floor(rest / size); rest %= size;
    if (!n) continue;
    out.push(...group(n, out.length > 0));
    if (name) out.push(name);
  }
  return out.join(' ') + ' đồng';
}
test('vòng khép kín: 0–1999 và 20.000 số giả ngẫu nhiên tới 999 tỷ', () => {
  const check = n => {
    const r = parse(write(n));
    assert.equal(r.ok, true, `${n}: ${write(n)} → ${r.detail}`);
    assert.equal(r.value, BigInt(n), write(n));
  };
  for (let n = 0; n < 2000; n++) check(n);
  let seed = 42;
  for (let i = 0; i < 20_000; i++) {
    seed = (seed * 48271) % 2147483647;
    check(Math.floor((seed / 2147483647) * 10 ** (1 + (i % 12))));
  }
});
