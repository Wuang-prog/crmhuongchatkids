import { describe, expect, it } from "vitest";
import { orderNeedCall, STALE_CALL_MS, staleCallCutoff } from "@/lib/call-queue";

type Row = {
  id: number;
  status: string;
  henLaiAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  starred?: boolean;
};

const now = Date.parse("2026-07-27T03:00:00Z");
/** Lead vừa được chạm (không bị coi là bỏ quên) — mặc định cho mọi dòng test. */
const vuaChamNay = new Date(now - 60_000);

describe("orderNeedCall", () => {
  it("chỉ giữ lead 'moi' hoặc 'hen_lai' đã tới giờ", () => {
    const rows: Row[] = [
      {
        id: 1,
        status: "moi",
        henLaiAt: null,
        createdAt: new Date(now - 1000),
        updatedAt: vuaChamNay,
      },
      {
        id: 2,
        status: "chot",
        henLaiAt: null,
        createdAt: new Date(now),
        updatedAt: vuaChamNay,
      },
      {
        id: 3,
        status: "hen_lai",
        henLaiAt: new Date(now + 3600_000), // hẹn tương lai — chưa tới giờ
        createdAt: new Date(now),
        updatedAt: vuaChamNay,
      },
      {
        id: 4,
        status: "hen_lai",
        henLaiAt: new Date(now - 3600_000), // hẹn đã qua — cần gọi
        createdAt: new Date(now),
        updatedAt: vuaChamNay,
      },
    ];
    const ids = orderNeedCall(rows, now).map((r) => r.id);
    expect(ids).toContain(1);
    expect(ids).toContain(4);
    expect(ids).not.toContain(2); // đã chốt
    expect(ids).not.toContain(3); // hẹn tương lai
  });

  /**
   * LỖI THẬT 04/08/2026: 13/13 lead `hen_lai` trong prod có `hen_lai_at = NULL` → rơi
   * khỏi mọi hàng gọi. Test này khoá HÀNH VI: thiếu mốc thì KHÔNG lọt hàng gọi (nên
   * route status phải chặn từ cửa, xem api/leads/[id]/status) — và quan trọng hơn là
   * hàm KHÔNG được ném lỗi khi gặp dữ liệu cũ kiểu này.
   */
  it("lead 'hen_lai' THIẾU mốc hẹn không lọt hàng gọi (và không làm hàm nổ)", () => {
    const rows: Row[] = [
      {
        id: 5,
        status: "hen_lai",
        henLaiAt: null, // dữ liệu hỏng
        createdAt: new Date(now - 10 * 86400_000),
        updatedAt: new Date(now - 10 * 86400_000),
      },
      {
        id: 6,
        status: "moi",
        henLaiAt: null,
        createdAt: new Date(now - 1000),
        updatedAt: vuaChamNay,
      },
    ];
    const ids = orderNeedCall(rows, now).map((r) => r.id);
    expect(ids).toEqual([6]);
  });

  /**
   * LỖI THẬT 04/08/2026: 34 lead `dang_goi` tuổi trung bình ~10 ngày không hiện ở đâu.
   * Nay `dang_goi` quá 24h không ai chạm thì quay lại hàng cần gọi.
   */
  it("'dang_goi' MỚI chạm thì chưa vào hàng gọi, quá 24h thì vào", () => {
    const rows: Row[] = [
      {
        id: 7,
        status: "dang_goi",
        henLaiAt: null,
        createdAt: new Date(now - 2 * 86400_000),
        updatedAt: new Date(now - 3600_000), // vừa gọi 1 tiếng trước
      },
      {
        id: 8,
        status: "dang_goi",
        henLaiAt: null,
        createdAt: new Date(now - 12 * 86400_000),
        updatedAt: new Date(now - 11 * 86400_000), // bỏ quên 11 ngày
      },
    ];
    const ids = orderNeedCall(rows, now).map((r) => r.id);
    expect(ids).not.toContain(7);
    expect(ids).toContain(8);
  });

  it("đúng mốc 24h là biên: chạm đúng 24h trước thì ĐÃ vào hàng gọi", () => {
    const dungMoc: Row = {
      id: 9,
      status: "dang_goi",
      henLaiAt: null,
      createdAt: new Date(now - 5 * 86400_000),
      updatedAt: new Date(now - STALE_CALL_MS),
    };
    const chuaToiMoc: Row = {
      ...dungMoc,
      id: 10,
      updatedAt: new Date(now - STALE_CALL_MS + 1000),
    };
    expect(orderNeedCall([dungMoc], now).map((r) => r.id)).toEqual([9]);
    expect(orderNeedCall([chuaToiMoc], now)).toEqual([]);
  });

  it("'dang_goi' bỏ quên LÂU NHẤT xếp trước, và cả nhóm quá hạn đứng trước lead mới", () => {
    const rows: Row[] = [
      {
        id: 11,
        status: "moi",
        henLaiAt: null,
        createdAt: new Date(now - 30 * 86400_000), // lead mới rất cũ
        updatedAt: vuaChamNay,
      },
      {
        id: 12,
        status: "dang_goi",
        henLaiAt: null,
        createdAt: new Date(now - 5 * 86400_000),
        updatedAt: new Date(now - 2 * 86400_000),
      },
      {
        id: 13,
        status: "dang_goi",
        henLaiAt: null,
        createdAt: new Date(now - 20 * 86400_000),
        updatedAt: new Date(now - 19 * 86400_000), // bỏ quên lâu nhất
      },
    ];
    const ids = orderNeedCall(rows, now).map((r) => r.id);
    expect(ids).toEqual([13, 12, 11]);
  });

  it("lead ƯU TIÊN (sao) luôn lên đầu, kể cả khi lead khác đến hẹn sớm hơn", () => {
    const rows: Row[] = [
      {
        id: 20,
        status: "hen_lai",
        henLaiAt: new Date(now - 7200_000), // đến hẹn sớm nhất
        createdAt: new Date(now),
        updatedAt: vuaChamNay,
      },
      {
        id: 21,
        status: "moi",
        henLaiAt: null,
        createdAt: new Date(now - 1000),
        updatedAt: vuaChamNay,
        starred: true, // sao → phải đứng đầu
      },
    ];
    const ids = orderNeedCall(rows, now).map((r) => r.id);
    expect(ids[0]).toBe(21);
  });

  it("cùng ưu tiên thì giữ thứ tự hẹn/mới như cũ (hẹn tới giờ trước)", () => {
    const rows: Row[] = [
      {
        id: 30,
        status: "moi",
        henLaiAt: null,
        createdAt: new Date(now - 1000),
        updatedAt: vuaChamNay,
      },
      {
        id: 31,
        status: "hen_lai",
        henLaiAt: new Date(now - 3600_000),
        createdAt: new Date(now),
        updatedAt: vuaChamNay,
      },
    ];
    const ids = orderNeedCall(rows, now).map((r) => r.id);
    expect(ids[0]).toBe(31); // hẹn đã tới giờ đứng trước lead mới
  });
});

describe("staleCallCutoff", () => {
  it("lùi đúng 24 giờ so với mốc truyền vào (nhận cả number lẫn Date)", () => {
    expect(staleCallCutoff(now).getTime()).toBe(now - 24 * 3_600_000);
    expect(staleCallCutoff(new Date(now)).getTime()).toBe(now - STALE_CALL_MS);
  });
});
