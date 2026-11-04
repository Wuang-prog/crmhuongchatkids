import { describe, expect, it } from "vitest";
import { boDau, chiPhiHoiAi, chonModel, dauTienTheoDiem, diemKhop, moTaTon, noiDungTuWeb, tachSanPhamWeb, tuKhoa } from "@/lib/ai/hoi-ai-thuan";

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
  it("tồn âm không được báo còn / hết hàng", () => {
    expect(moTaTon(-3)).toContain("kiểm tra với kho");
    expect(moTaTon(null)).toContain("kiểm tra với kho");
    expect(moTaTon(5)).toContain("5");
  });
});
