// SIMI (09/11/2026) — xem lib/ai/hoi-ai.ts. Chỉ người trong danh sách + admin. AI lỗi hoặc hết credit thì tự tìm trong kho.
import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api";
import { DichVuHinhLoi } from "@/lib/ai/anh-san-pham";
import { cauHinhHoiAi, duocHoiAi, traLoiSimi, type LuotHoi } from "@/lib/ai/hoi-ai";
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

  try {
    const kq = await traLoiSimi({
      user,
      projectId: project.id,
      tenJob: project.name,
      cauHoi,
      anh,
      lichSu: docLichSu(body?.lichSu),
      model: ch.model,
      truoc: typeof body?.truoc === "string" ? body.truoc.slice(0, 300) : undefined,
    });
    return NextResponse.json({ ok: true, ...kq });
  } catch (e) {
    if (e instanceof DichVuHinhLoi) {
      console.error("simi so hình lỗi:", e.message);
      return jsonError(503, "so_hinh_loi", "Chức năng so ảnh đang bận. Hãy nhập tên hoặc mã sản phẩm.");
    }
    console.error("simi error:", e);
    return jsonError(502, "simi_loi", "SIMI đang lỗi, thử lại sau ít phút.");
  }
}
