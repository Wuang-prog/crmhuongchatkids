import { describe, expect, it } from "vitest";
import { capTuongPhan, cssGiaoDien, DS_GIAO_DIEN, giaoDienHtml, GIAO_DIEN_MAC_DINH, ID_GIAO_DIEN_THIEN_NHIEN, laGiaoDien } from "@/lib/giao-dien";

// OKLCH → độ chói tương đối (công thức chuẩn OKLab → sRGB tuyến tính).
function doChoi({ l, c, h }: { l: number; c: number; h: number }) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const kep = (x: number) => Math.min(1, Math.max(0, x));
  const R = kep(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S);
  const G = kep(-1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S);
  const B = kep(-0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}
const tuongPhan = (x: Parameters<typeof doChoi>[0], y: Parameters<typeof doChoi>[0]) => {
  const [a, b] = [doChoi(x), doChoi(y)].sort((p, q) => q - p);
  return (a + 0.05) / (b + 0.05);
};

describe("giao diện thiên nhiên", () => {
  it.each(ID_GIAO_DIEN_THIEN_NHIEN)("%s: mọi cặp chữ / nền đạt tương phản ≥ 4,5:1", (id) => {
    const cap = capTuongPhan(id);
    expect(cap.length).toBeGreaterThan(0);
    for (const c of cap) {
      expect(`${c.ten}: ${tuongPhan(c.chu, c.nen).toFixed(2)}`, c.ten).toSatisfy(() => tuongPhan(c.chu, c.nen) >= 4.5);
    }
  });
  it("giá trị lạ / mặc định → không gắn lên html", () => {
    expect(giaoDienHtml(null)).toBeNull();
    expect(giaoDienHtml(GIAO_DIEN_MAC_DINH)).toBeNull();
    expect(giaoDienHtml("');alert(1)//")).toBeNull();
    expect(giaoDienHtml("hoa-anh-dao")).toBe("hoa-anh-dao");
    expect(laGiaoDien("khong-co")).toBe(false);
  });
  it("mỗi giao diện có CSS riêng; mã không trùng", () => {
    const s = cssGiaoDien();
    for (const id of ID_GIAO_DIEN_THIEN_NHIEN) expect(s).toContain(`[data-giao-dien="${id}"]`);
    expect(new Set(DS_GIAO_DIEN.map((g) => g.id)).size).toBe(DS_GIAO_DIEN.length);
    expect(s).not.toContain("</style");
  });
});
