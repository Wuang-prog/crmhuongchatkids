import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { clampDeposit, computeCod } from "@/lib/money";

/**
 * CHIẾT KHẤU % — khoá bất biến tiền: COD lưu ở CRM PHẢI bằng COD Nhanh thu hộ, VÀ trên
 * Nhanh phải hiện NGUYÊN GIÁ + dòng chiết khấu (yêu cầu chị QL 03/09/2026).
 *
 * Cách làm: gửi `price` = NGUYÊN GIÁ và `discount` = TIỀN CK CẢ DÒNG trên từng dòng SP.
 * Nhanh tính totalAmount = price×SL − discount.
 *
 * ⚠️ BẪY ĐÃ KIỂM CHỨNG (đơn test thật 839863642, tạo rồi huỷ ngay 03/09/2026):
 *   gửi price=390.000, quantity=2, discount=39.000
 *   → Nhanh lưu price=390.000, discount=19.500 (MỖI ĐƠN VỊ), discountAmount=39.000,
 *     totalAmount=741.000 = 390.000×2 − 39.000
 * Tức field `discount` GỬI LÊN là tiền giảm CẢ DÒNG, còn ĐỌC RA lại là tiền giảm MỖI ĐƠN
 * VỊ. Ai nhìn số đọc ra rồi gửi thẳng lại sẽ áp CK bị CHIA CHO SỐ LƯỢNG → khách bị thu dư.
 * Các test dưới khoá đúng chiều gửi.
 */

/** Tiền CK cả dòng — đúng công thức ship-actions gửi vào field `discount`. */
const ckDong = (gia: number, sl: number, pct: number) =>
  pct > 0 ? Math.round((gia * sl * pct) / 100) : 0;

/** Mô phỏng ship-actions + cách Nhanh tính lại, để so 2 đầu. */
function tinh(
  lines: { price: number; qty: number }[],
  ship: number,
  coc: number,
  pct: number,
) {
  const ckTungDong = lines.map((l) => ckDong(l.price, l.qty, pct));
  const goods = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const chietKhau = ckTungDong.reduce((s, v) => s + v, 0);
  const goodsSauCK = goods - chietKhau;
  const depositGuiNhanh = clampDeposit(coc, goodsSauCK, ship);
  const codCrm = computeCod(goodsSauCK, ship, coc);
  // Nhanh: mỗi dòng totalAmount = price×SL − discount; COD = Σ totalAmount + ship − cọc.
  const codNhanh =
    lines.reduce((s, l, i) => s + (l.price * l.qty - ckTungDong[i]), 0) +
    ship -
    depositGuiNhanh;
  return { ckTungDong, chietKhau, goods, goodsSauCK, codCrm, codNhanh };
}

describe("chiết khấu % — nguyên giá giữ nguyên, COD hai bên khớp", () => {
  it("CK 5% trên 2.480.000: gửi discount cả dòng = 124.000, nguyên giá không đổi", () => {
    const r = tinh([{ price: 2_480_000, qty: 1 }], 30_000, 0, 5);
    expect(r.ckTungDong[0]).toBe(124_000);
    expect(r.goods).toBe(2_480_000); // nguyên giá gửi Nhanh KHÔNG bị hạ
    expect(r.codCrm).toBe(2_480_000 - 124_000 + 30_000);
    expect(r.codCrm).toBe(r.codNhanh);
  });

  it("BẪY SỐ LƯỢNG: SL=2 phải gửi CK CẢ DÒNG, không phải mỗi đơn vị", () => {
    const r = tinh([{ price: 390_000, qty: 2 }], 0, 0, 10);
    // Cả dòng: 390.000×2×10% = 78.000 (KHÔNG phải 39.000 kiểu mỗi-đơn-vị).
    expect(r.ckTungDong[0]).toBe(78_000);
    expect(r.ckTungDong[0]).not.toBe(39_000);
    // Gửi nhầm 39.000 thì Nhanh chỉ giảm 39.000 → COD 741.000, khách bị thu dư 39.000.
    expect(r.goodsSauCK).toBe(702_000);
    expect(r.codCrm).toBe(702_000);
    expect(r.codCrm).toBe(r.codNhanh);
  });

  it("nhiều dòng: CK tính riêng từng dòng, tổng vẫn khớp", () => {
    const r = tinh(
      [
        { price: 333_333, qty: 2 },
        { price: 250_000, qty: 1 },
      ],
      25_000,
      0,
      10,
    );
    expect(r.ckTungDong).toEqual([66_667, 25_000]); // round(666666×0.1), round(250000×0.1)
    expect(r.goods).toBe(916_666); // 333.333×2 + 250.000
    // (666.666−66.667) + (250.000−25.000) = 599.999 + 225.000
    expect(r.goodsSauCK).toBe(824_999);
    expect(r.codCrm).toBe(824_999 + 25_000);
    expect(r.codCrm).toBe(r.codNhanh);
  });

  it("cọc thật (nếu có) trừ độc lập với CK", () => {
    const r = tinh([{ price: 1_000_000, qty: 1 }], 0, 100_000, 10);
    expect(r.goodsSauCK).toBe(900_000);
    expect(r.codCrm).toBe(800_000);
    expect(r.codCrm).toBe(r.codNhanh);
  });

  it("CK lớn không làm COD âm, vẫn khớp", () => {
    const r = tinh([{ price: 500_000, qty: 1 }], 20_000, 0, 90);
    expect(r.codCrm).toBe(70_000);
    expect(r.codCrm).toBe(r.codNhanh);
  });

  it("không CK (0%) thì không gửi discount, COD y như cũ", () => {
    const r = tinh([{ price: 1_500_000, qty: 1 }], 25_000, 0, 0);
    expect(r.chietKhau).toBe(0);
    expect(r.goodsSauCK).toBe(1_500_000);
    expect(r.codCrm).toBe(1_525_000);
  });
});

