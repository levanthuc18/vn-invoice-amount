// Đọc "số tiền bằng chữ" tiếng Việt thành số nguyên đồng (bigint).
// Parse Vietnamese amounts written in words into an integer number of dong (bigint).
//
// Hàm thuần: chỉ nhận chuỗi, không đọc tệp, mạng hay đồng hồ, không phụ thuộc gói nào.
// Không đoán: chuỗi không đọc chắc chắn trả ok: false, không trả 0, không ném lỗi.

export type AmountWordsUnit = 'VND' | 'FOREIGN' | 'NONE';

export type AmountWordsPrefix =
  | 'NONE'
  | 'ADJUSTMENT_INCREASE'
  | 'ADJUSTMENT_DECREASE'
  | 'NEGATIVE_WORD';

export type AmountWordsFailureReason = 'EMPTY' | 'NEGATIVE' | 'UNSUPPORTED';

interface AmountWordsParseBase {
  /** Chuỗi gốc, giữ nguyên để làm bằng chứng. */
  readonly text: string;
  /** Chuỗi đã bỏ dấu/viết thường/thay dấu câu bằng khoảng trắng. */
  readonly normalized: string;
  readonly unit: AmountWordsUnit;
  readonly prefix: AmountWordsPrefix;
}

export interface AmountWordsParseSuccess extends AmountWordsParseBase {
  readonly ok: true;
  /** Số nguyên đồng đọc được (luôn ≥ 0; dấu âm trả `ok: false`). */
  readonly value: bigint;
  readonly negative: false;
}

export interface AmountWordsParseFailure extends AmountWordsParseBase {
  readonly ok: false;
  readonly reason: AmountWordsFailureReason;
  /** Mã chi tiết: `EMPTY`, `NO_NUMBER`, `UNKNOWN_TOKEN:<tok>`, `DECIMAL_WORDS`, `SCALE_...`, … */
  readonly detail: string;
  readonly negative: boolean;
  /** Trị tuyệt đối đọc được khi `reason: 'NEGATIVE'`; `null` nếu không đọc được. */
  readonly magnitude: bigint | null;
  /** Token lạ (đã chuẩn hóa) nếu có — rỗng khi lỗi không do token lạ. */
  readonly unknownTokens: readonly string[];
}

export type AmountWordsParse = AmountWordsParseSuccess | AmountWordsParseFailure;

const DIGIT_WORDS = new Map<string, number>([
  ['khong', 0],
  ['mot', 1],
  ['hai', 2],
  ['ba', 3],
  ['bon', 4],
  ['tu', 4],
  ['nam', 5],
  ['lam', 5],
  ['nham', 5],
  ['sau', 6],
  ['bay', 7],
  ['tam', 8],
  ['chin', 9],
]);

/** `nghìn`/`ngàn` cùng nghĩa; `triệu` 1e6; `tỷ` 1e9. */
const SCALE_WORDS = new Map<string, bigint>([
  ['nghin', 1000n],
  ['ngan', 1000n],
  ['trieu', 1000000n],
  ['ty', 1000000000n],
]);

const CURRENCY_WORDS = new Map<string, AmountWordsUnit>([
  ['dong', 'VND'],
  ['vnd', 'VND'],
  ['usd', 'FOREIGN'],
  ['eur', 'FOREIGN'],
  ['euro', 'FOREIGN'],
  ['jpy', 'FOREIGN'],
  ['gbp', 'FOREIGN'],
  ['aud', 'FOREIGN'],
  ['cad', 'FOREIGN'],
  ['sgd', 'FOREIGN'],
  ['thb', 'FOREIGN'],
  ['cny', 'FOREIGN'],
  ['krw', 'FOREIGN'],
  ['do', 'FOREIGN'],
]);

/** Từ đệm cuối câu: `chẵn` = không có phần lẻ; `lẻ`/`linh` cuối câu cũng chỉ là từ đệm. */
const TAIL_FILLERS = new Set(['chan']);

