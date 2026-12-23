// Số thập phân chính xác trên bigint, dùng cho tiền và thuế. Không dùng Number ở bước nào.
// Exact decimal arithmetic on bigint for money and tax. Never goes through Number.

export interface ExactDecimal {
  readonly coefficient: bigint;
  readonly scale: number;
  readonly source: string;
}

const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;

export function parseExactDecimal(source: string): ExactDecimal | null {
  const match = DECIMAL.exec(source);
  if (!match) return null;
  const fraction = match[3] ?? '';
  const digits = `${match[2]}${fraction}`.replace(/^0+(?=\d)/u, '');
  const coefficient = BigInt(`${match[1]}${digits}`);
  return Object.freeze({ coefficient, scale: fraction.length, source });
}

function tenPow(power: number): bigint {
  return 10n ** BigInt(power);
}

export function rescale(value: ExactDecimal, scale: number): bigint {
  if (scale < value.scale) throw new Error('EXACT_DECIMAL_SCALE_LOSS');
  return value.coefficient * tenPow(scale - value.scale);
}

export function multiplyExact(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  return Object.freeze({
    coefficient: left.coefficient * right.coefficient,
    scale: left.scale + right.scale,
    source: `${left.source}*${right.source}`,
  });
}

export function addExact(values: readonly ExactDecimal[]): ExactDecimal {
  const scale = values.reduce((largest, value) => Math.max(largest, value.scale), 0);
  const coefficient = values.reduce((sum, value) => sum + rescale(value, scale), 0n);
  return Object.freeze({ coefficient, scale, source: values.map(value => value.source).join('+') });
}

export function subtractExact(left: ExactDecimal, right: ExactDecimal): ExactDecimal {
  const scale = Math.max(left.scale, right.scale);
  return Object.freeze({
    coefficient: rescale(left, scale) - rescale(right, scale),
    scale,
    source: `${left.source}-${right.source}`,
  });
}

export function roundHalfAwayFromZero(value: ExactDecimal, scale: number): ExactDecimal {
  if (value.scale <= scale) {
    return Object.freeze({ coefficient: rescale(value, scale), scale, source: value.source });
  }
  const divisor = tenPow(value.scale - scale);
  let coefficient = value.coefficient / divisor;
  const remainder = value.coefficient < 0n ? -(value.coefficient % divisor) : value.coefficient % divisor;
  if (remainder * 2n >= divisor) coefficient += value.coefficient < 0n ? -1n : 1n;
  return Object.freeze({ coefficient, scale, source: value.source });
}

export function exactEqual(left: ExactDecimal, right: ExactDecimal): boolean {
  const scale = Math.max(left.scale, right.scale);
  return rescale(left, scale) === rescale(right, scale);
}

export function absoluteExact(value: ExactDecimal): ExactDecimal {
  return Object.freeze({ ...value, coefficient: value.coefficient < 0n ? -value.coefficient : value.coefficient });
}

export function lessThanOrEqualExact(left: ExactDecimal, right: ExactDecimal): boolean {
  const scale = Math.max(left.scale, right.scale);
  return rescale(left, scale) <= rescale(right, scale);
}

export function halfStoredUnit(scale: number): ExactDecimal {
  return Object.freeze({ coefficient: 5n, scale: scale + 1, source: `0.${'0'.repeat(scale)}5` });
}

export function storedSignificantDigits(source: string): number {
  const unsigned = source.replace(/^-/, '');
  const [integer, fraction] = unsigned.split('.');
  if (integer === undefined) throw new Error('EXACT_DECIMAL_SOURCE_INVALID');
  if (/[1-9]/u.test(integer)) {
    const digits = `${integer.replace(/^0+/u, '')}${fraction ?? ''}`.replace(/0+$/u, '');
    return Math.max(1, digits.length);
  }
  const fractionalDigits = (fraction ?? '').replace(/^0+/u, '').replace(/0+$/u, '');
  return Math.max(1, fractionalDigits.length);
}

export function divideRoundedToSignificantDigits(numeratorValue: ExactDecimal,
  denominatorValue: ExactDecimal, significantDigits: number): ExactDecimal | null {
  if (denominatorValue.coefficient === 0n || !Number.isSafeInteger(significantDigits) || significantDigits < 1) {
    return null;
  }
  let numerator = numeratorValue.coefficient * tenPow(denominatorValue.scale);
  let denominator = denominatorValue.coefficient * tenPow(numeratorValue.scale);
  const negative = (numerator < 0n) !== (denominator < 0n);
  if (numerator < 0n) numerator = -numerator;
  if (denominator < 0n) denominator = -denominator;
  if (numerator === 0n) return Object.freeze({ coefficient: 0n, scale: 0, source: '0' });

  let exponent: number;
  if (numerator >= denominator) exponent = (numerator / denominator).toString().length - 1;
  else {
    let scaled = numerator;
    let leadingZeros = 0;
    while (scaled < denominator) { scaled *= 10n; leadingZeros++; }
    exponent = -leadingZeros;
  }
  const decimalPlaces = significantDigits - 1 - exponent;
  const scale = Math.max(0, decimalPlaces);
  const roundingUnit = decimalPlaces < 0 ? tenPow(-decimalPlaces) : 1n;
  const dividend = numerator * tenPow(scale);
  const divisor = denominator * roundingUnit;
  let rounded = dividend / divisor;
  if ((dividend % divisor) * 2n >= divisor) rounded++;
  const coefficient = (negative ? -rounded : rounded) * roundingUnit;
  return Object.freeze({ coefficient, scale, source: `${numeratorValue.source}/${denominatorValue.source}` });
}

export function formatExact(value: ExactDecimal): string {
  const negative = value.coefficient < 0n;
  const digits = (negative ? -value.coefficient : value.coefficient).toString().padStart(value.scale + 1, '0');
  const text = value.scale === 0 ? digits : `${digits.slice(0, -value.scale)}.${digits.slice(-value.scale)}`;
  return negative ? `-${text}` : text;
}
