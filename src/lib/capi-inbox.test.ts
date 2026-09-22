import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/**
 * SỰ KIỆN INBOX GỬI META PHẢI NẰM TRONG BỘ EVENT CỦA KÊNH NHẮN TIN.
 *
 * Chuyện thật 15–21/09/2026: bản đầu gửi `event_name: "Lead"` kèm
 * `action_source: "business_messaging"`. Meta từ chối 100% với code 100 / subcode
 * 2804066: «Sự kiện nhắn tin có loại sự kiện không hợp lệ». Suốt 6 ngày: 0 event gửi
 * được, 74 hội thoại xếp hàng, log chỉ ghi "lỗi HTTP 400" nên không ai lần ra nguyên
 * nhân. Thử "Contact" cũng bị từ chối y hệt.
 *
 * Bộ event Meta cho phép với business_messaging (docs 21/09/2026): Purchase ·
 * LeadSubmitted · InitiateCheckout · AddToCart · ViewContent · OrderCreated ·
 * OrderShipped · OrderDelivered · OrderCanceled · OrderReturned · CartAbandoned ·
 * QualifiedLead · RatingProvided · ReviewProvided.
 *
 * Ba thứ test này khoá lại:
 *   1. tên event nằm trong bộ hợp lệ của kênh nhắn tin;
 *   2. vẫn đi kèm PSID để Meta gán về quảng cáo tin nhắn;
 *   3. lỗi phải được ĐẾM và bỏ qua sau N lần — nếu không, cron lấy lại đúng 30 hội
 *      thoại hỏng đó mãi và phần còn lại không bao giờ tới lượt (nghẽn đầu hàng).
 */
describe("CAPI inbox", () => {
  const SRC = readFileSync("src/lib/capi-inbox.ts", "utf8");

  /** Bộ event Meta chấp nhận cho action_source = business_messaging. */
  const EVENT_HOP_LE = [
    "Purchase",
    "LeadSubmitted",
    "InitiateCheckout",
    "AddToCart",
    "ViewContent",
    "OrderCreated",
    "OrderShipped",
    "OrderDelivered",
    "OrderCanceled",
    "OrderReturned",
    "CartAbandoned",
    "QualifiedLead",
    "RatingProvided",
    "ReviewProvided",
  ];

  it("event của hội thoại inbox nằm trong bộ hợp lệ của kênh nhắn tin", () => {
    const m = SRC.match(/eventName: "([^"]+)",\s*\n\s*eventId: `lead-inbox-/);
    expect(m, "không tìm thấy eventName của banLeadInbox").not.toBeNull();
    expect(EVENT_HOP_LE).toContain(m![1]);
  });

  it('không dùng "Lead" hay "Contact" — cả hai đều bị Meta từ chối 2804066', () => {
    expect(SRC).not.toContain('eventName: "Lead"');
    expect(SRC).not.toContain('eventName: "Contact"');
  });

  it("vẫn đi đường business_messaging kèm PSID (để Meta gán về quảng cáo tin nhắn)", () => {
    expect(SRC).toContain('actionSource: "business_messaging"');
    expect(SRC).toContain("pageScopedUserId: ht.khachExternalId");
  });

  it("bắn hỏng thì ĐẾM và bỏ qua sau 3 lần — không lặp vô hạn", () => {
    expect(SRC).toContain("const HONG_TOI_DA = 3");
    expect(SRC).toContain("ghiNhanHong");
    expect(SRC).toMatch(/nhan_capi_hong/);
  });

  it("log lỗi có kèm nội dung Meta trả về, không chỉ mã HTTP", () => {
    const dong = SRC.split("\n").find((l) =>
      l.includes("Lead inbox #${ht.id} lỗi HTTP"),
    );
    expect(dong).toBeDefined();
    // Dòng ngay sau phải in body — nếu không thì lại mù như lần trước.
    const i = SRC.indexOf("Lead inbox #${ht.id} lỗi HTTP");
    expect(SRC.slice(i, i + 200)).toContain("JSON.stringify(res.body)");
  });
});