/**
 * Chuẩn hóa chuỗi để so: NFD bỏ dấu, `đ → d`, chữ thường, mọi ký tự ngoài `[a-z0-9]` thành
 * khoảng trắng. `đ` KHÔNG tự tách bằng NFD nên phải thay riêng.
 */
export function normalizeAmountWords(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();
}

function isNumberStart(token: string): boolean {
  return DIGIT_WORDS.has(token) || token === 'muoi';
}

function groupOf(tokens: readonly string[], start: number): { value: bigint; next: number } | null {
  let index = start;
  let value = 0n;
  let consumed = false;

  // Hàng trăm: "<số> trăm" (kể cả "không trăm").
  const hundredDigit = DIGIT_WORDS.get(tokens[index] ?? '');
  if (hundredDigit !== undefined && tokens[index + 1] === 'tram') {
    value += BigInt(hundredDigit) * 100n;
    index += 2;
    consumed = true;
  } else if (tokens[index] === 'tram') {
    return null;
  }

  const marker = tokens[index];

  // "lẻ"/"linh" là từ đệm hàng chục ("một trăm lẻ một").
  if (marker === 'le' || marker === 'linh') {
    if (!consumed) return null;
    const unit = DIGIT_WORDS.get(tokens[index + 1] ?? '');
    // "một trăm lẻ" (thiếu chữ số sau "lẻ") vẫn trả phần đã đọc để từ chối đúng token "lẻ".
    if (unit === undefined) return { value, next: index };
    value += BigInt(unit);
    return { value, next: index + 2 };
  }

  // "mười"/"mươi" đứng một mình = 10.
  if (marker === 'muoi') {
    value += 10n;
    index += 1;
    const unit = DIGIT_WORDS.get(tokens[index] ?? '');
    if (unit !== undefined) {
      value += BigInt(unit);
      index += 1;
    }
    return { value, next: index };
  }

  const digit = DIGIT_WORDS.get(marker ?? '');
  if (digit !== undefined) {
    if (tokens[index + 1] === 'muoi') {
      value += BigInt(digit) * 10n;
      index += 2;
      const unit = DIGIT_WORDS.get(tokens[index] ?? '');
      if (unit !== undefined) {
        value += BigInt(unit);
        index += 1;
      }
    } else {
      value += BigInt(digit);
      index += 1;
    }
    consumed = true;
  }

  return consumed ? { value, next: index } : null;
}

type NumberParse =
  | { ok: true; value: bigint }
  | { ok: false; detail: string; unknownTokens: readonly string[] };

function parseNumberTokens(tokens: readonly string[]): NumberParse {
  let index = 0;
  let total = 0n;
  let pending: bigint | null = null;
  let lastScale: bigint | null = null;

  while (index < tokens.length) {
    const token = tokens[index] ?? '';
    const scale = SCALE_WORDS.get(token);

    if (scale !== undefined) {
      // Thứ tự bậc phải giảm dần (tỷ → triệu → nghìn); ngược/lặp bậc ⇒ từ chối an toàn.
      if (lastScale !== null && scale >= lastScale) {
        return { ok: false, detail: `SCALE_ORDER:${token}`, unknownTokens: [token] };
      }
      if (pending === null) {
        return { ok: false, detail: `SCALE_WITHOUT_NUMBER:${token}`, unknownTokens: [token] };
      }
      total += pending * scale;
      pending = null;
      lastScale = scale;
      index += 1;
      continue;
    }

    const group = groupOf(tokens, index);
    if (group === null) {
      const unknown = DIGIT_WORDS.has(token) || token === 'muoi' || token === 'tram' ||
        token === 'le' || token === 'linh' ? [] : [token];
      return {
        ok: false,
        detail: unknown.length > 0 ? `UNKNOWN_TOKEN:${token}` : `INVALID_SEQUENCE:${token}`,
        unknownTokens: unknown,
      };
    }

    // Đã đọc một cụm số mà chưa gặp bậc ⇒ hai cụm số rời nhau.
    if (pending !== null) return { ok: false, detail: 'SEPARATE_NUMBERS', unknownTokens: [] };

    pending = group.value;
    index = group.next;
  }

  if (pending === null) {
    // Bậc đứng cuối câu là hợp lệ: "hai mươi hai nghìn" = 22.000 (nhóm sau bằng 0, đọc tắt).
    if (lastScale !== null) return { ok: true, value: total };
    return { ok: false, detail: 'NO_NUMBER', unknownTokens: [] };
  }
  return { ok: true, value: total + pending };
}

