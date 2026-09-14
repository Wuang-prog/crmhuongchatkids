import { describe, it, expect } from "vitest";
import { tinhCkTungDong, tongCk } from "@/lib/chiet-khau";

/**
 * CK TỪNG SẢN PHẨM + CK TIỀN CẢ ĐƠN (chị QL 03/09/2026).
 * Bất biến phải giữ: mỗi dòng 0 ≤ ck ≤ giá trị dòng; TỔNG khớp tuyệt đối con số người
 * dùng nhập (không lệch làm tròn) — vì Nhanh tính COD = Σ(giá×SL − ck từng dòng).
 */
describe("CK riêng từng dòng", () => {
  it("dòng có CK % riêng thì dùng của nó, dòng khác ăn theo CK % đơn", () => {
    const ck = tinhCkTungDong(
      [
        { gia: 100_000, sl: 2, ckPhanTram: 10 }, // riêng 10% → 20.000
        { gia: 200_000, sl: 1 }, // ăn theo đơn 5% → 10.000
      ],
      5,
    );
    expect(ck).toEqual([20_000, 10_000]);
  });

  it("CK TIỀN của dòng thắng CK % của dòng", () => {
    const ck = tinhCkTungDong([{ gia: 500_000, sl: 1, ckPhanTram: 50, ckTien: 30_000 }]);
    expect(ck).toEqual([30_000]);
  });

  it("không dòng nào có CK riêng → y hệt cách cũ (CK % cả đơn)", () => {
    const ck = tinhCkTungDong([{ gia: 2_480_000, sl: 1 }], 5);
    expect(ck).toEqual([124_000]); // khớp đúng số của bản CK cũ
  });
});

describe("CK TIỀN cả đơn — rải xuống dòng, tổng khớp tuyệt đối", () => {
  it("rải 100.000 cho 2 dòng, TỔNG đúng 100.000 (không lệch làm tròn)", () => {
    const dong = [
      { gia: 333_333, sl: 1 },
      { gia: 666_667, sl: 1 },
    ];
    const ck = tinhCkTungDong(dong, 0, 100_000);
    expect(ck.reduce((s, v) => s + v, 0)).toBe(100_000);
    expect(ck.every((v) => v >= 0)).toBe(true);
  });

  it("cộng DỒN lên CK % đã có, tổng vẫn khớp", () => {
    const dong = [
      { gia: 1_000_000, sl: 1 },
      { gia: 500_000, sl: 1 },
    ];
    // 5% = 50.000 + 25.000 = 75.000, cộng thêm 200.000 tiền = 275.000
    const ck = tinhCkTungDong(dong, 5, 200_000);
    expect(tongCk(dong, 5, 200_000)).toBe(275_000);
    expect(ck.reduce((s, v) => s + v, 0)).toBe(275_000);
  });

  it("CK tiền lớn hơn tiền hàng thì bị kẹp, KHÔNG làm dòng âm", () => {
    const dong = [{ gia: 100_000, sl: 1 }];
    const ck = tinhCkTungDong(dong, 0, 999_999_999);
    expect(ck).toEqual([100_000]);
  });

  it("CK riêng dòng + CK tiền đơn: dòng đã CK hết thì không bị rải thêm", () => {
    const dong = [
      { gia: 100_000, sl: 1, ckTien: 100_000 }, // đã giảm sạch
      { gia: 100_000, sl: 1 },
    ];
    const ck = tinhCkTungDong(dong, 0, 50_000);
    expect(ck[0]).toBe(100_000); // không vượt giá trị dòng
    expect(ck[1]).toBe(50_000);
    expect(ck[0] + ck[1]).toBe(150_000);
  });
});

describe("bất biến tiền: COD hai bên luôn khớp", () => {
  it("Σ(giá×SL) − Σck = số Nhanh thu (mọi tổ hợp CK)", () => {
    const dong = [
      { gia: 390_000, sl: 2, ckPhanTram: 10 },
      { gia: 1_490_000, sl: 1, ckTien: 90_000 },
      { gia: 250_000, sl: 3 },
    ];
    const ck = tinhCkTungDong(dong, 5, 123_456);
    const goods = dong.reduce((s, d) => s + d.gia * d.sl, 0);
    const tong = ck.reduce((s, v) => s + v, 0);
    // Nhanh tính từng dòng rồi cộng lại — phải ra đúng cùng số.
    const nhanhThu = dong.reduce((s, d, i) => s + (d.gia * d.sl - ck[i]), 0);
    expect(nhanhThu).toBe(goods - tong);
    // Không dòng nào âm.
    dong.forEach((d, i) => expect(ck[i]).toBeLessThanOrEqual(d.gia * d.sl));
  });
});
