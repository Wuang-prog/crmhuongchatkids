import { describe, expect, it } from "vitest";
import { docDanhMucWeb, docDinhKem, docPhien, docTin, dongNguoiTraLoi, laPhien, TEN_SHOP_CHAT_WEB, tomTatTin, trangGon, trangThaiDonChat } from "@/lib/web-chat-thuan";

describe("chat website — đọc dữ liệu web", () => {
  it("mã phiên đúng khuôn c + 12–40 ký tự", () => {
    expect(laPhien("cmvesalapa37et6x50u")).toBe(true);
    expect(laPhien("cABC")).toBe(false);
    expect(laPhien("xmvesalapa37et6x50u")).toBe(false);
  });

  it("tin thật (mẫu 28/10): khách gửi thẻ sản phẩm, tin tự động", () => {
    const t = docTin({ ma: "mmvesauunpd", luc: 1792385924783, tu: "khach", noiDung: "", nv: "", dk: { loai: "sp", id: "26060839019", bt: "", moi: false } });
    expect(t).toMatchObject({ ma: "mmvesauunpd", tu: "khach", noiDung: "", nv: null });
    expect(t?.luc.getTime()).toBe(1792385924783);
    // Thẻ cũ (trước 28/10) chỉ có id.
    expect(docDinhKem(t!.dk)).toEqual({ kieu: "sp", id: "26060839019", ten: null, gia: null, anh: null, link: "https://huongchatkids.vn/product.html?id=26060839019" });
    expect(tomTatTin("", t!.dk)).toBe("🛍️ Thẻ sản phẩm");
    expect(docTin({ ma: "x", luc: 1792385912541, tu: "tu-dong", noiDung: "Dạ…", nv: "Trả lời tự động" })?.nv).toBe("Trả lời tự động");
  });

  it("tin thiếu mã / giờ sai bị bỏ; `tu` lạ → he-thong", () => {
    expect(docTin({ luc: 1792385924783 })).toBeNull();
    expect(docTin({ ma: "m1", luc: 123 })).toBeNull();
    expect(docTin({ ma: "m1", luc: 1792385924783, tu: "hacker" })?.tu).toBe("he-thong");
  });

  it("ảnh: link = huongchatkids.vn + url; thẻ đơn", () => {
    expect(docDinhKem({ loai: "anh", url: "/uploads/a.jpg" })).toEqual({ kieu: "anh", url: "https://huongchatkids.vn/uploads/a.jpg" });
    expect(docDinhKem({ loai: "video", url: "v/b.mp4" })).toEqual({ kieu: "video", url: "https://huongchatkids.vn/v/b.mp4" });
    expect(docDinhKem({ loai: "don", ma: "HCK1", tong: 120000, trangThai: "Đang giao" })).toEqual({ kieu: "don", ma: "HCK1", tong: 120000, trangThai: "Đang giao" });
  });

  it("thẻ sản phẩm mới: ảnh img/… + tên + giá", () => {
    expect(docDinhKem({ loai: "sp", id: "123", ten: "Váng sữa Calciumore", gia: 2480000, anh: "img/sp/a.jpg" })).toEqual({
      kieu: "sp",
      id: "123",
      ten: "Váng sữa Calciumore",
      gia: 2480000,
      anh: "https://huongchatkids.vn/img/sp/a.jpg",
      link: "https://huongchatkids.vn/product.html?id=123",
    });
    expect(docDinhKem({ loai: "sp", id: "9", anh: "https://cdn.x/a.png", gia: "0" })).toMatchObject({ anh: "https://cdn.x/a.png", gia: null });
  });

  it("phiên trong danh sách", () => {
    const p = docPhien({ phien: "cmvq3z2rfvfbyw57b5i", ten: "Sêp Hoàng", sdt: "0983 899 734", trang: "index.html", soTin: 2, chuaDoc: 1, cuoi: "Dạ", cuoiTu: "tu-dong", luc: 1793070658638 });
    expect(p).toMatchObject({ sdt: "0983899734", chuaDoc: 1, soTin: 2 });
    expect(docPhien({ phien: "sai" })).toBeNull();
  });

  it("trang gọn", () => {
    expect(trangGon("?fbclid=IwZXh0")).toBe("Trang chủ (từ Facebook)");
    expect(trangGon("account.html")).toBe("account");
    expect(trangGon("")).toBe("");
  });
});