interface SuffixStrip {
  readonly unit: AmountWordsUnit;
  readonly end: number;
}

function stripSuffix(tokens: readonly string[]): SuffixStrip {
  let end = tokens.length;
  while (end > 0 && TAIL_FILLERS.has(tokens[end - 1] ?? '')) end -= 1;

  let unit: AmountWordsUnit = 'NONE';
  if (end >= 2 && tokens[end - 2] === 'do' && tokens[end - 1] === 'la') {
    unit = 'FOREIGN';
    end -= 2;
  } else {
    // "đồng lẻ"/"đồng linh": từ đệm SAU đơn vị tiền (khác "một trăm lẻ" — "lẻ" nằm trong số).
    if (end >= 2 && (tokens[end - 1] === 'le' || tokens[end - 1] === 'linh') &&
      CURRENCY_WORDS.has(tokens[end - 2] ?? '')) {
      end -= 1;
    }
    const currency = end >= 1 ? CURRENCY_WORDS.get(tokens[end - 1] ?? '') : undefined;
    if (currency !== undefined) {
      unit = currency;
      end -= 1;
    }
  }

  while (end > 0 && TAIL_FILLERS.has(tokens[end - 1] ?? '')) end -= 1;

  return { unit, end };
}

type PrefixParse =
  | { kind: 'NONE' | 'ADJUSTMENT_INCREASE' | 'ADJUSTMENT_DECREASE' | 'NEGATIVE_WORD' }
  | { kind: 'UNSUPPORTED'; detail: string };

function parsePrefix(tokens: readonly string[]): PrefixParse {
  const joined = tokens.join(' ');
  if (tokens.length === 0) return { kind: 'NONE' };
  if (joined === 'am' || joined === 'tru') return { kind: 'NEGATIVE_WORD' };
  if (joined === 'dieu chinh giam' || joined === 'giam') return { kind: 'ADJUSTMENT_DECREASE' };
  if (joined === 'dieu chinh tang' || joined === 'tang') return { kind: 'ADJUSTMENT_INCREASE' };
  if (joined === 'dieu chinh') return { kind: 'UNSUPPORTED', detail: 'ADJUSTMENT_WITHOUT_DIRECTION' };
  return { kind: 'UNSUPPORTED', detail: `UNKNOWN_PREFIX:${joined}` };
}

function failure(
  text: string,
  normalized: string,
  reason: AmountWordsFailureReason,
  detail: string,
  extra: {
    unit?: AmountWordsUnit;
    prefix?: AmountWordsPrefix;
    negative?: boolean;
    magnitude?: bigint | null;
    unknownTokens?: readonly string[];
  } = {},
): AmountWordsParseFailure {
  return Object.freeze({
    ok: false as const,
    reason,
    detail,
    text,
    normalized,
    unit: extra.unit ?? 'NONE',
    prefix: extra.prefix ?? 'NONE',
    negative: extra.negative ?? false,
    magnitude: extra.magnitude ?? null,
    unknownTokens: Object.freeze([...(extra.unknownTokens ?? [])]),
  });
}

