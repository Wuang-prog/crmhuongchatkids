import { describe, expect, it } from "vitest";
import { conHienMs, kiemThongBao } from "@/lib/thong-bao-admin-thuan";

describe("thông báo admin", () => {
  it("kiểm nội dung + người nhận", () => {
    expect(kiemThongBao({ tieuDe: "  Họp   14h ", noiDung: "Cả đội", phut: "5", userIds: [3, "3", 4, -1] })).toEqual({
      ok: true,
      tieuDe: "Họp 14h",
      noiDung: "Cả đội",
      phut: 5,
      userIds: [3, 4],
    });
    expect(kiemThongBao({ tieuDe: "", noiDung: "x", phut: 5, userIds: [1] }).ok).toBe(false);
    expect(kiemThongBao({ tieuDe: "a", noiDung: "x", phut: 0, userIds: [1] }).ok).toBe(false);
    expect(kiemThongBao({ tieuDe: "a", noiDung: "x", phut: 5, userIds: [] }).ok).toBe(false);
  });
  it("hiện 5 phút kể từ lúc thấy lần đầu", () => {
    const xem = new Date("2026-12-01T10:00:00Z");
    expect(conHienMs(xem, 5, new Date("2026-12-01T10:03:00Z"))).toBe(120_000);
    expect(conHienMs(xem, 5, new Date("2026-12-01T10:05:01Z"))).toBeLessThan(0);
  });
});
