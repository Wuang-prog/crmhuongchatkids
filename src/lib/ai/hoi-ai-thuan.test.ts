import { describe, expect, it } from "vitest";
import { anhSanPham, chiPhiHoiAi, chonModel, chonTheSanPham, CAU_KHONG_THAY, chuanMa, coCauTuVan, demTu, goiYKho, khoCuaSp, lapChiMucKho, timTheoMa, tuKhoaSanPham, soanTraLoiChu, theCuaTraLoi, xepKetQua, xepTheoVector, loaiAnhTuByte, moiMucMotAnh, ANH_BYTE_TOI_DA, boDau, dauTienTheoDiem, diemKhop, kichThuocThuNho, loiAnh, moTaTon, noiDungTuWeb, tachSanPhamWeb, tuKhoa } from "@/lib/ai/hoi-ai-thuan";

describe("hỏi AI — phần thuần", () => {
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
  it("chỉ nhận ảnh https ở nơi Nhanh lưu ảnh, mã hoá dấu cách", () => {
    expect(anhSanPham("https://pos.nvncdn.com/a/ps/kem nam.jpg?v=1")).toBe("https://pos.nvncdn.com/a/ps/kem%20nam.jpg?v=1");
    expect(anhSanPham("https://p16-oec-sg.ibyteimg.com/x.jpg")).toBe("https://p16-oec-sg.ibyteimg.com/x.jpg");
    expect(anhSanPham("http://pos.nvncdn.com/a.jpg")).toBeNull();
    expect(anhSanPham("https://evil.com/a.jpg")).toBeNull();
    expect(anhSanPham("https://pos.nvncdn.com.evil.com/a.jpg")).toBeNull();
    expect(anhSanPham("")).toBeNull();
    expect(anhSanPham(null)).toBeNull();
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

});

describe("ảnh kho kiến thức khi so hình", () => {
  const a = (ten: string, khoId: number | null) => ({ ten, khoId });
  it("mỗi mục kho một ảnh, giữ ảnh khớp nhất, không gộp sản phẩm Nhanh", () => {
    const ds = [a("kho 1 ảnh tốt", 1), a("kho 1 ảnh kém", 1), a("Nhanh X", null), a("Nhanh Y", null), a("kho 2", 2)];
    expect(moiMucMotAnh(ds, 8).map((x) => x.ten)).toEqual(["kho 1 ảnh tốt", "Nhanh X", "Nhanh Y", "kho 2"]);
    expect(moiMucMotAnh(ds, 2)).toHaveLength(2);
  });
});

describe("SIMI không AI", () => {
  const tk = ["d3k2"];
  const ten = (x: { t: string }) => x.t;
  const nd = (x: { n: string }) => x.n;

  it("ưu tiên khớp tên, không để mục chỉ nhắc trong nội dung chen vào", () => {
    const ds = [{ t: "Canxi", n: "dùng cùng d3k2" }, { t: "Vitamin D3K2", n: "" }];
    expect(xepKetQua(ds, tk, ten, nd, 3)).toEqual({ ds: [ds[1]], theoTen: true });
  });

  it("khớp nguyên từ, từ tình huống không phải tên hàng", () => {
    expect(demTu(["lo", "che"], "Nước ép Lotte, Chef Hải")).toBe(0);
    expect(demTu(["lotte"], "Nước ép Lotte")).toBe(1);
    expect(tuKhoaSanPham("Lọ d3k2 khách chê đắt")).toEqual(["d3k2"]);
    expect(tuKhoaSanPham("Khách chê đắt thì trả lời thế nào?")).toEqual([]);
  });

  it("không khớp tên thì cần từ 2 từ khoá trong nội dung", () => {
    const ds = [{ t: "A", n: "bé 13 tuổi uống sau ăn" }, { t: "B", n: "bé uống" }];
    expect(xepKetQua(ds, ["13", "tuoi"], ten, nd, 3)).toEqual({ ds: [ds[0]], theoTen: false });
    expect(xepKetQua(ds, ["xyz"], ten, nd, 3).ds).toEqual([]);
  });

  const sp = { ten: "Vitamin D3K2", ma: "D1", giaNhanh: 190000, tinhTrangTon: "còn", anh: null };
  const muc = (t: string, n = "Nội dung đã duyệt") => ({ ten: t, noiDung: n, the: { ten: t, ma: null, giaNhanh: null, tinhTrangTon: "", anh: null } });

  it("hiện nguyên văn nội dung đã duyệt kèm giá", () => {
    const t = soanTraLoiChu({ kho: [muc("D3K2", "Dùng sau ăn, 2 giọt")], khoTheoTen: true, nhanh: [sp], kichBan: [] });
    expect(t).toContain("Dùng sau ăn, 2 giọt");
    expect(t).toContain("190.000₫");
  });

  it("không có nội dung duyệt thì không nói công dụng", () => {
    expect(soanTraLoiChu({ kho: [], khoTheoTen: false, nhanh: [sp], kichBan: [] })).toContain("chưa có nội dung đã duyệt");
  });

  it("không thấy gì thì hướng dẫn nhập tên", () => {
    expect(soanTraLoiChu({ kho: [], khoTheoTen: false, nhanh: [], kichBan: [] })).toBe(CAU_KHONG_THAY);
  });

  it("thẻ không lặp và bỏ mục đầu đã hiện nội dung", () => {
    const t = theCuaTraLoi([muc("D3K2"), muc("Canxi")], true, [{ ...sp, ten: "canxi" }, sp]);
    expect(t.map((x) => x.ten)).toEqual(["Canxi", "Vitamin D3K2"]);
  });

  it("nhận câu cần kịch bản", () => {
    expect(coCauTuVan("Khách chê đắt thì trả lời thế nào?")).toBe(true);
    expect(coCauTuVan("d3k2 giá")).toBe(false);
  });

  it("so vector: giống nhất trước, dưới ngưỡng bỏ, khác chiều bỏ", () => {
    const ds = [{ id: 1, vector: [1, 0] }, { id: 2, vector: [0.6, 0.8] }, { id: 3, vector: [0, 1] }, { id: 4, vector: [1] }];
    expect(xepTheoVector(ds, [1, 0], 0.5, 5).map((x) => x.id)).toEqual([1, 2]);
  });
});

describe("ghép mã Nhanh với mục kho", () => {
  const kho = lapChiMucKho([
    { id: 1, ten: "Cặp kem dưỡng da tạo nền Éclat du Teint", maNhanh: [] as string[] },
    { id: 2, ten: "Kem chống nắng Hiskin 5in1 SPF50+ 60ml", maNhanh: [] as string[] },
    { id: 3, ten: "Sữa dê Lotte Kid A+ 760g", maNhanh: ["TP00069"] },
    { id: 4, ten: "Mặt nạ thạch lô hội Cure", maNhanh: [] as string[] },
    { id: 5, ten: "Mặt nạ thạch collagen Cure", maNhanh: [] as string[] },
  ]);
  const ghep = (ten: string, ma: string | null = null) => khoCuaSp({ ten, ma }, kho)?.id ?? null;

  it("đủ toàn bộ từ đặc trưng thì chắc chắn, không cần giống y tên", () => {
    expect(ghep("Cặp dưỡng tao nền eclat-du", "C000724")).toBe(1);
    expect(ghep("Kem chống nắng Hiskin")).toBe(2);
  });

  it("các cặp ghép sai đo được trên dữ liệu thật không được coi là chắc", () => {
    expect(ghep("Kem chống nắng anubis")).toBeNull();
    expect(ghep("Sữa bò Lotte Kid A+ 760g")).toBeNull();
  });

  it("khớp hai mục thì không tự chọn", () => {
    expect(ghep("Mặt nạ thạch Cure")).toBeNull();
  });

  it("quản lý gắn tay thắng mọi cách ghép, không phân biệt hoa thường", () => {
    expect(ghep("Tên bất kỳ", "tp00069")).toBe(3);
  });

  it("chưa chắc thì vẫn có gợi ý để chọn", () => {
    expect(goiYKho("Kem chống nắng anubis", kho, 3).map((x) => x.id)).toEqual([2]);
    expect(goiYKho("Quạt Toshiba", kho, 3)).toEqual([]);
  });

  it("tìm đúng mã từ thẻ hoặc gõ thẳng, mã lạ trong ngoặc không lấy nhầm", () => {
    const ds = [{ ma: "C000724" }, { ma: "TP00121.G" }, { ma: null }];
    expect(timTheoMa(ds, "Cho em thông tin về X (mã c000724)")).toBe(ds[0]);
    expect(timTheoMa(ds, "tp00121.g giá bao nhiêu")).toBe(ds[1]);
    expect(timTheoMa(ds, "Cho em thông tin về X (mã KHONGCO)")).toBeNull();
    expect(timTheoMa(ds, "d3k2")).toBeNull();
    expect(chuanMa(" AbC ")).toBe("abc");
  });

  it("câu chỉ hỏi công dụng không còn từ khoá hàng, để hiểu là hỏi tiếp", () => {
    expect(tuKhoaSanPham("Công dụng")).toEqual([]);
    expect(tuKhoaSanPham("cách dùng thế nào")).toEqual([]);
    expect(tuKhoaSanPham("Cho tôi công dụng của cặp nền")).toEqual(["cap", "nen"]);
  });
});

describe("SIMI có AI", () => {
  it("model lạ về mặc định, chi phí tính cả cache", () => {
    expect(chonModel("claude-haiku-5-5")).toBe("claude-haiku-5-5");
    expect(chonModel("gpt")).toBe("claude-opus-5-5");
    expect(chiPhiHoiAi("claude-opus-5-5", { vao: 1_000_000, ra: 1_000_000, docCache: 0, ghiCache: 0 })).toBe(24);
  });

  it("chỉ hiện thẻ sản phẩm được nêu trong câu trả lời, không lặp", () => {
    const t = (ten: string, ma: string | null = null) => ({ ten, ma, giaNhanh: 1, tinhTrangTon: "", anh: null });
    const ds = [t("Vitamin D3K2 Pure", "D1"), t("Váng sữa Monte"), t("Vitamin D3K2 Pure", "D1")];
    expect(chonTheSanPham(ds, "Đây là Vitamin D3K2 Pure.").map((x) => x.ten)).toEqual(["Vitamin D3K2 Pure"]);
    expect(chonTheSanPham(ds, "Kho chưa có thông tin.")).toEqual([]);
  });
});