/**
 * Đọc "tổng tiền bằng chữ" tiếng Việt thành số nguyên đồng.
 *
 * Hỗ trợ: có/không dấu, hoa/thường, khoảng trắng thừa, dấu câu `.,;:/-()`; "không", "một/mốt",
 * "hai", "ba", "bốn/tư", "năm/lăm/nhăm", "sáu", "bảy", "tám", "chín", "mười/mươi", "trăm",
 * "nghìn/ngàn", "triệu", "tỷ", "linh/lẻ", "đồng", "chẵn"; đơn vị ngoại tệ (USD/EUR/đô la…)
 * được nhận nhưng KHÔNG quy đổi.
 *
 * Trả `ok: false` (không ném lỗi, không trả 0) khi: chuỗi rỗng; có từ lạ; có phần thập phân bằng
 * chữ ("phẩy"/"xu"); hai cụm số rời; bậc sai thứ tự; có dấu âm/điều chỉnh giảm (`reason:
 * 'NEGATIVE'`, kèm `magnitude`).
 */
export function parseVietnameseAmountInWords(
  text: string | null | undefined,
): AmountWordsParse {
  const raw = typeof text === 'string' ? text : '';
  const normalized = normalizeAmountWords(raw);
  if (normalized === '') return failure(raw, normalized, 'EMPTY', 'EMPTY');

  const tokens = normalized.split(' ').filter((token) => token !== '');
  const suffix = stripSuffix(tokens);
  const end = suffix.end;

  const decimalIndex = tokens.findIndex((token, index) =>
    index < end && (token === 'phay' || token === 'xu' || token === 'hao'));
  if (decimalIndex >= 0) {
    return failure(raw, normalized, 'UNSUPPORTED', 'DECIMAL_WORDS', {
      unit: suffix.unit,
      unknownTokens: [tokens[decimalIndex] ?? ''],
    });
  }

  // "Bằng chữ" không chứa chữ số Ả Rập; gặp số viết bằng chữ số ⇒ từ chối (không tự đọc số).
  const numericIndex = tokens.findIndex((token, index) => index < end && /^\d+$/u.test(token));
  if (numericIndex >= 0) {
    return failure(raw, normalized, 'UNSUPPORTED', 'NUMERIC_DIGITS', {
      unit: suffix.unit,
      unknownTokens: [tokens[numericIndex] ?? ''],
    });
  }

  let numberStart = -1;
  for (let index = 0; index < end; index += 1) {
    const token = tokens[index] ?? '';
    if (isNumberStart(token) || SCALE_WORDS.has(token)) {
      numberStart = index;
      break;
    }
  }

  const prefix = parsePrefix(numberStart < 0 ? tokens.slice(0, end) : tokens.slice(0, numberStart));
  if (prefix.kind === 'UNSUPPORTED') {
    return failure(raw, normalized, 'UNSUPPORTED', prefix.detail, { unit: suffix.unit });
  }

  const prefixKind: AmountWordsPrefix = prefix.kind;
  const negative = prefix.kind === 'NEGATIVE_WORD' || prefix.kind === 'ADJUSTMENT_DECREASE';

  if (numberStart < 0) {
    return failure(raw, normalized, 'UNSUPPORTED', 'NO_NUMBER', {
      unit: suffix.unit,
      prefix: prefixKind,
      negative,
    });
  }

  const numberTokens = tokens.slice(numberStart, end);
  const parsed = parseNumberTokens(numberTokens);

  if (!parsed.ok) {
    return failure(raw, normalized, 'UNSUPPORTED', parsed.detail, {
      unit: suffix.unit,
      prefix: prefixKind,
      negative,
      unknownTokens: parsed.unknownTokens,
    });
  }

  if (negative) {
    return failure(raw, normalized, 'NEGATIVE', prefix.kind === 'NEGATIVE_WORD'
      ? 'NEGATIVE_WORD'
      : 'ADJUSTMENT_DECREASE', {
      unit: suffix.unit,
      prefix: prefixKind,
      negative: true,
      magnitude: parsed.value,
    });
  }

  return Object.freeze({
    ok: true as const,
    value: parsed.value,
    text: raw,
    normalized,
    unit: suffix.unit,
    prefix: prefixKind,
    negative: false as const,
  });
}
