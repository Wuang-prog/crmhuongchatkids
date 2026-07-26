import { describe, expect, it } from "vitest";
import { orderNeedCall } from "@/lib/call-queue";

type Row = {
  id: number;
  status: string;
  henLaiAt: Date | null;
  createdAt: Date;
  starred?: boolean;
};

const now = Date.parse("2026-07-27T03:00:00Z");

describe("orderNeedCall", () => {
  it("chỉ giữ lead 'moi' hoặc 'hen_lai' đã tới giờ", () => {
    const rows: Row[] = [
      { id: 1, status: "moi", henLaiAt: null, createdAt: new Date(now - 1000) },
      { id: 2, status: "chot", henLaiAt: null, createdAt: new Date(now) },
      {
        id: 3,
        status: "hen_lai",
        henLaiAt: new Date(now + 3600_000), // hẹn tương lai — chưa tới giờ
        createdAt: new Date(now),
      },
      {
        id: 4,
        status: "hen_lai",
        henLaiAt: new Date(now - 3600_000), // hẹn đã qua — cần gọi
        createdAt: new Date(now),
      },
    ];
    const ids = orderNeedCall(rows, now).map((r) => r.id);
    expect(ids).toContain(1);
    expect(ids).toContain(4);
    expect(ids).not.toContain(2); // đã chốt
    expect(ids).not.toContain(3); // hẹn tương lai
  });

  it("lead ƯU TIÊN (sao) luôn lên đầu, kể cả khi lead khác đến hẹn sớm hơn", () => {
    const rows: Row[] = [
      {
        id: 10,
        status: "hen_lai",
        henLaiAt: new Date(now - 7200_000), // đến hẹn sớm nhất
        createdAt: new Date(now),
      },
      {
        id: 11,
        status: "moi",
        henLaiAt: null,
        createdAt: new Date(now - 1000),
        starred: true, // sao → phải đứng đầu
      },
    ];
    const ids = orderNeedCall(rows, now).map((r) => r.id);
    expect(ids[0]).toBe(11);
  });

  it("cùng ưu tiên thì giữ thứ tự hẹn/mới như cũ (hẹn tới giờ trước)", () => {
    const rows: Row[] = [
      { id: 20, status: "moi", henLaiAt: null, createdAt: new Date(now - 1000) },
      {
        id: 21,
        status: "hen_lai",
        henLaiAt: new Date(now - 3600_000),
        createdAt: new Date(now),
      },
    ];
    const ids = orderNeedCall(rows, now).map((r) => r.id);
    expect(ids[0]).toBe(21); // hẹn đã tới giờ đứng trước lead mới
  });
});
