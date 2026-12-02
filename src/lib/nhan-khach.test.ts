import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { NHAN_SAN, NHAN_TOI_DA, lamSachNhan } from "@/lib/nhan-khach";

describe("lamSachNhan — nhãn từ trình duyệt phải qua lọc", () => {
  it("bỏ rỗng, cắt khoảng trắng, bỏ trùng không phân biệt hoa thường", () => {
    expect(lamSachNhan(["  Khách quen ", "", "khách quen", "Boom hàng", 5, null])).toEqual([
      "Khách quen",
      "Boom hàng",
    ]);
  });

  it("không phải mảng → rỗng, không nổ", () => {
    expect(lamSachNhan("Khách quen")).toEqual([]);
    expect(lamSachNhan(undefined)).toEqual([]);
  });

  it("cắt nhãn quá dài và chặn số lượng", () => {
    const dai = "x".repeat(100);
    expect(lamSachNhan([dai])[0]).toHaveLength(40);
    const nhieu = Array.from({ length: 30 }, (_, i) => `nhan ${i}`);
    expect(lamSachNhan(nhieu)).toHaveLength(NHAN_TOI_DA);
  });
});

describe("hộp thư và lead dùng CHUNG một bộ nhãn", () => {
  it("customer-panel không còn khai danh sách riêng", () => {
    const src = readFileSync("src/app/(app)/hop-thu/customer-panel.tsx", "utf8");
    expect(src).toContain('from "@/lib/nhan-khach"');
    // Danh sách cứng cũ phải biến mất — hai nơi mà hai danh sách là lệch nhau ngay.
    expect(src).not.toMatch(/const NHAN_SAN = \[/);
  });

  it("bộ nhãn có 8 nhãn nghiệp vụ đã dùng từ 27/08", () => {
    expect(NHAN_SAN).toContain("Khách quen");
    expect(NHAN_SAN).toContain("Boom hàng");
    expect(NHAN_SAN).toContain("Không phản hồi"); // 02/12/2026
    expect(NHAN_SAN.length).toBe(9);
  });
});
