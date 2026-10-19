import { describe, expect, it } from "vitest";
import { maDonTiepTheo } from "@/lib/ma-don-crm";

describe("mã đơn CRM gửi Nhanh", () => {
  it("chưa có đơn CRM → id khách", () => {
    expect(maDonTiepTheo(4717, [])).toBe("4717");
  });
  it("đã có đơn gốc → -r2", () => {
    expect(maDonTiepTheo(4717, ["4717"])).toBe("4717-r2");
  });
  it("sự cố 19/10: chỉ có đơn CRM 4717-r2 (đơn đầu gõ tay trên Nhanh) → -r3, không cấp lại -r2", () => {
    expect(maDonTiepTheo(4717, ["4717-r2"])).toBe("4717-r3");
  });
  it("lấy số lớn nhất, bỏ mã lạ / của khách khác / rỗng", () => {
    expect(maDonTiepTheo(4717, ["4717", "4717-r4", null, "47170", "4717-rx", "12-r9"])).toBe("4717-r5");
  });
});