describe("ship-actions gửi NGUYÊN GIÁ + discount cả dòng", () => {
  const SRC = readFileSync("src/app/(app)/lead/[id]/ship-actions.ts", "utf8");

  it("tính CK từng dòng bằng hàm THUẦN dùng chung với màn hình", () => {
    // 03/09/2026 — công thức chuyển sang lib/chiet-khau.ts để MÀN HÌNH và SERVER
    // dùng CHUNG một hàm, nên COD xem trước không thể lệch COD Nhanh thu.
    expect(SRC).toContain("tinhCkTungDong(");
    expect(SRC).toContain("ckTungDong");
    const LIB = readFileSync("src/lib/chiet-khau.ts", "utf8");
    expect(LIB).toContain("(giaTriDong * pct) / 100");
  });

  it("productList gửi NGUYÊN GIÁ, CK đi riêng ở field discount", () => {
    expect(SRC).toContain("price: it.price");
    expect(SRC).toContain("discount: ckTungDong[i]");
    expect(SRC).toContain("price: goods,");
    expect(SRC).toContain("discount: ckTungDong[0]");
    // KHÔNG còn hạ giá sản phẩm (cách cũ khiến Nhanh mất dòng chiết khấu).
    expect(SRC).not.toContain("donGiaSauCK");
  });

  it("COD tính từ goodsSauCK = nguyên giá − CK; cọc KHÔNG cộng CK", () => {
    expect(SRC).toContain("const goodsSauCK = goods - chietKhau");
    expect(SRC).toContain("computeCod(goodsSauCK, shipFee, dRes.val!)");
    expect(SRC).not.toContain("giamTong");
  });

  it("chặn CK phi lý (% ngoài 0–90, tiền âm) — cả CK đơn lẫn CK từng dòng", () => {
    expect(SRC).toContain("ckPhanTramHopLe(pct)");
    expect(SRC).toContain("ckTienHopLe(ckTienDon)");
    // Từng dòng cũng phải được kiểm, không chỉ CK của cả đơn.
    expect(SRC).toContain("ckPhanTramHopLe(it.ckPhanTram");
    expect(SRC).toContain("ckTienHopLe(it.ckTien");
    const LIB = readFileSync("src/lib/chiet-khau.ts", "utf8");
    expect(LIB).toContain(">= 0 && (v as number) <= 90");
  });
});

describe("nhanh-order chỉ gửi discount khi có, và khai báo đúng ngữ nghĩa", () => {
  const SRC = readFileSync("src/lib/nhanh-order.ts", "utf8");

  it("map discount vào products[] gửi Nhanh", () => {
    expect(SRC).toContain("num(p.discount) > 0 ? { discount: num(p.discount) }");
  });
});

describe("doanh thu ghi nhận = TIỀN THỰC THU, không phải nguyên giá", () => {
  const SRC = readFileSync("src/app/(app)/lead/[id]/ship-actions.ts", "utf8");

  /**
   * 03/09/2026 — đơn có CK từng ghi doanh thu bằng NGUYÊN GIÁ vào `resale_orders.value`
   * và `leads.real_value`, trong khi Nhanh chỉ thu `goodsSauCK`. Chênh lệch đúng bằng
   * tiền CK: báo cáo doanh thu, thưởng resale và giá trị Purchase gửi Meta đều bị thổi
   * lên, mà không có dấu hiệu nào. Hai khẳng định dưới khoá lại chiều đúng.
   */
  it("đơn tái mua ghi value = goodsSauCK (đã trừ CK)", () => {
    expect(SRC).toContain("value: goodsSauCK");
    expect(SRC).not.toContain("value: goods,");
  });

  it("real_value đồng bộ theo goodsSauCK, không phải goods", () => {
    expect(SRC).toContain("realValue: goodsSauCK");
    expect(SRC).not.toContain("realValue: goods,");
    expect(SRC).toContain("if (goodsSauCK > 0 && goodsSauCK !== lead.realValue)");
  });

  it("số tiền là bất biến: nguyên giá − CK = thực thu = phần Nhanh thu (trừ ship/cọc)", () => {
    // Cùng phép tính ship-actions dùng, nhắc lại ở đây để đổi công thức là test đỏ.
    const gia = 2_480_000;
    const sl = 1;
    const pct = 5;
    const ckCaDong = Math.round((gia * sl * pct) / 100);
    const goods = gia * sl;
    const goodsSauCK = goods - ckCaDong;
    expect(ckCaDong).toBe(124_000);
    expect(goodsSauCK).toBe(2_356_000);
    // Doanh thu ghi nhận PHẢI bằng số Nhanh thu (khi ship = 0, cọc = 0).
    expect(goodsSauCK).toBe(computeCod(goodsSauCK, 0, 0));
  });
});
