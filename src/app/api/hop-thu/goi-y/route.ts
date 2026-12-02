// GỢI Ý CÂU TRẢ LỜI BẰNG AI (28/09/2026) — xem lib/ai/goi-y-tra-loi.ts. Không tự gửi.
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { vaoHoiThoai, vaoHopThuNaoDo } from "@/lib/quyen-zalo-oa";
import { getProjectRole } from "@/lib/scope";
import { ChuaCoKeyAi } from "@/lib/ai/claude";
import { goiYTraLoi } from "@/lib/ai/goi-y-tra-loi";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "resale", "cskh", "sale_page", "marketing", "sale");
  if (error) return error;
  // Đội TLsale (Telesale + resale không khai nguồn CSKH) không vào hộp thư page (28/09/2026).
  if (!(await vaoHopThuNaoDo(user))) return jsonError(403, "khong_du_quyen");
  const body = await req.json().catch(() => null);
  const conversationId = Number(body?.conversationId);
  if (!Number.isInteger(conversationId)) return jsonError(400, "thieu_id");

  // Hội thoại Zalo OA → quyền Zalo OA; page → quyền hộp thư (lib/quyen-zalo-oa.ts).
  if (!(await vaoHoiThoai(user, conversationId))) return jsonError(403, "khong_du_quyen");
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
    columns: { projectId: true },
  });
  if (!ht) return jsonError(404, "khong_thay");
  if (!(await getProjectRole(user, ht.projectId))) return jsonError(403, "khong_du_quyen");

  try {
    const r = await goiYTraLoi(conversationId);
    if ("loi" in r) return jsonError(400, r.loi);
    return NextResponse.json({ ok: true, goiY: r.goiY });
  } catch (e) {
    if (e instanceof ChuaCoKeyAi) return jsonError(503, "chua_co_key_ai", e.message);
    console.error("goi-y error:", e);
    return jsonError(502, "ai_loi", "Trợ lý AI đang lỗi — thử lại sau ít phút.");
  }
}
