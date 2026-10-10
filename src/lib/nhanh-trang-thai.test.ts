import { describe, expect, it } from "vitest";
import { maTrangThaiNhanh, MA_KET_THUC_NHANH, tenTrangThaiNhanh, THU_TU_TRANG_THAI_NHANH, TEN_TRANG_THAI_NHANH } from "@/lib/nhanh-trang-thai";
import { mapNhanhStatus } from "@/lib/nhanh";

describe("trạng thái Nhanh — bảng chính thức", () => {
  it("đủ 18 mã, thứ tự hiện có đủ mọi mã", () => {
    expect(Object.keys(TEN_TRANG_THAI_NHANH)).toHaveLength(18);
    expect([...THU_TU_TRANG_THAI_NHANH].sort()).toEqual(Object.keys(TEN_TRANG_THAI_NHANH).map(Number).sort());
  });

  it("tên đúng chữ Nhanh", () => {
    expect(tenTrangThaiNhanh(40)).toBe("Đã đóng gói");
    expect(tenTrangThaiNhanh(42)).toBe("Đang đóng gói");
    expect(tenTrangThaiNhanh(58)).toBe("Hãng vận chuyển hủy đơn");
    expect(tenTrangThaiNhanh(999)).toBeNull();
  });

  it("đọc mã từ dòng v3 / webhook", () => {
    expect(maTrangThaiNhanh({ info: { status: 59 } })).toBe(59);
    expect(maTrangThaiNhanh({ status: "60" })).toBe(60);
    expect(maTrangThaiNhanh({ status: "Success" })).toBeNull();
  });

  it("mọi mã đều gộp đúng nhóm CRM (10/10/2026 — sửa 57/58/73)", () => {
    const mong: Record<number, string> = {
      54: "cho_xac_nhan", 55: "cho_xac_nhan", 57: "cho_xac_nhan",
      56: "da_xac_nhan", 42: "da_xac_nhan", 40: "da_xac_nhan", 43: "da_xac_nhan", 73: "da_xac_nhan",
      59: "dang_giao", 60: "da_giao",
      61: "tra_hang", 71: "tra_hang", 74: "tra_hang", 72: "tra_hang",
      58: "huy", 63: "huy", 64: "huy", 68: "huy",
    };
    for (const [ma, nhom] of Object.entries(mong)) expect(mapNhanhStatus(Number(ma)), `mã ${ma}`).toBe(nhom);
  });

  it("61/71/74/58 chưa kết thúc — còn hỏi lại Nhanh", () => {
    for (const m of [61, 71, 74, 58]) expect(MA_KET_THUC_NHANH).not.toContain(m);
  });
});
