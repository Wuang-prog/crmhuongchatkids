// BẮT ĐẦU NỐI FACEBOOK — đưa người dùng sang trang đăng nhập của Facebook.
//
// Mỗi người tự đăng nhập tài khoản CỦA HỌ và tự chọn page họ có quyền. Hệ thống không
// dùng token cá nhân của chủ để thay mặt cả công ty.
import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/api";
import { getProjectRole } from "@/lib/scope";
import { fbDaCauHinh, taoState, urlDangNhap } from "@/lib/fb-oauth";

/** Dựng từ APP_URL — `req.url` sau proxy là localhost:3003, đá người dùng ra trang chết. */
function veKenh(loi: string): string {
  const goc = (process.env.APP_URL || "https://crm.huongchatkids.com").replace(/\/$/, "");
  return `${goc}/settings/channels?loi=${encodeURIComponent(loi)}`;
}

export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "sale", "resale");
  if (error) return error;

  const projectId = Number(req.nextUrl.searchParams.get("project"));
  if (!Number.isInteger(projectId)) {
    return NextResponse.redirect(veKenh("thieu_job"));
  }

  // Mọi thành viên của job đều tự nối được page của mình — mỗi sale login via riêng,
  // chọn page họ có. (Trước đây chỉ admin/QL; chủ muốn từng sale tự nối.)
  const vaiTro = await getProjectRole(user, projectId);
  if (!vaiTro) {
    return NextResponse.redirect(veKenh("khong_du_quyen"));
  }

  if (!fbDaCauHinh()) {
    // Nói thẳng là chưa cấu hình, thay vì đẩy sang Facebook rồi lỗi khó hiểu.
    return NextResponse.redirect(veKenh("chua_cau_hinh_ung_dung"));
  }

  return NextResponse.redirect(urlDangNhap(taoState(projectId, user.id)));
}
