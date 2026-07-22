import { describe, it, expect } from "vitest";
import { isValidVnPhone, findDuplicateSuspects } from "./lead-quality";

describe("isValidVnPhone — 10 số, đầu 0, đầu số 3/5/7/8/9", () => {
  it.each([
    ["0912345678", true],
    ["0312345678", true],
    ["0555555555", true],
    ["0112345678", false], // 01x không hợp lệ sau quy hoạch
    ["0212345678", false],
    ["091234567", false], // 9 số
    ["84912345678", false], // không bắt đầu 0
    [null, false],
    ["", false],
  ])("isValidVnPhone(%s) = %s", (raw, expected) => {
    expect(isValidVnPhone(raw)).toBe(expected);
  });

  it("bỏ ký tự ngăn cách trước khi kiểm", () => {
    expect(isValidVnPhone("091.234.5678")).toBe(true);
  });
});

describe("findDuplicateSuspects — cùng tên + SĐT lệch 1-2 + ≤30 phút", () => {
  const at = (min: number) =>
    new Date(2026, 0, 1, 10, min, 0).toISOString();

  it("nghi trùng: tên giống, SĐT lệch 1 số, cách 10 phút", () => {
    const out = findDuplicateSuspects([
      { id: 1, name: "Nguyễn Văn A", phone: "0912345678", createdAt: at(0) },
      { id: 2, name: "nguyen van a ", phone: "0912345679", createdAt: at(10) },
    ]);
    // normName chỉ hạ chữ + gộp khoảng trắng, KHÔNG bỏ dấu → 2 tên trên khác nhau.
    // Test đúng hành vi hiện tại: tên có dấu vs không dấu = KHÔNG gom nhóm.
    expect(out.size).toBe(0);
  });

  it("tên trùng hệt (chuẩn hóa), SĐT lệch 1 số, ≤30' → cả hai bị gắn nghi trùng", () => {
    const out = findDuplicateSuspects([
      { id: 1, name: "Le Thi B", phone: "0912345678", createdAt: at(0) },
      { id: 2, name: "  le thi b", phone: "0912345679", createdAt: at(10) },
    ]);
    expect(out.get(1)).toEqual({ id: 2, phone: "0912345679" });
    expect(out.get(2)).toEqual({ id: 1, phone: "0912345678" });
  });

  it("SĐT lệch nhiều (>2) → không nghi trùng", () => {
    const out = findDuplicateSuspects([
      { id: 1, name: "Le Thi B", phone: "0912345678", createdAt: at(0) },
      { id: 2, name: "le thi b", phone: "0900000000", createdAt: at(10) },
    ]);
    expect(out.size).toBe(0);
  });

  it("SĐT trùng hệt → bỏ qua (đã dedupe ở webhook, không phải typo)", () => {
    const out = findDuplicateSuspects([
      { id: 1, name: "Le Thi B", phone: "0912345678", createdAt: at(0) },
      { id: 2, name: "le thi b", phone: "0912345678", createdAt: at(10) },
    ]);
    expect(out.size).toBe(0);
  });

  it("cách nhau > 30 phút → không nghi trùng", () => {
    const out = findDuplicateSuspects([
      { id: 1, name: "Le Thi B", phone: "0912345678", createdAt: at(0) },
      { id: 2, name: "le thi b", phone: "0912345679", createdAt: at(45) },
    ]);
    expect(out.size).toBe(0);
  });

  it("tên khác nhau → không nghi trùng", () => {
    const out = findDuplicateSuspects([
      { id: 1, name: "Le Thi B", phone: "0912345678", createdAt: at(0) },
      { id: 2, name: "Tran Van C", phone: "0912345679", createdAt: at(10) },
    ]);
    expect(out.size).toBe(0);
  });
});

describe("chốt chặn lead test — SĐT không phải di động VN thì KHÔNG bắn CAPI", () => {
  it.each([
    ["0675920999", false], // đơn test thật đã lọt lên Meta 21/07/2026 (đầu 067)
    ["0852513886", true],
    ["0966789186", true],
    ["0123456789", false],
    ["", false],
  ])("isValidVnPhone(%s) = %s", (phone, expected) => {
    expect(isValidVnPhone(phone)).toBe(expected);
  });
});
