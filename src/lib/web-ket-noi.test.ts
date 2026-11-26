import { describe, expect, it } from "vitest";
import { docMaDoiTac, slugJobCuaDoiTac, cheTen, tenSach, docDonWeb, duoiSdt, ghiChuDonWeb, maStt, namVn, tenKhachWeb, vanChuyenCua } from "@/lib/web-ket-noi";

// Đúng khuôn web huongchatkids.vn gửi (js/app.js — submitOrder, loại "quick").
const DON = {
  type: "quick",
  customer: { name: "Nguyễn Thị Hằng", phone: "0912 345 678", address: "Hà Nội|Phường Cầu Giấy|12 Trần Thái Tông" },
  payment: "cod",
  coupon: "",
  hang: "silver",
  hangLabel: "Silver",
  giamHang: 124000,
  qua: { soQua: 1, ten: "D3K2", moTa: "Tặng 1 lọ D3K2 (lọ)" },
  items: [{ id: "canxi", name: "Canxi Hàn váng sữa", short: "Canxi Hàn", variant: "Hộp 30 gói", qty: 1, price: 2480000 }],
  subtotal: 2480000,
  discount: 124000,
  ship: 0,
  total: 2356000,
  code: "HCK260929123",
  createdAt: "2026-09-29T08:00:00.000Z",
  site: "huongchatkids.vn",
};

describe("đơn web", () => {
  it("đọc đúng khuôn web gửi", () => {
    const d = docDonWeb(DON)!;
    expect(d.sdt).toBe("0912345678");
    expect(d.ma).toBe("HCK260929123");
    expect(d.diaChi).toBe("12 Trần Thái Tông, Phường Cầu Giấy, Hà Nội");
    expect(d.sanPham).toEqual([{ ten: "Canxi Hàn (Hộp 30 gói)", sl: 1, gia: 2480000 }]);
    expect(d.tong).toBe(2356000);
    const g = ghiChuDonWeb(d);
    expect(g).toContain("ĐƠN WEB HCK260929123");
    expect(g).toContain("TỔNG 2.356.000đ");
    expect(g).toContain("hạng Silver");
  });
  it("thiếu / sai SĐT thì bỏ; khách bấm Gọi lại ghi rõ", () => {
    expect(docDonWeb({ customer: { phone: "123" } })).toBeNull();
    expect(docDonWeb(null)).toBeNull();
    const cb = docDonWeb({ type: "callback", customer: { phone: "+84912345678" }, items: [{ name: "D3K2" }] })!;
    expect(cb.sdt).toBe("0912345678");
    expect(ghiChuDonWeb(cb)).toContain("GỌI LẠI");
  });
  it("che tên + chuẩn SĐT", () => {
    expect(cheTen("Nguyễn Thị Hằng")).toBe("T** H***");
    // Không lộ mã / chữ nội bộ ra web công khai.
    expect(cheTen("CS07.066.03 CSKH (VIP 10%) Ms Linh")).toBe("L***");
    expect(cheTen("KM07.48/02 ads mới Chị Vũ Huyền")).toBe("V* H****");
    expect(cheTen("KT09.214/003 Tâm Nguyên")).toBe("T** N****");
    expect(cheTen("")).toBe("");
    expect(duoiSdt("+84 912-345-678")).toBe("912345678");
  });
});

describe("tenSach — tên để web tự điền sau OTP (01/10/2026)", () => {
  it("bỏ mã + chữ nội bộ ở đầu, giữ nguyên tên thật", () => {
    expect(tenSach("KT07.98/1 ads mới Nguyễn Lành")).toBe("Nguyễn Lành");
    expect(tenSach("Cs09.27.06.cskh Nguyễn thị ánh")).toBe("Nguyễn Thị Ánh");
    expect(tenSach("CSM09.00039.001  Phan bích hà")).toBe("Phan Bích Hà");
    expect(tenSach("CS07.066.03 CSKH (VIP 10%) Ms Linh")).toBe("Linh");
  });
  it("không cắt chữ giữa tên như 'Anh' / 'Em'", () => {
    expect(tenSach("Nguyễn Vân Anh")).toBe("Nguyễn Vân Anh");
    expect(tenSach("KT09.1 Phạm Anh")).toBe("Phạm Anh");
  });
  it("rỗng / toàn mã → chuỗi rỗng", () => {
    expect(tenSach(null)).toBe("");
    expect(tenSach("KT09.12/3")).toBe("");
  });
});

