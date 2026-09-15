import { describe, it, expect, vi, afterEach } from "vitest";
import { sendCapiEvent } from "@/lib/fb-capi";

/**
 * Purchase cho KHÁCH TỪ INBOX (15/09/2026): Meta chỉ nối đơn về quảng cáo tin nhắn khi
 * event mang `page_id` + `page_scoped_user_id` THÔ và `action_source: business_messaging`
 * + `messaging_channel`. Băm nhầm hai trường này là Meta không khớp được ai.
 */
afterEach(() => vi.restoreAllMocks());

describe("sendCapiEvent — khách từ inbox", () => {
  it("gửi page_id + page_scoped_user_id THÔ và messaging_channel", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ events_received: 1 }), { status: 200 }),
      );
    await sendCapiEvent({
      pixelId: "PX",
      accessToken: "tok",
      eventName: "Purchase",
      eventId: "purchase-1",
      actionSource: "business_messaging",
      messagingChannel: "messenger",
      userData: {
        phone: "0978045077",
        pageId: "100612456135977",
        pageScopedUserId: "28179986341661035",
      },
      customData: { value: 990000, currency: "VND" },
    });
    const body = JSON.parse(String((spy.mock.calls[0][1] as RequestInit).body));
    const ev = body.data[0];
    expect(ev.action_source).toBe("business_messaging");
    expect(ev.messaging_channel).toBe("messenger");
    expect(ev.user_data.page_id).toBe("100612456135977");
    expect(ev.user_data.page_scoped_user_id).toBe("28179986341661035");
    // SĐT vẫn băm như cũ — hai đường khớp cùng đi.
    expect(ev.user_data.ph).toMatch(/^[0-9a-f]{64}$/);
  });

  it("không có PSID → không có page_id, không có messaging_channel (đường cũ)", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ events_received: 1 }), { status: 200 }),
      );
    await sendCapiEvent({
      pixelId: "PX",
      accessToken: "tok",
      eventName: "Purchase",
      eventId: "purchase-2",
      actionSource: "phone_call",
      userData: { phone: "0978045077", pageId: "100612456135977" }, // thiếu PSID
    });
    const ev = JSON.parse(String((spy.mock.calls[0][1] as RequestInit).body))
      .data[0];
    expect(ev.user_data.page_id).toBeUndefined();
    expect(ev.messaging_channel).toBeUndefined();
    expect(ev.action_source).toBe("phone_call");
  });
});
