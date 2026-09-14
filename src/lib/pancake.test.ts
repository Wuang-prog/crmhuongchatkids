import { describe, it, expect, vi, afterEach } from "vitest";
import { kenhTuNenTang, layHoiThoai, layTin, guiTin } from "@/lib/pancake";

/**
 * PANCAKE — khoá những suy luận từ spec OpenAPI chính thức (tải 14/09/2026), vì đây là
 * chỗ dễ sai âm thầm nhất: field nào là "ai nói câu cuối", id hội thoại là gì, lỗi trả
 * về kiểu nào. Sai một cái là "khách đang chờ" đếm ngược, hoặc trả lời vào nhầm người.
 */

afterEach(() => vi.restoreAllMocks());

function gia(json: unknown) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify(json), { status: 200 }),
  );
}

describe("kenhTuNenTang — nền tảng Pancake → kênh CRM", () => {
  it("nhận diện đủ ba kênh có tên riêng, còn lại về `khac`", () => {
    expect(kenhTuNenTang("facebook")).toBe("facebook");
    expect(kenhTuNenTang("FB")).toBe("facebook");
    expect(kenhTuNenTang("instagram")).toBe("instagram");
    expect(kenhTuNenTang("instagram_official")).toBe("instagram");
    expect(kenhTuNenTang("zalo")).toBe("zalo_oa");
    expect(kenhTuNenTang("personal_zalo")).toBe("zalo_oa");
    expect(kenhTuNenTang("tiktok")).toBe("khac");
    expect(kenhTuNenTang("whatsapp")).toBe("khac");
  });
});

describe("layHoiThoai — ai nói câu cuối", () => {
  const PAGE = "100612456135977";

  it("tin cuối của KHÁCH khi last_sent_by là người ngoài page, không admin", async () => {
    gia({
      conversations: [
        {
          id: "26968570672819615",
          type: "INBOX",
          snippet: "Bao nhiêu tiền ạ?",
          seen: false,
          updated_at: "2026-09-14T03:00:00Z",
          from: { id: "26968570672819615", name: "Hồng Nga" },
          last_sent_by: { id: "26968570672819615", name: "Hồng Nga" },
          tags: [{ id: 1, text: "Quan tâm", is_deactive: false }, null],
        },
      ],
    });
    const r = await layHoiThoai("tok", PAGE);
    expect("ds" in r).toBe(true);
    if (!("ds" in r)) return;
    expect(r.ds[0].tinCuoiTuKhach).toBe(true);
    expect(r.ds[0].khachId).toBe("26968570672819615");
    // Nhãn null (đã xoá) phải bị lọc, không làm nổ.
    expect(r.ds[0].nhan).toEqual(["Quan tâm"]);
    expect(r.ds[0].chuaDoc).toBe(true);
  });

  it("tin cuối của SHOP khi last_sent_by có admin_id, dù id không phải page", async () => {
    gia({
      conversations: [
        {
          id: "111",
          type: "INBOX",
          from: { id: "111", name: "Khách" },
          last_sent_by: { id: "999", name: "Hồng Chúc", admin_id: "999", uid: "u-1" },
        },
      ],
    });
    const r = await layHoiThoai("tok", PAGE);
    if (!("ds" in r)) throw new Error("loi");
    expect(r.ds[0].tinCuoiTuKhach).toBe(false);
  });

  it("tin cuối của SHOP khi last_sent_by.id chính là page", async () => {
    gia({
      conversations: [
        { id: "111", from: { id: "111" }, last_sent_by: { id: PAGE, name: "Hương Chất" } },
      ],
    });
    const r = await layHoiThoai("tok", PAGE);
    if (!("ds" in r)) throw new Error("loi");
    expect(r.ds[0].tinCuoiTuKhach).toBe(false);
  });

  it("không có last_sent_by → null (không đoán), không phải false", async () => {
    gia({ conversations: [{ id: "111", from: { id: "111" } }] });
    const r = await layHoiThoai("tok", PAGE);
    if (!("ds" in r)) throw new Error("loi");
    expect(r.ds[0].tinCuoiTuKhach).toBeNull();
  });

  it("Pancake báo lỗi bằng success:false, không phải mã HTTP", async () => {
    gia({ success: false, error_code: 102, message: "Invalid access_token" });
    const r = await layHoiThoai("tok-sai", PAGE);
    expect(r).toEqual({ loi: "Invalid access_token" });
  });

  it("URL đúng máy chủ v2 và chỉ lấy INBOX", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ conversations: [] })));
    await layHoiThoai("tok", PAGE, { lastConversationId: "abc" });
    const url = String(spy.mock.calls[0][0]);
    expect(url).toContain("https://pages.fm/api/public_api/v2/pages/" + PAGE + "/conversations");
    expect(url).toContain("type%5B%5D=INBOX");
    expect(url).toContain("last_conversation_id=abc");
    expect(url).toContain("order_by=updated_at");
  });
});

