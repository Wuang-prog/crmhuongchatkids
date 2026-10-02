import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { getMemberProjectIds, jsonError, requireApiUser } from "@/lib/api";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { dsTaiKhoanNhan } from "@/lib/tai-khoan-nhan-nhanh";

/**
 * TÀI KHOẢN NHẬN TIỀN CỌC / CK của cửa hàng Nhanh mà khách `?lead=` thuộc về (02/10/2026)
 * — cho ô chọn trong hộp lên đơn. Chỉ tên + id tài khoản kế toán (không số dư). Thành
 * viên job mới xem được.
 */
export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser();
  if (error) return error;
  const leadId = Number(req.nextUrl.searchParams.get("lead"));
  if (!Number.isInteger(leadId) || leadId <= 0) return jsonError(400, "lead_required");
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId), columns: { projectId: true } });
  if (!lead) return jsonError(404, "lead_not_found");
  if (user.role !== "admin" && !(await getMemberProjectIds(user.id)).includes(lead.projectId)) {
    return jsonError(403, "not_member_of_project");
  }
  const cfg = await layCauHinhNhanh(lead.projectId);
  if (!cfg) return jsonError(400, "nhanh_chua_cau_hinh", "Job này chưa cắm tài khoản Nhanh.vn.");
  const kq = await dsTaiKhoanNhan(cfg);
  if (!kq.ok) return jsonError(502, "nhanh_loi", kq.loi);
  return NextResponse.json({ ok: true, taiKhoan: kq.ds }, { headers: { "Cache-Control": "private, max-age=600" } });
}
