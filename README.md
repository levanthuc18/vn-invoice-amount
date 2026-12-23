# vn-invoice-amount

Đọc **số tiền bằng chữ** tiếng Việt thành số, và tính tiền bằng số thập phân **chính xác tuyệt đối**. Không phụ thuộc gói nào.

Parse Vietnamese amounts written in words into integers, and do exact decimal arithmetic for invoices. Zero dependencies, TypeScript types included.

## Dùng để làm gì

Hóa đơn điện tử Việt Nam ghi tổng tiền hai lần: bằng số và bằng chữ. Thư viện này đọc phần chữ để đối chiếu với phần số, và tính lại tiền hàng, tiền thuế mà không bị sai số dấu phẩy động.

## Cài đặt

Gói chưa đăng lên npm. Cài từ mã nguồn:

```bash
npm ci
npm test
npm pack
```

## Đọc số tiền bằng chữ

```js
import { parseVietnameseAmountInWords } from 'vn-invoice-amount';

const r = parseVietnameseAmountInWords('Một triệu hai trăm ba mươi tư nghìn năm trăm đồng chẵn');
if (r.ok) console.log(r.value); // 1234500n

const x = parseVietnameseAmountInWords('Một triệu phẩy năm đồng');
if (!x.ok) console.log(x.reason, x.detail); // UNSUPPORTED DECIMAL_WORDS
```

- Có dấu hoặc không dấu, chữ hoa hoặc thường, `nghìn`/`ngàn`, `lẻ`/`linh`, `bốn`/`tư`, `năm`/`lăm`/`nhăm`.
- **Không đoán.** Chuỗi không đọc chắc chắn trả `ok: false` kèm lý do, không trả 0 và không ném lỗi.
- Số âm và "điều chỉnh giảm" trả `ok: false`, `reason: 'NEGATIVE'` kèm `magnitude`, để nơi gọi tự quyết dấu.

## Tính tiền chính xác

```js
import { parseExactDecimal, multiplyExact, roundHalfAwayFromZero, formatExact } from 'vn-invoice-amount';

const quantity = parseExactDecimal('3.5');
const price = parseExactDecimal('12345.67');
if (quantity && price) {
  console.log(formatExact(roundHalfAwayFromZero(multiplyExact(quantity, price), 0))); // 43210
}
```

## Giới hạn

- Chưa đọc `triệu tỷ`, `nghìn tỷ` (bậc ghép) và cách viết `tỉ`: trả `ok: false`.
- Chưa đọc phần lẻ bằng chữ (`phẩy`, `xu`, `hào`) và số viết bằng chữ số.
- Nhận ra tên ngoại tệ nhưng không quy đổi: xem trường `unit` trước khi dùng `value`.
- Không phải công cụ kiểm tra tính hợp lệ pháp lý của hóa đơn.

## License

MIT
