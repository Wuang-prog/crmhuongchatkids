import { describe, expect, it } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import { laChuHetCredit } from "@/lib/ai/credit-thuan";

describe("nhận lỗi hết credit", () => {
  it("nhận đúng thông báo hết tiền và chạm trần chi tiêu", () => {
    expect(laChuHetCredit('400 {"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."}}')).toBe(true);
    expect(laChuHetCredit("You have reached your specified API usage limits. You will regain access on 2026-12-01.")).toBe(true);
  });

  it("không nhầm với lỗi khác", () => {
    expect(laChuHetCredit("tool_choice: type tool are not supported for this model.")).toBe(false);
    expect(laChuHetCredit("Rate limit exceeded")).toBe(false);
    expect(laChuHetCredit("")).toBe(false);
  });
});

describe("lỗi hết credit qua SDK", () => {
  it("SDK ném lỗi mang nội dung hết credit, không tự thử lại", async () => {
    let soLan = 0;
    const client = new Anthropic({
      apiKey: "k",
      fetch: (async () => {
        soLan++;
        return new Response(
          JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }),
          { status: 400, headers: { "content-type": "application/json" } },
        );
      }) as typeof fetch,
    });
    const loi = await client.messages.create({ model: "m", max_tokens: 1, messages: [{ role: "user", content: "x" }] }).catch((e) => e);
    expect(loi).toBeInstanceOf(Anthropic.APIError);
    expect(laChuHetCredit(loi.message)).toBe(true);
    expect(soLan).toBe(1);
  });
});
