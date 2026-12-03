import { describe, expect, it } from "vitest";
import { chuPhut, docTinHieu, nhomPhut, sdtTrongTin, tbChoLenDon, tbChoLenDonGop } from "@/lib/cho-len-don-thuan";

const shop = (noiDung: string) => ({ tuKhach: false, noiDung, dinhKem: [] });
const khach = (noiDung: string, dinhKem: unknown = []) => ({ tuKhach: true, noiDung, dinhKem });
const KHONG = new Set<string>();

describe("chốt chưa lên đơn — phát hiện tín hiệu", () => {
  it("đọc SĐT có dấu cách / chấm / +84", () => {
    expect(sdtTrongTin("sđt 0912 345 678 nhé")).toBe("912345678");
    expect(sdtTrongTin("+84 912.345.678")).toBe("912345678");
    expect(sdtTrongTin("mã 0123456789")).toBeNull();
    expect(sdtTrongTin("09123456789")).toBeNull();
  });
  it("tin tóm tắt đơn của sale (dạng thật) → shop_chot", () => {
    const t = shop("Nhi Tran 1 hộp canxi : 250k giảm 5% còn 238k + 30k ship Thôn lạc viên xã lạc xuân 0912345678");
    expect(docTinHieu(t, KHONG)).toEqual({ nguon: "shop_chot", s9: "912345678" });
    expect(docTinHieu(shop("Nguyễn Thị Giang - Thanh Long - Tam Quang - Núi Thành - Quảng Nam 0987654321 1 thùng lot"), KHONG)?.nguon).toBe(
      "shop_chot",
    );
  });
  it("tin shop chứa hotline / tin CTKM dài / không SĐT → bỏ", () => {
    const hotline = new Set(["303123431"]);
    expect(docTinHieu(shop("Gọi 0303 123 431 để được tư vấn, giảm 10% ship 0đ"), hotline)).toBeNull();
    expect(docTinHieu(shop("🔥 SIÊU SALE ".repeat(80) + " 0912345678 giảm 50%"), KHONG)).toBeNull();
    expect(docTinHieu(shop("Dạ e gửi c đơn nhé"), KHONG)).toBeNull();
    expect(docTinHieu(shop("Số em 0912345678 ạ"), KHONG)).toBeNull();
  });
  it("khách gửi SĐT / mẫu địa chỉ Facebook", () => {
    expect(docTinHieu(khach("0987 654 321"), KHONG)).toEqual({ nguon: "khach_sdt", s9: "987654321" });
    expect(docTinHieu(khach("", [{ type: "address", address: "Khu 2", phone_number: "0911222333" }]), KHONG)).toEqual({
      nguon: "khach_dia_chi",
      s9: "911222333",
    });
    expect(docTinHieu(khach("ok shop"), KHONG)).toBeNull();
  });
  it("nhóm thời gian + chữ", () => {
    expect(nhomPhut(3)).toBe("le5");
    expect(nhomPhut(12)).toBe("tu5_30");
    expect(nhomPhut(95)).toBe("tren30");
    expect(nhomPhut(null)).toBeNull();
    expect(chuPhut(7)).toBe("7 phút");
    expect(chuPhut(125)).toBe("2 giờ 5 phút");
    expect(chuPhut(1530)).toBe("1 ngày 1 giờ");
  });
  it("thông báo không có SĐT / tiền", () => {
    const h = { id: 1, conversationId: 9, khach: "Lan Anh", phut: 6, nguoiTen: "Quỳnh Như", zalo: false };
    for (const t of [tbChoLenDon("nguoi", h), tbChoLenDon("ql", h), tbChoLenDonGop(5)]) {
      expect(`${t.tieuDe} ${t.noiDung}`).not.toMatch(/\d{8,}|₫|\d+k\b/);
    }
    expect(tbChoLenDon("nguoi", { ...h, zalo: true }).url).toBe("/zalo-oa?c=9");
  });
});
