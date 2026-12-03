// CRON: đẩy các đợt phân tích AI đang dở thêm một bước (mỗi 5 phút) — lib/ai/phan-tich.ts.
import { NextRequest, NextResponse } from "next/server";
import { dayCacDotPhanTich } from "@/lib/ai/phan-tich";
import { dayCacDotKichBan } from "@/lib/ai/kich-ban-sale";
import { dayAgentSanPham } from "@/lib/ai/agent-san-pham";
import { dayInboxTiemNang } from "@/lib/ai/inbox-tiem-nang";

export const maxDuration = 1200;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const ketQua = await dayCacDotPhanTich();
  const kichBan = await dayCacDotKichBan();
  // 01/12/2026: agent sản phẩm (nghiên cứu SP + kiến thức tư vấn → kịch bản sale), lib/ai/agent-san-pham.ts.
  const agent = await dayAgentSanPham();
  // 03/12/2026: SIMI đọc inbox tìm khách có khả năng ra đơn + nhắc người phụ trách, lib/ai/inbox-tiem-nang.ts.
  const inbox = await dayInboxTiemNang().catch((e) => ({ loi: e instanceof Error ? e.message.slice(0, 200) : String(e) }));
  return NextResponse.json({ ok: true, ketQua, kichBan, agent, inbox });
}
