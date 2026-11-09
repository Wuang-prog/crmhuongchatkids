import { describe, expect, it } from "vitest";
import { anhSanPham, chonTheSanPham, loaiAnhTuByte, moiMucMotAnh, xepTheoHinh, ANH_BYTE_TOI_DA, boDau, chiPhiHoiAi, chonModel, dauTienTheoDiem, diemKhop, kichThuocThuNho, loiAnh, moTaTon, noiDungTuWeb, tachSanPhamWeb, tuKhoa } from "@/lib/ai/hoi-ai-thuan";

describe("hỏi AI — phần thuần", () => {
  it("model lạ về mặc định", () => {
    expect(chonModel("claude-haiku-5-5")).toBe("claude-haiku-5-5");
    expect(chonModel("gpt")).toBe("claude-opus-5-5");
    expect(chonModel(null)).toBe("claude-opus-5-5");
  });
  it("chi phí tính cả cache", () => {
    expect(chiPhiHoiAi("claude-opus-5-5", { vao: 1_000_000, ra: 1_000_000, docCache: 0, ghiCache: 0 })).toBe(24);
    expect(chiPhiHoiAi("claude-haiku-5-5", { vao: 0, ra: 0, docCache: 1_000_000, ghiCache: 1_000_000 })).toBeCloseTo(0.135);
  });
  it("tìm không dấu, tên nặng hơn nội dung", () => {
    expect(boDau("Váng sữa Đậu")).toBe("vang sua dau");
    const k = tuKhoa("Váng sữa canxi giá bao nhiêu?");
    expect(k).toEqual(["vang", "sua", "canxi"]);
    expect(diemKhop(["canxi"], "Váng sữa canxi")).toBe(4);
    expect(diemKhop(["canxi"], "D3K2", "hỗ trợ hấp thu canxi")).toBe(1);
    const ds = [{ t: "A canxi", n: "" }, { t: "B", n: "canxi" }, { t: "C", n: "" }];
    expect(dauTienTheoDiem(ds, (x) => diemKhop(["canxi"], x.t, x.n), 5).map((x) => x.t)).toEqual(["A canxi", "B"]);
  });
  it("câu toàn từ thường vẫn có từ khoá", () => {
    expect(tuKhoa("sản phẩm gì").length).toBeGreaterThan(0);
  });
  it("đọc window.PRODUCTS không chạy mã; dấu ngoặc trong chuỗi không làm lệch", () => {
    const js = `/* x */ window.SITE = {a:1};\nwindow.PRODUCTS = [{"id":"1","name":"A [b] {c}","desc":"x \\"y\\""},{"name":"thiếu id"}];\nwindow.Z = [];`;
    const ds = tachSanPhamWeb(js);
    expect(ds?.map((p) => p.id)).toEqual(["1"]);
    expect(tachSanPhamWeb("window.PRODUCTS = [{ id: alert(1) }];")).toBeNull();
    expect(tachSanPhamWeb("khong co")).toBeNull();
  });
  it("nội dung nháp chỉ có phần website đăng", () => {
    const t = noiDungTuWeb({ id: "1", name: "D3K2", weight: "Lọ 30ml", ages: ["0-6m"], desc: "Mô tả", highlights: ["H1"], usage: "Nhỏ giọt" });
    expect(t).toContain("Quy cách: Lọ 30ml");
    expect(t).toContain("0–6 tháng");
    expect(t).toContain("- H1");
    expect(t).not.toContain("Xuất xứ");
  });
  it("thu nhỏ giữ tỉ lệ, ảnh nhỏ giữ nguyên", () => {
    expect(kichThuocThuNho(4000, 2000)).toEqual({ rong: 1280, cao: 640 });
    expect(kichThuocThuNho(1500, 3000)).toEqual({ rong: 640, cao: 1280 });
    expect(kichThuocThuNho(800, 600)).toEqual({ rong: 800, cao: 600 });
  });
  it("máy chủ chỉ nhận JPEG thật, không quá dung lượng", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64");
    expect(loiAnh(jpeg)).toBeNull();
    expect(loiAnh(Buffer.from("<svg></svg>").toString("base64"))).not.toBeNull();
    expect(loiAnh(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]).toString("base64"))).not.toBeNull();
    expect(loiAnh("/9j/ khong hop le!")).not.toBeNull();
    expect(loiAnh(null)).not.toBeNull();
    expect(loiAnh("/9j/" + "A".repeat(Math.ceil((ANH_BYTE_TOI_DA / 3) * 4) + 4))).not.toBeNull();
  });
  it("tồn âm không được báo còn / hết hàng", () => {
    expect(moTaTon(-3)).toContain("kiểm tra với kho");
    expect(moTaTon(null)).toContain("kiểm tra với kho");
    expect(moTaTon(5)).toContain("5");
  });
});

