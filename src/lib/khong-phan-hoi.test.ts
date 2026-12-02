import { describe, expect, it } from "vitest";
import { coTheKhongPhanHoi, docLocKhongPhanHoi, doiTheKhongPhanHoi, laCauThatBai } from "@/lib/khong-phan-hoi";
import { NHAN_SAN } from "@/lib/nhan-khach";
import { MAU_GHI_NHANH } from "@/components/ghi-nhanh-menu";

describe("thẻ Không phản hồi", () => {
  it("nằm trong bộ nhãn chung", () => {
    expect(NHAN_SAN).toContain("Không phản hồi");
  });
  it("bật / tắt giữ thẻ khác, không trùng", () => {
    expect(doiTheKhongPhanHoi(["Khách quen"], true)).toEqual(["Khách quen", "Không phản hồi"]);
    expect(doiTheKhongPhanHoi(["không phản hồi", "Khách quen"], true)).toEqual(["Khách quen", "Không phản hồi"]);
    expect(doiTheKhongPhanHoi(["Không phản hồi", "Khách quen"], false)).toEqual(["Khách quen"]);
    expect(coTheKhongPhanHoi(null)).toBe(false);
  });
  it("nhận cách nhân viên gõ thật + câu Ghi nhanh thất bại", () => {
    for (const c of ["knm", "Knmx2", "Mẹ KNM.", "note: không nghe máy", "thuê bao", "gọi knm", "Chăm mốc 60 ngày — Đã liên hệ, chờ phản hồi"])
      expect(laCauThatBai(c)).toBe(true);
    for (const c of ["Không nghe máy", "Thuê bao / không liên lạc được", "Đã nhắn tin Zalo, chờ phản hồi", "Khách chặn tin nhắn / không kết bạn"]) {
      expect(laCauThatBai(c)).toBe(true);
      expect([...MAU_GHI_NHANH.cham, ...MAU_GHI_NHANH.goi]).toContain(c);
    }
    for (const c of ["Khách dùng tốt, hài lòng", "Khách muốn mua thêm", "Chăm mốc 15 ngày — Hoàn thành"]) expect(laCauThatBai(c)).toBe(false);
  });
  it("đọc bộ lọc", () => {
    expect(docLocKhongPhanHoi("an")).toBe("an");
    expect(docLocKhongPhanHoi("x")).toBe("");
  });
});
