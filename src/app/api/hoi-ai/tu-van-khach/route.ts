// SIMI TƯ VẤN KHÁCH NÀY (agent giai đoạn 2, 01/12/2026) — xem lib/ai/tu-van-khach.ts.
// Quyền: được dùng SIMI AI + khách thuộc job đang chọn + người hỏi XEM ĐƯỢC khách ở hồ sơ (canViewLead —
// như /khach-hang/[id] không ở chế độ chỉ đọc). Tra cứu khách người khác thì không tư vấn.
import { NextRequest, NextResponse } from "next/server";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { ChuaCoKeyAi, HetCreditAi } from "@/lib/ai/claude";
import { cauHinhHoiAi, duocHoiAi, GIOI_HAN_NGAY, soCauAiHomNay } from "@/lib/ai/hoi-ai";
import { docLeadTuVan, tuVanKhach } from "@/lib/ai/tu-van-khach";
import { canViewLead, getSelectedProject, laKhachNhanPage } from "@/lib/scope";
import { lamHopThu } from "@/lib/vai-tro";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const ch = await cauHinhHoiAi();
  if (!duocHoiAi(user, ch.nguoi)) return jsonError(403, "khong_du_quyen", "Tài khoản chưa được mở SIMI AI.");
  const body = await req.json().catch(() => null);
  const leadId = Number(body?.leadId);
  if (!Number.isInteger(leadId)) return jsonError(400, "thieu_ma_khach");

  const lead = await docLeadTuVan(leadId);
  if (!lead || lead.gopVao) return jsonError(404, "khong_thay_khach");
  const { project } = await getSelectedProject(user);
  if (!project || project.id !== lead.projectId) return jsonError(400, "khac_job", "Khách không thuộc job đang chọn.");
  const memberIds = user.role === "admin" ? [] : await getMemberProjectIds(user.id);
  const khachNhanPage = lamHopThu(user.role) && (await laKhachNhanPage(lead.id, lead.projectId));
  if (!canViewLead(user, { ...lead, khachNhanPage }, memberIds)) return jsonError(403, "forbidden", "Khách này không do bạn phụ trách.");

  if (!ch.coKey) return jsonError(503, "chua_co_key", "AI chưa được cài khoá.");
  if ((await soCauAiHomNay(user.id)) >= GIOI_HAN_NGAY) return jsonError(429, "het_luot", "Hôm nay bạn đã dùng hết lượt SIMI AI.");
  try {
    const kq = await tuVanKhach(user, lead);
    return NextResponse.json({ ok: true, ...kq });
  } catch (e) {
    if (e instanceof HetCreditAi) return jsonError(503, "het_credit", "AI đang tạm tắt do hết credit.");
    if (e instanceof ChuaCoKeyAi) return jsonError(503, "chua_co_key", "AI chưa được cài khoá.");
    console.error("simi tư vấn khách lỗi:", e instanceof Error ? e.message.slice(0, 300) : e);
    return jsonError(502, "simi_loi", "SIMI đang lỗi, thử lại sau ít phút.");
  }
}