describe("danh mục sản phẩm web (js/data.js)", () => {
  it("đọc window.PRODUCTS một dòng, ưu tiên tên ngắn + ảnh thumb", () => {
    const js = `window.SITE = {};\n/* ===ADMIN:PRODUCTS=== */\nwindow.PRODUCTS = [{"id":"41002695070","name":"Rong Biển Vụn Ăn Liền Sung Gyung - dài","short":"Rong biển vụn Sung Gyung","price":520000,"image":"/webp/img/a.webp","thumb":"/webp/img/thumb/a.webp"},{"id":"x","name":"Không giá"},{"name":"thiếu id"}];\nwindow.KHAC = 1;`;
    expect(docDanhMucWeb(js)).toEqual([
      { id: "41002695070", ten: "Rong biển vụn Sung Gyung", gia: 520000, anh: "/webp/img/thumb/a.webp" },
      { id: "x", ten: "Không giá", gia: null, anh: null },
    ]);
  });
  it("hỏng / không có → rỗng", () => {
    expect(docDanhMucWeb("window.PRODUCTS = [hỏng")).toEqual([]);
    expect(docDanhMucWeb("")).toEqual([]);
  });
});

describe("trạng thái đơn của ô chat + người trả lời (30/10/2026)", () => {
  it("chưa có SĐT → chưa xác định, không đoán theo tên", () => {
    expect(trangThaiDonChat(false, { tong: 5, hopLe: 5, dangXuLy: 0 }).loai).toBe("chua_xac_dinh");
  });
  it("ưu tiên đang xử lý > đã đặt > huỷ/hoàn > chưa có", () => {
    expect(trangThaiDonChat(true, { tong: 3, hopLe: 2, dangXuLy: 1 })).toEqual({ loai: "dang_xu_ly", nhan: "Đơn đang xử lý", soDon: 3 });
    expect(trangThaiDonChat(true, { tong: 2, hopLe: 2, dangXuLy: 0 }).loai).toBe("da_dat");
    expect(trangThaiDonChat(true, { tong: 1, hopLe: 0, dangXuLy: 0 }).loai).toBe("huy_hoan");
    expect(trangThaiDonChat(true, { tong: 0, hopLe: 0, dangXuLy: 0 })).toEqual({ loai: "chua_co", nhan: "Chưa có đơn", soDon: 0 });
  });
  it("dòng người trả lời: chỉ tin nhân viên; tên lúc gửi; tài khoản nghỉ; tin cũ không có tên", () => {
    expect(dongNguoiTraLoi({ tu: "khach", nv: "Lan" })).toBeNull();
    expect(dongNguoiTraLoi({ tu: "tu-dong", nv: null })).toBeNull();
    expect(dongNguoiTraLoi({ tu: "nv", nv: "Nguyễn Minh Anh" })).toBe("Đã trả lời bởi Nguyễn Minh Anh");
    expect(dongNguoiTraLoi({ tu: "nv", nv: "Lan", nvNghi: true })).toBe("Đã trả lời bởi Lan (đã ngừng hoạt động)");
    expect(dongNguoiTraLoi({ tu: "nv", nv: null })).toBe("Đã trả lời bởi nhân viên (chưa ghi nhận tên)");
    expect(dongNguoiTraLoi({ tu: "nv", nv: TEN_SHOP_CHAT_WEB })).toBe("Đã trả lời bởi nhân viên (chưa ghi nhận tên)");
  });
});
