import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nguoiXemTraCuu } from "@/lib/scope";

// 01/10/2026 — sale/resale tra cứu MỌI khách (chỉ đọc).
describe("tra cứu khách — sale/resale xem trọn hồ sơ, chỉ đọc", () => {
  it("chỉ sale/resale được nâng quyền XEM khi tra cứu; vai trò khác giữ nguyên", () => {
    expect(nguoiXemTraCuu({ id: 5, role: "sale" }).role).toBe("ql");
    expect(nguoiXemTraCuu({ id: 5, role: "resale" }).role).toBe("ql");
    for (const r of ["cskh", "sale_page", "ke_toan", "kho", "marketing", "ql", "admin"] as const) {
      expect(nguoiXemTraCuu({ id: 5, role: r }).role).toBe(r);
    }
    expect(nguoiXemTraCuu({ id: 5, role: "sale" }).id).toBe(5);
  });
  it("hồ sơ 360 ẩn mọi nút làm việc khi chỉ đọc", () => {
    const p = readFileSync(join(__dirname, "..", "app/(app)/khach-hang/[id]/page.tsx"), "utf8");
    expect(p).toContain("const chiDoc = !cuaMinh && (await traCuuDuocKhach(user, lead));");
    expect((p.match(/\{!chiDoc && \(/g) ?? []).length).toBeGreaterThanOrEqual(4); // gọi, trang lead ×3
    expect(p).toContain("!chiDoc &&\n    (isManager ||"); // gắn thẻ
  });
});
