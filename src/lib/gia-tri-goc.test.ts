import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * "DOANH SỐ NHẬN" PHẢI THEO ĐƠN GỐC, KHÔNG THEO real_value HIỆN TẠI.
 *
 * 14/09/2026 — chị Hương: "fix DS nhận của từng tháng theo cơ hội gốc". Nguyên nhân:
 * ship-actions ghi đè `real_value` mỗi lần lên đơn tái mua, nên tổng giá trị khách được
 * giao trong tháng 7 nhảy số khi khách đó mua lại tháng 9. Đo: 146/1.834 khách lệch,
 * ~60 triệu. Hai màn dùng con số này (Khách chăm sóc của CSKH, Thưởng resale của QL)
 * phải cùng lấy từ MỘT hàm — lệch nhau là hai người nhìn hai số cho cùng một việc.
 */
describe("DS nhận lấy từ đơn gốc", () => {
  const LIB = readFileSync("src/lib/gia-tri-goc.ts", "utf8");
  const MY = readFileSync("src/app/(app)/my/page.tsx", "utf8");
  const RS = readFileSync("src/app/(app)/reports/resale/page.tsx", "utf8");

  it("định nghĩa: COD đơn Nhanh ĐẦU TIÊN, fallback real_value/value", () => {
    expect(LIB).toContain("order by so.created_at asc");
    expect(LIB).toContain("limit 1");
    expect(LIB).toContain("so.nhanh_order_id is not null");
    expect(LIB).toContain("not so.is_mock");
    expect(LIB).toContain("${leads.realValue}");
    expect(LIB).toContain("${leads.value}");
  });

  it("màn Khách chăm sóc (CSKH) dùng hàm chung, không tự cộng real_value", () => {
    expect(MY).toContain("tongGiaTriDonGocSql()");
    // Dòng cũ đếm DS theo real_value cho bảng "số được chia theo tháng" phải biến mất.
    expect(MY).not.toMatch(
      /ds: sql`coalesce\(sum\(coalesce\(\$\{leads\.realValue\}, \$\{leads\.value\}\)\)/,
    );
  });

  it("báo cáo Thưởng resale (QL) dùng cùng hàm cho cả DS nhận lẫn hồi quy 12 tháng", () => {
    const soLan = (RS.match(/tongGiaTriDonGocSql\(\)/g) ?? []).length;
    expect(soLan).toBeGreaterThanOrEqual(2);
    expect(RS).not.toContain(
      "dsNhan: sql<number>`coalesce(sum(coalesce(${leads.realValue}, ${leads.value})), 0)::bigint`",
    );
  });
});
