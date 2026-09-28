import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { getSelectedProject } from "@/lib/scope";
import { hideWholesaleCond } from "@/lib/wholesale";
import { MAX_ASSIGN_BATCH, splitImportCode } from "@/lib/resale-queue";
import { xemToanBoDon } from "@/lib/pham-vi-don";

/**
 * KHÁCH ĐANG CHĂM CỦA MỘT RESALE — cho panel "Đảo số chăm sóc" (mục 17) nạp THEO YÊU CẦU
 * khi QL chọn người nguồn, thay vì phụ thuộc mẫu 300-gần-nhất của cả job (khiến nhân viên
 * có khách gán từ lâu hiện "chưa giữ khách nào" dù đang giữ hàng chục khách).
 *
 * GET /api/leads/by-resale?userId=<id> → { ok, leads: [{id,name,phone,realValue}] }
 * Lọc y hệt trang resale: đúng project đang chọn, trạng thái chot/len_don, ẩn khách sỉ.
 * Cap MAX_ASSIGN_BATCH (200) vì một lệnh đảo tối đa 200 — hiện quá số đó là vô ích.
 */
export async function GET(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql");
  if (error) return error;

  const raw = req.nextUrl.searchParams.get("userId");
  const userId = Number(raw);
  if (!raw || !Number.isInteger(userId) || userId <= 0) {
    return jsonError(400, "userId_required");
  }

  // Project theo cookie chọn job — CÙNG nguồn với trang resale, nên QL chỉ đảo trong job
  // mình đang mở (getSelectedProject chỉ trả job người này được vào).
  const { project } = await getSelectedProject(user);
  if (!project) return jsonError(400, "no_project");

  const conds = [
    eq(leads.projectId, project.id),
    // Không lọc trạng thái — xem chú thích careScope trong /my. Số QL giao tay cho
    // CSKH (chưa chốt) cũng phải đảo được sang người khác, không thì kẹt vĩnh viễn.
    eq(leads.resaleUserId, userId),
    ...(hideWholesaleCond(user) ? [hideWholesaleCond(user)!] : []),
  ];

  const rows = await db
    .select({
      id: leads.id,
      name: leads.name,
      phone: leads.phone,
      realValue: leads.realValue,
      value: leads.value,
    })
    .from(leads)
    .where(and(...conds))
    // Giá trị cao lên trước để khi chạm trần 200, khách "nặng ký" vẫn nằm trong tầm chọn.
    // Admin: giá trị cao lên trước. Người khác (QL chia data) không được biết giá trị đơn
    // của khách người khác → không sắp theo tiền, không trả tiền (28/09/2026).
    .orderBy(
      ...(xemToanBoDon(user)
        ? [desc(sql`coalesce(${leads.realValue}, ${leads.value}, 0)`), desc(leads.id)]
        : [desc(leads.id)]),
    )
    .limit(MAX_ASSIGN_BATCH);

  return NextResponse.json({
    ok: true,
    leads: rows.map((l) => ({
      id: l.id,
      name: splitImportCode(l.name).name,
      phone: l.phone,
      realValue: xemToanBoDon(user) ? (l.realValue ?? l.value) : null,
    })),
  });
}