describe("layTin — bỏ vỏ HTML, phân biệt khách/shop theo page_id", () => {
  const PAGE = "100612456135977";

  it("tin từ page → tuKhach=false; HTML bọc quanh bị gỡ", async () => {
    gia({
      success: true,
      conv_from: { id: "26968570672819615", name: "Hồng Nga" },
      messages: [
        {
          id: "m1",
          from: { id: PAGE, name: "Hương Chất" },
          message: "<div>Dạ chị ơi<br>bên em còn hàng</div>",
          inserted_at: "2026-09-14T03:00:00Z",
        },
        {
          id: "m2",
          from: { id: "26968570672819615", name: "Hồng Nga" },
          original_message: "Còn hàng không?",
          inserted_at: "2026-09-14T02:59:00Z",
        },
      ],
    });
    const r = await layTin("tok", PAGE, "26968570672819615");
    if ("loi" in r) throw new Error(r.loi);
    expect(r.khachTen).toBe("Hồng Nga");
    expect(r.ds[0].tuKhach).toBe(false);
    expect(r.ds[0].noiDung).toBe("Dạ chị ơi\nbên em còn hàng");
    expect(r.ds[1].tuKhach).toBe(true);
    expect(r.ds[1].noiDung).toBe("Còn hàng không?");
  });

  it("không phải JSON (sai đường dẫn → HTML) thì báo rõ, không nổ", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("<!DOCTYPE html><html>…</html>", { status: 200 }),
    );
    const r = await layTin("tok", PAGE, "x");
    expect("loi" in r && r.loi.startsWith("khong_phai_json")).toBe(true);
  });
});

describe("guiTin — body đúng spec", () => {
  it("action=reply_inbox, CHỈ gửi `message` (không kèm content_ids)", async () => {
    const spy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ success: true, id: "mid-1" })));
    const r = await guiTin("tok", "P", "C", "Chào chị");
    expect(r).toEqual({ ok: true, messageId: "mid-1" });
    const init = spy.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({ action: "reply_inbox", message: "Chào chị" });
    expect(String(spy.mock.calls[0][0])).toContain(
      "https://pages.fm/api/public_api/v1/pages/P/conversations/C/messages",
    );
  });
});

describe("layHoiThoai — SĐT và quảng cáo Pancake đưa về (phễu ads → chat → lead)", () => {
  it("đọc recent_phone_numbers cả dạng object lẫn chuỗi, và ad_ids", async () => {
    gia({
      conversations: [
        {
          id: "111",
          from: { id: "111", name: "Khách" },
          recent_phone_numbers: [{ phone_number: "0978045077", order_id: 9 }, "0912345678", "12"],
          ad_ids: ["120212345678", null, 120299999999],
        },
      ],
    });
    const r = await layHoiThoai("tok", "P");
    if (!("ds" in r)) throw new Error("loi");
    expect(r.ds[0].soDienThoai).toEqual(["0978045077", "0912345678"]);
    expect(r.ds[0].quangCaoIds).toEqual(["120212345678", "120299999999"]);
  });

  it("không có hai trường đó → mảng rỗng, không nổ", async () => {
    gia({ conversations: [{ id: "111", from: { id: "111" }, ad_ids: null }] });
    const r = await layHoiThoai("tok", "P");
    if (!("ds" in r)) throw new Error("loi");
    expect(r.ds[0].soDienThoai).toEqual([]);
    expect(r.ds[0].quangCaoIds).toEqual([]);
  });
});
