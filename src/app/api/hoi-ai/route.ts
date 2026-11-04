// HỎI AI (05/11/2026) — xem lib/ai/hoi-ai.ts. Chỉ người trong danh sách thử nghiệm + admin; giới hạn số câu mỗi ngày.
import Anthropic from "@anthropic-ai/sdk";
import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { ChuaCoKeyAi } from "@/lib/ai/claude";
import { cauHinhHoiAi, duocHoiAi, GIOI_HAN_NGAY, soCauHomNay, traLoiHoiAi, type LuotHoi } from "@/lib/ai/hoi-ai";
import { loiAnh } from "@/lib/ai/hoi-ai-thuan";
import { getSelectedProject } from "@/lib/scope";

const CAU_HOI_TOI_DA = 1000;

function docLichSu(v: unknown): LuotHoi[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(-4)
    .filter((x) => typeof x?.hoi === "string" && typeof x?.dap === "string" && x.hoi.trim() && x.dap.trim())
    .map((x) => ({ hoi: x.hoi.slice(0, CAU_HOI_TOI_DA), dap: x.dap.slice(0, 3000) }));
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const ch = await cauHinhHoiAi();
  if (!duocHoiAi(user, ch.nguoi)) return jsonError(403, "khong_du_quyen", "Tài khoản chưa được mở SIMI AI.");

  const body = await req.json().catch(() => null);
  const cauHoi = typeof body?.cauHoi === "string" ? body.cauHoi.trim() : "";
  const anh = body?.anh == null ? undefined : body.anh;
  if (anh !== undefined) {
    const loi = loiAnh(anh);
    if (loi) return jsonError(400, "anh_loi", loi);
  }
  if (!cauHoi && !anh) return jsonError(400, "thieu_cau_hoi", "Hãy nhập câu hỏi hoặc gửi ảnh.");
  if (cauHoi.length > CAU_HOI_TOI_DA) return jsonError(400, "cau_hoi_dai", "Câu hỏi quá dài, hãy viết ngắn hơn.");

  const { project } = await getSelectedProject(user);
  if (!project) return jsonError(400, "chua_co_job", "Tài khoản chưa thuộc job nào.");
  if ((await soCauHomNay(user.id)) >= GIOI_HAN_NGAY) {
    return jsonError(429, "het_luot", `Hôm nay đã dùng hết ${GIOI_HAN_NGAY} câu hỏi, mai dùng tiếp nhé.`);
  }

  try {
    const kq = await traLoiHoiAi({
      user,
      projectId: project.id,
      tenJob: project.name,
      cauHoi,
      anh,
      lichSu: docLichSu(body?.lichSu),
      model: ch.model,
    });
    return NextResponse.json({ ok: true, ...kq });
  } catch (e) {
    if (e instanceof ChuaCoKeyAi) return jsonError(503, "chua_co_key_ai", "SIMI AI chưa được cài khoá API. Báo admin giúp.");
    if (e instanceof Anthropic.RateLimitError) return jsonError(429, "ai_ban", "SIMI AI đang quá tải, thử lại sau ít phút.");
    if (e instanceof Anthropic.AuthenticationError) return jsonError(503, "key_loi", "Khoá API không còn dùng được. Báo admin giúp.");
    console.error("hoi-ai error:", e);
    return jsonError(502, "ai_loi", "SIMI AI đang lỗi, thử lại sau ít phút.");
  }
}
