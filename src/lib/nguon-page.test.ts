import { describe, expect, it } from "vitest";
import { chonNguonPage, tenNguonPage } from "@/lib/nguon-page";

// Danh sách thật lấy từ Nhanh /order/source ngày 29/09/2026.
const NHANH = [
  { id: 1, ten: "KT ads mới" },
  { id: 2, ten: "KT ads cũ" },
  { id: 3, ten: "KT mess mới" },
  { id: 4, ten: "KT mess cũ" },
  { id: 5, ten: "KM ads cũ" },
  { id: 6, ten: "KM ads mới" },
  { id: 7, ten: "KM mess mới" },
  { id: 8, ten: "KM mess cũ" },
  { id: 9, ten: "CSKH" },
  { id: 12, ten: "Web" },
];

describe("nguồn đơn theo page", () => {
  it("tên nguồn đúng cách đội page đang đặt", () => {
    expect(tenNguonPage("KT", true, false)).toBe("KT ads mới");
    expect(tenNguonPage("KM", false, true)).toBe("KM mess cũ");
  });
  it("page Kids / Mommy × ads/mess × mới/cũ ra đúng ID Nhanh", () => {
    expect(chonNguonPage("KT", true, false, NHANH)?.chon.id).toBe(1);
    expect(chonNguonPage("KT", false, true, NHANH)?.chon.id).toBe(4);
    expect(chonNguonPage("KM", true, false, NHANH)?.chon.id).toBe(6);
    expect(chonNguonPage("KM", true, true, NHANH)?.chon.id).toBe(5);
    expect(chonNguonPage("KM", true, true, NHANH)?.bienThe.map((x) => x.id).sort()).toEqual([5, 6, 7, 8]);
  });
  it("page chưa gắn tiền tố / Nhanh không có nguồn → null (đi nguồn cũ)", () => {
    expect(chonNguonPage(null, true, false, NHANH)).toBeNull();
    expect(chonNguonPage("Food", true, false, NHANH)).toBeNull();
  });
});
