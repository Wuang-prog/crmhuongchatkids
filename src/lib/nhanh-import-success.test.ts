import { describe, expect, it } from "vitest";
import {
  buildNhanhHistoryNote,
  buildNhanhImportNote,
  buildNhanhResaleNote,
  extractNhanhProductNames,
  pickLeadForPhone,
  toDateOrNull,
  type LeadCandidate,
} from "@/lib/nhanh-import-success";
import type { NhanhOrderRow } from "@/lib/nhanh";

const baseOrder: NhanhOrderRow = {
  id: "514",
  customerMobile: "0901234567",
  customerName: "Nguyễn Văn A",
  customerAddress: "123 Lê Lợi, Q1, TP.HCM",
  calcTotalMoney: 390000,
  moneyDeposit: 0,
  moneyTransfer: 0,
  creditAmount: 0,
  statusCode: "Success",
  statusName: "Thành công",
  saleName: "tlsale",
  trafficSourceName: "TLsale",
  carrierName: "Tự vận chuyển",
  createdDateTime: "2024-06-15 10:30:00",
  deliveryDate: "2024-06-17",
  raw: {
    productList: [{ productName: "Canxi Hàn", quantity: 1, price: 390000 }],
  },
};

describe("extractNhanhProductNames", () => {
  it("rút tên SP từ productList", () => {
    expect(extractNhanhProductNames(baseOrder.raw)).toBe("Canxi Hàn");
  });

  it("null khi không có SP", () => {
    expect(extractNhanhProductNames({})).toBeNull();
  });
});

describe("buildNhanhImportNote", () => {
  it("ghi đủ mã đơn, ngày, NV, COD", () => {
    const note = buildNhanhImportNote(baseOrder, 390000);
    expect(note).toContain("[Nhanh #514]");
    expect(note).toContain("tlsale");
    expect(note).toContain("390.000");
  });
});

describe("buildNhanhResaleNote", () => {
  it("ghi SP và địa chỉ cho resale", () => {
    const note = buildNhanhResaleNote(baseOrder);
    expect(note).toContain("Import Nhanh");
    expect(note).toContain("Canxi Hàn");
    expect(note).toContain("123 Lê Lợi");
  });
});

describe("buildNhanhHistoryNote", () => {
  it("khách mua nhiều lần: nêu số đơn, lần đầu, gần nhất, tổng tiền", () => {
    const note = buildNhanhHistoryNote({
      count: 3,
      firstAt: new Date("2025-01-03T03:00:00Z"), // 10:00 VN 03/01/2025
      lastAt: new Date("2026-06-12T03:00:00Z"),
      totalCod: 1_170_000,
    });
    expect(note).toContain("3 đơn thành công");
    expect(note).toContain("lần đầu 03/01/2025");
    expect(note).toContain("gần nhất 12/06/2026");
    expect(note).toContain("1.170.000₫");
  });

  it("mua 1 lần: chỉ nêu 1 ngày, không lặp 'lần đầu/gần nhất'", () => {
    const d = new Date("2026-06-12T03:00:00Z");
    const note = buildNhanhHistoryNote({
      count: 1,
      firstAt: d,
      lastAt: d,
      totalCod: 390_000,
    });
    expect(note).toContain("1 đơn thành công");
    expect(note).toContain("ngày 12/06/2026");
    expect(note).not.toContain("lần đầu");
  });

  it("ngày sát nửa đêm tính theo giờ VN, không lệch sang hôm trước", () => {
    // 23:30 ngày 12/06 giờ VN = 16:30 UTC cùng ngày
    const note = buildNhanhHistoryNote({
      count: 1,
      firstAt: new Date("2026-06-12T16:30:00Z"),
      lastAt: new Date("2026-06-12T16:30:00Z"),
      totalCod: 0,
    });
    expect(note).toContain("ngày 12/06/2026");
  });
});

describe("buildNhanhHistoryNote — dữ liệu từ driver DB", () => {
  // Neon trả min()/max() timestamptz dưới dạng CHUỖI. Trước khi ép kiểu, chuỗi này lọt
  // vào Intl.format và ném RangeError "Invalid time value" → rollback cả mẻ import.
  it("nhận chuỗi ngày từ DB, không ném lỗi", () => {
    const note = buildNhanhHistoryNote({
      count: 2,
      firstAt: "2025-06-14 10:30:00+00" as unknown as Date,
      lastAt: "2026-06-12 03:00:00+00" as unknown as Date,
      totalCod: 500_000,
    });
    expect(note).toContain("2 đơn thành công");
    expect(note).toContain("lần đầu 14/06/2025");
    expect(note).toContain("gần nhất 12/06/2026");
  });

  it("ngày rác thì bỏ phần ngày, vẫn ra ghi chú dùng được", () => {
    const note = buildNhanhHistoryNote({
      count: 1,
      firstAt: "khong-phai-ngay" as unknown as Date,
      lastAt: new Date("bậy") as unknown as Date,
      totalCod: 0,
    });
    expect(note).toBe("Đã mua 1 đơn thành công (Nhanh)");
  });
});

describe("toDateOrNull", () => {
  it("chuỗi hợp lệ -> Date, rác/null -> null", () => {
    expect(toDateOrNull("2026-06-12T03:00:00Z")?.getTime()).toBe(
      new Date("2026-06-12T03:00:00Z").getTime(),
    );
    expect(toDateOrNull(null)).toBeNull();
    expect(toDateOrNull("")).toBeNull();
    expect(toDateOrNull("bậy")).toBeNull();
    expect(toDateOrNull(new Date("bậy"))).toBeNull();
  });
});

describe("pickLeadForPhone", () => {
  const chot: LeadCandidate = {
    leadId: 1,
    status: "chot",
    createdAt: new Date("2024-01-01T00:00:00Z"),
  };
  const dangGoi: LeadCandidate = {
    leadId: 2,
    status: "dang_goi",
    createdAt: new Date("2024-05-01T00:00:00Z"),
  };
  const bo: LeadCandidate = {
    leadId: 3,
    status: "bo",
    createdAt: new Date("2024-06-01T00:00:00Z"),
  };

  it("không có lead nào -> null (sẽ tạo lead mới)", () => {
    expect(pickLeadForPhone(undefined, new Date())).toBeNull();
    expect(pickLeadForPhone([], new Date())).toBeNull();
  });

  it("ưu tiên lead ĐÃ chốt khi có cả lead chưa chốt", () => {
    const hit = pickLeadForPhone([dangGoi, chot, bo], new Date("2024-07-01T00:00:00Z"));
    expect(hit?.leadId).toBe(1);
  });

  it("khách chưa từng chốt vẫn gộp vào lead cũ, KHÔNG đẻ lead trùng số", () => {
    const hit = pickLeadForPhone([dangGoi, bo], new Date("2024-07-01T00:00:00Z"));
    expect(hit).not.toBeNull();
    expect([2, 3]).toContain(hit!.leadId);
  });

  it("chọn lead tạo gần nhất TRƯỚC ngày đặt đơn", () => {
    const hit = pickLeadForPhone([dangGoi, bo], new Date("2024-05-15T00:00:00Z"));
    expect(hit?.leadId).toBe(2); // lead 3 tạo sau ngày đặt đơn
  });

  it("mọi lead đều tạo sau đơn (import lịch sử) -> lấy lead cũ nhất", () => {
    const hit = pickLeadForPhone([bo, dangGoi], new Date("2023-01-01T00:00:00Z"));
    expect(hit?.leadId).toBe(2);
  });
});