describe("thẻ ảnh sản phẩm", () => {
  const sp = (ten: string, ma: string | null = null) => ({ ten, ma, giaNhanh: 100000, tinhTrangTon: "Còn hàng", anh: null });

  it("chỉ nhận ảnh https ở nơi Nhanh lưu ảnh, mã hoá dấu cách", () => {
    expect(anhSanPham("https://pos.nvncdn.com/a/ps/kem nam.jpg?v=1")).toBe("https://pos.nvncdn.com/a/ps/kem%20nam.jpg?v=1");
    expect(anhSanPham("https://p16-oec-sg.ibyteimg.com/x.jpg")).toBe("https://p16-oec-sg.ibyteimg.com/x.jpg");
    expect(anhSanPham("http://pos.nvncdn.com/a.jpg")).toBeNull();
    expect(anhSanPham("https://evil.com/a.jpg")).toBeNull();
    expect(anhSanPham("https://pos.nvncdn.com.evil.com/a.jpg")).toBeNull();
    expect(anhSanPham("")).toBeNull();
    expect(anhSanPham(null)).toBeNull();
  });

  it("hiện sản phẩm được nêu theo tên hoặc mã, bỏ sản phẩm không nhắc tới", () => {
    const ds = [sp("Vitamin D3K2 MK7 Lineabon", "LNB01"), sp("Váng sữa Monte Socola", "MT02"), sp("Kem nám Vitamin C")];
    expect(chonTheSanPham(ds, "Đây là Vitamin D3K2 MK7 Lineabon, giá 100.000đ.").map((x) => x.ma)).toEqual(["LNB01"]);
    expect(chonTheSanPham(ds, "Mã MT02 đang còn hàng.").map((x) => x.ten)).toEqual(["Váng sữa Monte Socola"]);
    expect(chonTheSanPham(ds, "Kho chưa có thông tin về sản phẩm này.")).toEqual([]);
  });

  it("một từ trùng không đủ để hiện thẻ, viết gọn đủ từ thì vẫn nhận", () => {
    expect(chonTheSanPham([sp("Vitamin C Cream dưỡng da")], "Bé nên hỏi bác sĩ về vitamin.")).toEqual([]);
    expect(chonTheSanPham([sp("Hồng sâm ChuChu Táo Lê")], "Hồng sâm chuchu táo là loại này.")).toHaveLength(1);
  });

  it("không lặp thẻ khi tìm nhiều lần, giới hạn số thẻ", () => {
    const a = sp("Sữa ABC", "ABC1");
    expect(chonTheSanPham([a, a], "Sữa ABC đang bán.")).toHaveLength(1);
    const nhieu = Array.from({ length: 9 }, (_, i) => sp(`Sữa loại ${i}`, `SP00${i}`));
    expect(chonTheSanPham(nhieu, nhieu.map((x) => x.ten).join(", "))).toHaveLength(6);
  });
});

describe("so hình", () => {
  it("nhận loại ảnh theo byte đầu", () => {
    expect(loaiAnhTuByte(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(loaiAnhTuByte(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe("image/png");
    expect(loaiAnhTuByte(new TextEncoder().encode("RIFF1234WEBPVP8 "))).toBe("image/webp");
    expect(loaiAnhTuByte(new TextEncoder().encode("<html>loi</html>"))).toBeNull();
    expect(loaiAnhTuByte(new Uint8Array())).toBeNull();
  });

  const x = (ten: string, moTa: string) => ({ ten, moTa });
  const kho = [
    x("Sữa A", "hộp, trắng, xanh dương, em bé"),
    x("Sữa B", "hộp, trắng, đỏ"),
    x("Kem C", "tuýp, trắng, hồng"),
    x("Nước ép", "hộp, trắng, trái cây, Lotte"),
  ];

  it("từ hiếm thắng từ phổ biến", () => {
    expect(xepTheoHinh(kho, "hộp trắng, hình trái cây", 2)[0].ten).toBe("Nước ép");
    expect(xepTheoHinh(kho, "tuýp màu hồng", 1)[0].ten).toBe("Kem C");
  });

  it("khớp được chữ Hàn trên bao bì", () => {
    const han = [x("Men vi sinh Sysy", "hộp, xanh lá, chữ lớn: 아이생각, 키즈"), x("Nước ép Orto", "túi, hồng, chữ lớn: 오르토")];
    expect(xepTheoHinh(han, "chữ đọc được: 아이생각", 1)[0].ten).toBe("Men vi sinh Sysy");
  });

  it("khớp cả không dấu, không khớp thì trả rỗng, giới hạn số lượng", () => {
    expect(xepTheoHinh(kho, "LOTTE", 1)[0].ten).toBe("Nước ép");
    expect(xepTheoHinh(kho, "ghế ô tô", 3)).toEqual([]);
    expect(xepTheoHinh(kho, "hộp", 2)).toHaveLength(2);
  });
});

describe("ảnh kho kiến thức khi so hình", () => {
  const a = (ten: string, khoId: number | null) => ({ ten, khoId });
  it("mỗi mục kho một ảnh, giữ ảnh khớp nhất, không gộp sản phẩm Nhanh", () => {
    const ds = [a("kho 1 ảnh tốt", 1), a("kho 1 ảnh kém", 1), a("Nhanh X", null), a("Nhanh Y", null), a("kho 2", 2)];
    expect(moiMucMotAnh(ds, 8).map((x) => x.ten)).toEqual(["kho 1 ảnh tốt", "Nhanh X", "Nhanh Y", "kho 2"]);
    expect(moiMucMotAnh(ds, 2)).toHaveLength(2);
  });
});