describe("mã đơn web trong tên khách (23/10/2026)", () => {
  it("WEB2026/000001 Anh Tân", () => {
    expect(tenKhachWeb(maStt(2026, 1), "Anh Tân")).toBe("WEB2026/000001 Anh Tân");
    expect(maStt(2027, 1234567)).toBe("WEB2027/1234567");
  });
  it("năm theo giờ VN", () => {
    expect(namVn(new Date("2026-12-31T16:30:00.000Z"))).toBe(2026);
    expect(namVn(new Date("2026-12-31T17:30:00.000Z"))).toBe(2027);
  });
  it("tên sạch bỏ mã đơn web khi web tự điền form", () => {
    expect(tenSach("WEB2026/000001 Nguyễn Tân")).toBe("Nguyễn Tân");
  });
});

describe("đơn web của đối tác", () => {
  const don = (them: Record<string, unknown> = {}) => docDonWeb({ code: "HCK1", customer: { phone: "0912345678" }, ...them })!;

  it("đọc maDoiTac, rồi doiTac, rồi note", () => {
    expect(don({ maDoiTac: "MEBI", doiTac: "KHAC" }).doiTac).toBe("MEBI");
    expect(don({ doiTac: "TAM" }).doiTac).toBe("TAM");
    expect(don({ note: "[Đối tác TAM]\nGiao giờ hành chính" }).doiTac).toBe("TAM");
    expect(don({ maDoiTac: "MEBI" }).nguonDon).toBe("Đối tác");
  });

  it("note viết kiểu tổ hợp dấu vẫn tách được", () => {
    expect(docMaDoiTac(undefined, undefined, "[Đối tác MEBI]".normalize("NFD"))).toBe("MEBI");
  });

  it("mã sai định dạng thì bỏ qua, đơn vẫn nhận bình thường", () => {
    for (const sai of ["A", "mebi", "ME BI", "A".repeat(17), "MÉBI", 123, null]) expect(don({ maDoiTac: sai }).doiTac).toBe("");
    expect(don({ note: "[Đối tác mebi]" }).doiTac).toBe("");
    expect(don({ maDoiTac: "sai", doiTac: "TAM" }).doiTac).toBe("TAM");
    expect(don({ maDoiTac: "sai" }).nguonDon).toBe("");
  });

  it("đơn không có mã giữ nguyên như cũ", () => {
    const d = don({ note: "Giao giờ hành chính" });
    expect(d.doiTac).toBe("");
    expect(d.nguonDon).toBe("");
    expect(slugJobCuaDoiTac(d.doiTac)).toBeNull();
  });

  it("chỉ đối tác TAM sang HC COS, còn lại đi job mặc định", () => {
    expect(slugJobCuaDoiTac("TAM")).toBe("hcc");
    expect(slugJobCuaDoiTac("MEBI")).toBeNull();
    expect(slugJobCuaDoiTac("constructor")).toBeNull();
  });

  it("ghi nguồn vào nhật ký, không chen vào phần địa chỉ", () => {
    const g = ghiChuDonWeb({ ...don({ maDoiTac: "TAM" }), loai: "quick", diaChi: "Hà Nội" });
    expect(g).toContain("Nguồn: Đối tác – TAM");
    expect(g.endsWith("giao: Hà Nội")).toBe(true);
    expect(ghiChuDonWeb({ ...don(), loai: "quick" })).not.toContain("Đối tác");
  });
});

describe("vanChuyenCua (26/11/2026 — web-khach donHang[].vanChuyen)", () => {
  it("ưu tiên tên hãng Nhanh, chuẩn chữ Tự vận chuyển", () => {
    expect(vanChuyenCua({ raw_request: { carrier: { id: 12 } }, raw_response: { carrier: { name: "JT Express" } } })).toBe("JT Express");
    expect(vanChuyenCua({ raw_request: null, raw_response: { carrier: { name: "Tự Vận Chuyển" } } })).toBe("Tự vận chuyển");
    expect(vanChuyenCua({ raw_request: null, raw_response: { data: { carrier: { name: "Giao Hàng Nhanh" } } } })).toBe("Giao Hàng Nhanh");
  });
  it("thiếu bản Nhanh → cột carrier → mã hãng CRM gửi → rỗng", () => {
    expect(vanChuyenCua({ carrier: "Viettel Post", raw_request: null, raw_response: {} })).toBe("Viettel Post");
    expect(vanChuyenCua({ raw_request: { carrier: { id: 12 } }, raw_response: null })).toBe("Tự vận chuyển");
    expect(vanChuyenCua({ raw_request: null, raw_response: null })).toBe("");
  });
});
