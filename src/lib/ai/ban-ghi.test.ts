import { describe, it, expect } from "vitest";
import {
  dungBanGhi,
  goiTheoKichThuoc,
  thoiGianPhanHoi,
  timTinHangLoat,
  trungVi,
  type TinBanGhi,
} from "@/lib/ai/ban-ghi";

const t = (cid: number, tuKhach: boolean, noiDung: string, phut: number, nhanVien: string | null = null): TinBanGhi => ({
  conversationId: cid,
  tuKhach,
  noiDung,
  coDinhKem: false,
  guiLuc: new Date(Date.UTC(2026, 8, 20, 2, 0) + phut * 60_000),
  nhanVien,
});

const CTKM = "Gửi mẹ CTKM nhân dịp Trung thu, áp dụng duy nhất ngày 24-25/09, mua 1 tặng 1 canxi hữu cơ";

describe("ban ghi hoi thoai", () => {
  it("tin shop gửi cho nhiều hội thoại bị rút gọn", () => {
    const ds = Array.from({ length: 20 }, (_, i) => t(i, false, CTKM, 0));
    const hl = timTinHangLoat(ds);
    expect(hl.size).toBe(1);
    const bg = dungBanGhi([t(1, false, CTKM, 0), t(1, true, "Giá bn ạ", 5)], hl);
    expect(bg).toContain("[Tin gửi hàng loạt]");
    expect(bg).toContain("09:05] Khách: Giá bn ạ");
  });

  it("thời gian phản hồi: tính từ tin khách ĐẦU của lượt tới tin shop kế tiếp, bỏ tin hàng loạt", () => {
    const hl = new Set([CTKM.toLowerCase().slice(0, 120)]);
    const ds = [
      t(1, true, "Giá bn ạ", 0),
      t(1, true, "Còn hàng ko", 2),
      t(1, false, CTKM, 3),
      t(1, false, "Dạ 2.480k ạ", 10, "Thắm"),
      t(1, true, "Ship về HN mất mấy ngày", 60),
      t(1, false, "2-3 ngày mẹ nhé", 64),
    ];
    expect(thoiGianPhanHoi(ds, hl)).toEqual([10, 4]);
    expect(trungVi([10, 4])).toBe(7);
    expect(dungBanGhi(ds, hl)).toContain("Shop (Thắm): Dạ 2.480k ạ");
  });

  it("gói theo kích thước", () => {
    const ds = [1, 2, 3, 4, 5].map((i) => ({ i, banGhi: "x".repeat(6000) }));
    expect(goiTheoKichThuoc(ds, 16_000).map((g) => g.length)).toEqual([2, 2, 1]);
  });
});
