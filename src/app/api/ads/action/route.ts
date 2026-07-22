import { NextRequest, NextResponse } from "next/server";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { executeAdAction } from "@/lib/ads-action";

// GHI META (bật/tắt/scale ad có sẵn) — admin/ql bấm tay. Guard 1 (auth admin/ql + membership)
// + validate input ở ĐÂY; guard 2-5 (ads_management · prefix HCMAB/KBHC · scale clamp ·
// admin_audit) trong executeAdAction (dùng CHUNG với agent GĐ2 → parity guard tuyệt đối).
// KHÔNG tạo campaign/adset/creative. Từng ad 1.

// map mã lỗi lõi → HTTP status (giữ nguyên semantics route cũ).
const ERR_STATUS: Record<string, number> = {
  invalid_ad_id: 400,
  ads_not_configured: 400,
  adset_no_daily_budget: 400,
  token_decrypt_failed: 500,
  no_ads_management: 403,
  ad_not_in_shop_campaign: 403,
  meta_fetch_failed: 502,
  meta_write_failed: 502,
};

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql");
  if (error) return error;

  const body = (await req.json().catch(() => null)) as {
    projectId?: number;
    adId?: string;
    action?: string;
    factor?: number;
  } | null;
  const projectId = Number(body?.projectId);
  const adId = String(body?.adId ?? "").trim();
  const action = String(body?.action ?? "");
  const factorRaw = Number(body?.factor);
  if (!Number.isInteger(projectId)) return jsonError(400, "project_required");
  if (!/^\d{5,}$/.test(adId)) return jsonError(400, "invalid_ad_id");
  if (!["pause", "activate", "scale"].includes(action))
    return jsonError(400, "invalid_action");

  // (1) ql: chỉ project mình là member (admin toàn quyền).
  if (user.role === "ql") {
    const memberIds = await getMemberProjectIds(user.id);
    if (!memberIds.includes(projectId)) return jsonError(403, "not_member");
  }

  const res = await executeAdAction({
    projectId,
    adId,
    action: action as "pause" | "activate" | "scale",
    factor: factorRaw,
    actorUserId: user.id, // admin tay
  });
  if (!res.ok) return jsonError(ERR_STATUS[res.error] ?? 502, res.error);

  return NextResponse.json({
    ok: true,
    action: res.action,
    before: res.before,
    after: res.after,
    adName: res.adName,
  });
}
