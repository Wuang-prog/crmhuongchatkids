import { describe, expect, it } from "vitest";
import {
  ngayGioVn,
  tbChiaKhach,
  tbDonMoi,
  tbDonHoan,
  tbDonSapHoan,
  tbHenGoi,
  tbTinMoi,
  tbViecHomNay, tbTuVcTon, tbKhachCanCham, tbKhachCho, tbKhachChoGop } from "@/lib/thong-bao/noi-dung";

describe("nội dung thông báo", () => {
  it("tin mới: tên khách + page, mở đúng hội thoại, tag theo hội thoại", () => {
    const t = tbTinMoi({ id: 7, khachTen: "Hoài Thu", tinCuoi: "mẹ ơi  bé\nuống sao", page: "Hương Chất Kids" });
    expect(t.tieuDe).toBe("Hoài Thu · Hương Chất Kids");
    expect(t.noiDung).toBe("mẹ ơi bé uống sao");
    expect(t.url).toBe("/hop-thu?c=7");
    expect(tbTinMoi({ id: 7, khachTen: "A", tinCuoi: "x", page: null, zalo: true }).url).toBe("/zalo-oa?c=7");
    expect(t.tag).toBe("tin-7");
  });
  it("chia khách: 1 khách mở hồ sơ, nhiều khách gộp", () => {
    expect(tbChiaKhach("goi", [{ leadId: 3, ten: "An" }]).url).toBe("/lead/3");
    const n = tbChiaKhach("cham", [1, 2, 3, 4, 5].map((i) => ({ leadId: i, ten: `K${i}` })));
    expect(n.tieuDe).toBe("💝 Bạn được giao 5 khách chăm sóc");
    expect(n.noiDung).toContain("K1, K2, K3 và 2 khách khác");
  });
  it("không lộ SĐT / tiền trên màn hình khoá", () => {
    const d = tbDonHoan({ leadId: 1, ten: "Bình", maDon: "854626891", trangThai: "tra_hang" });
    expect(d.tieuDe).toBe("⚠️ Đơn 854626891 bị hoàn về");
    expect(JSON.stringify(d)).not.toMatch(/0\d{9}/);
    expect(tbHenGoi("goi", { leadId: 2, ten: "C" }).tieuDe).toBe("⏰ Đến giờ gọi lại");
    expect(tbViecHomNay(12, 3).noiDung).toContain("3 việc đã quá hạn");
  });
  it("đơn sắp hoàn: nói rõ việc cần làm, không SĐT / tiền", () => {
    const d = tbDonSapHoan({ leadId: 5, ten: "Lan", maDon: "861740924", ma: 61 });
    expect(d.tieuDe).toBe("🚨 Đơn 861740924 giao thất bại");
    expect(d.noiDung).toContain("gọi khách ngay");
    expect(d.url).toBe("/lead/5");
    expect(JSON.stringify(d)).not.toMatch(/0d{9}|₫|đ/);
  });
  it("giờ VN", () => {
    expect(ngayGioVn(new Date("2026-09-28T01:30:00Z"))).toEqual({ ngay: "2026-09-28", gio: 8 });
    expect(ngayGioVn(new Date("2026-09-28T17:30:00Z"))).toEqual({ ngay: "2026-09-29", gio: 0 });
  });
});

describe("giống Messenger", () => {
  it("mô tả tin đính kèm + đếm số tin", async () => {
    const { moTaTin, tbTinMoi } = await import("@/lib/thong-bao/noi-dung");
    expect(moTaTin("[Sticker]")).toBe("Đã gửi một nhãn dán");
    expect(moTaTin("[4 Photos]")).toBe("📷 Đã gửi 4 ảnh");
    expect(moTaTin("[Photo]")).toBe("📷 Đã gửi một ảnh");
    expect(moTaTin("[Link] https://x.y/z")).toBe("🔗 Đã gửi một liên kết");
    expect(moTaTin("[❤ Nguyễn Dung] Vâng")).toBe("[❤ Nguyễn Dung] Vâng");
    expect(moTaTin("")).toBe("Đã gửi tin nhắn");
    const n = tbTinMoi({ id: 1, khachTen: "An", tinCuoi: "[Photo]", page: null, soTin: 3 });
    expect(n.tieuDe).toBe("An");
    expect(n.noiDung).toBe("(3) 📷 Đã gửi một ảnh");
  });
});

describe("tbDonMoi (23/11/2026)", () => {
  it("báo người lên + khách + mã đơn, mở chi tiết đơn, không SĐT / tiền", () => {
    const t = tbDonMoi({ orderId: 33615, maNhanh: "890775200", nguoiLen: "Như Quỳnh Sale", tenKhach: "Chị Lan", job: "HC Kids", soSanPham: 2 });
    expect(t.tieuDe).toBe("🛒 Đơn mới · Như Quỳnh Sale");
    expect(t.noiDung).toBe("Chị Lan · 2 sản phẩm · đơn #890775200 · HC Kids");
    expect(t.url).toBe("/tinh-trang-don/33615");
    expect(t.tag).toBe("don-moi-33615");
    expect(`${t.tieuDe} ${t.noiDung}`).not.toMatch(/₫|đồng|0\d{9}/);
  });
});

describe("tbTuVcTon (25/11/2026)", () => {
  it("chỉ số đơn theo job, không tiền / SĐT, mở danh sách kho", () => {
    const t = tbTuVcTon([{ job: "HC Kids", n: 234 }, { job: "HC COS", n: 59 }], 3);
    expect(t.tieuDe).toContain("293");
    expect(t.noiDung).toContain("HC Kids: 234");
    expect(t.noiDung).not.toMatch(/₫|đồng|0d{9}/);
    expect(t.url).toBe("/kho/tu-van-chuyen");
  });
});

describe("tbKhachCanCham (29/11/2026)", () => {
  it("chỉ số khách, không tiền / SĐT, bỏ nhóm 0, mở danh sách", () => {
    const t = tbKhachCanCham({ mua: 12, cham: 5, hang: 0 });
    expect(t.noiDung).toContain("5 lâu chưa chăm");
    expect(t.noiDung).toContain("12 lâu chưa mua");
    expect(t.noiDung).not.toContain("sắp lên hạng");
    expect(t.noiDung).not.toMatch(/₫|đồng|0d{9}/);
    expect(t.url).toBe("/khach-can-cham");
    expect(tbKhachCanCham({ mua: 1, cham: 0, hang: 2 }, "HC COS").tieuDe).toContain("HC COS");
  });
});

describe("tbKhachCho (01/12/2026)", () => {
  it("ba mức, mở đúng hội thoại, không SĐT/tiền", () => {
    const h = { id: 9, khach: "Mẹ Bin", page: "Kids by HC", phutCho: 7, chuTen: null };
    expect(tbKhachCho(h, "chua_nhan").tieuDe).toBe("👋 Mẹ Bin nhắn 7 phút chưa ai nhận");
    expect(tbKhachCho({ ...h, phutCho: 16 }, "cho_lau").url).toBe("/hop-thu?c=9");
    const q = tbKhachCho({ ...h, phutCho: 31, chuTen: "Thắm" }, "qua_30");
    expect(q.noiDung).toContain("phụ trách: Thắm");
    expect(`${q.tieuDe} ${q.noiDung}`).not.toMatch(/₫|d{9}/);
    expect(tbKhachChoGop(5).url).toBe("/khach-dang-cho");
  });
});
