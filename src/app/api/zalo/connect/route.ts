// BẮT ĐẦU NỐI ZALO OA — đưa người dùng sang trang cấp quyền của Zalo.
//
// Cùng khuôn với /api/fb/connect: mỗi người tự đăng nhập tài khoản quản trị OA của họ,
// CRM chỉ giữ token của OA, không giữ mật khẩu.
import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { taoStateZalo, urlDangNhapZalo, zaloDaCauHinh } from "@/lib/zalo-oa";

/** Dựng từ APP_URL — `req.url` sau proxy là localhost:3003, đá người dùng ra trang chết. */
function veKenh(loi: string): string {
  const goc = (process.env.APP_URL || "https://crm.huongchatkids.com").replace(
    /\/$/,
    "",
  );
  return `${goc}/settings/channels?loi=${encodeURIComponent(loi)}`;
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale");
  if (error) return error;

  const projectId = Number(req.nextUrl.searchParams.get("project"));
  if (!Number.isInteger(projectId)) {
    return NextResponse.redirect(veKenh("thieu_job"));
  }
  const vaiTro = await getProjectRole(user, projectId);
  if (!vaiTro) return NextResponse.redirect(veKenh("khong_du_quyen"));

  if (!zaloDaCauHinh()) {
    return NextResponse.redirect(veKenh("chua_cau_hinh_zalo"));
  }
  return NextResponse.redirect(urlDangNhapZalo(taoStateZalo(projectId, user.id)));
}
