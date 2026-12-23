import assert from 'node:assert/strict';
import test from 'node:test';
import * as d from '../dist/index.js';

const p = s => { const v = d.parseExactDecimal(s); assert.ok(v, s); return v; };
test('chỉ nhận số thập phân viết thường', () => {
  for (const bad of ['', ' 1', '1,5', '1e3', '.5', '1.', 'NaN']) assert.equal(d.parseExactDecimal(bad), null, bad);
});
test('cộng, trừ, nhân không sai số dấu phẩy động', () => {
  assert.equal(d.formatExact(d.addExact([p('0.1'), p('0.2')])), '0.3');
  assert.equal(d.formatExact(d.subtractExact(p('1.10'), p('1.1'))), '0.00');
  assert.equal(d.formatExact(d.multiplyExact(p('999999999999.99'), p('1.1'))), '1099999999999.989');
});
test('làm tròn nửa đơn vị ra xa số 0', () => {
  for (const [a, scale, b] of [['2.5', 0, '3'], ['-2.5', 0, '-3'], ['2.449', 1, '2.4'], ['1', 2, '1.00'], ['-0.5', 0, '-1']])
    assert.equal(d.formatExact(d.roundHalfAwayFromZero(p(a), scale)), b);
});
test('so sánh, chia và lỗi mất chữ số', () => {
  assert.ok(d.exactEqual(p('1.0'), p('1.000')));
  assert.ok(d.lessThanOrEqualExact(p('-1'), p('0.5')));
  assert.equal(d.divideRoundedToSignificantDigits(p('1'), p('0'), 3), null);
  assert.equal(d.formatExact(d.divideRoundedToSignificantDigits(p('2'), p('3'), 3)), '0.667');
  assert.throws(() => d.rescale(p('1.25'), 1), /EXACT_DECIMAL_SCALE_LOSS/);
});
test('ví dụ trong README', () => {
  assert.equal(d.formatExact(d.roundHalfAwayFromZero(d.multiplyExact(p('3.5'), p('12345.67')), 0)), '43210');
});
