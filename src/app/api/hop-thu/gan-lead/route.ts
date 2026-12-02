// GÁN hội thoại vào một LEAD theo số điện thoại — để "kết nối lên đơn".
//
// 15/09/2026 (sếp: hộp thư "thiếu phần lên đơn hàng"): số chưa có trong job thì TẠO
// hồ sơ khách ngay tại đây (tên lấy từ hội thoại, nguồn "Từ hộp thư", về tay người
// đang trả lời) rồi nối — sale không phải rời hộp thư sang màn Lead để nhập tay. Trả
// `moi: true` để màn hình đưa thẳng sang trang khách chốt + lên đơn Nhanh.
import { NextRequest, NextResponse, after } from "next/server";
import { banLeadInbox } from "@/lib/capi-inbox";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { conversations, leadActivities, leads } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { vaoHoiThoai, vaoHopThuNaoDo } from "@/lib/quyen-zalo-oa";
import { getProjectRole } from "@/lib/scope";
import { taoLeadThuCong } from "@/app/(app)/leads/create-lead-action";
import { normalizePhone } from "@/lib/phone";
import { timHoSoChinh } from "@/lib/mot-sdt";

export async function POST(req: NextRequest) {
  const { user, error } = await requireApiUser("admin", "ql", "resale", "cskh", "sale_page", "marketing", "sale");
  if (error) return error;
  // Đội TLsale (Telesale + resale không khai nguồn CSKH) không vào hộp thư page (28/09/2026).
  if (!(await vaoHopThuNaoDo(user))) return jsonError(403, "khong_du_quyen");

  const body = await req.json().catch(() => null);
  const conversationId = Number(body?.conversationId);
  const phone = normalizePhone(
    typeof body?.phone === "string" ? body.phone : "",
  );
  // 18/09/2026 — NỐI THEO ID LEAD (gợi ý trùng tên ở panel khách, người dùng bấm xác
  // nhận). Có leadId thì không cần SĐT; vẫn kiểm lead thuộc ĐÚNG job của hội thoại.
  const leadIdChon = Number.isInteger(Number(body?.leadId))
    ? Number(body.leadId)
    : null;
  if (!Number.isInteger(conversationId) || (!leadIdChon && phone.length < 9)) {
    return jsonError(400, "thieu_du_lieu");
  }

  // Hội thoại Zalo OA → quyền Zalo OA; page → quyền hộp thư (lib/quyen-zalo-oa.ts).
  if (!(await vaoHoiThoai(user, conversationId))) return jsonError(403, "khong_du_quyen");
  const ht = await db.query.conversations.findFirst({
    where: eq(conversations.id, conversationId),
  });
  if (!ht) return jsonError(404, "khong_thay");
  const vaiTro = await getProjectRole(user, ht.projectId);
  if (!vaiTro) return jsonError(403, "khong_du_quyen");

  // Một SĐT một hồ sơ (lib/mot-sdt.ts): khớp 9 số cuối, hồ sơ phụ thì về hồ sơ chính.
  const lead = leadIdChon
    ? await db.query.leads.findFirst({
        where: and(eq(leads.projectId, ht.projectId), eq(leads.id, leadIdChon)),
        columns: { id: true, gopVao: true },
      })
    : await timHoSoChinh(db, ht.projectId, phone);
  if (leadIdChon && !lead) return jsonError(404, "khong_thay");
  let leadId = lead ? ("gopVao" in lead && lead.gopVao ? lead.gopVao : lead.id) : null;
  let moi = false;
  if (!leadId) {
    const kq = await taoLeadThuCong({
      projectId: ht.projectId,
      name: ht.khachTen?.trim() || "Khách hộp thư",
      phone,
      nguon: "inbox",
      note: `Tạo từ hộp thư · ${ht.khachTen ?? "khách"}`,
    });
    if (!kq.ok) return jsonError(400, kq.error);
    leadId = kq.leadId;
    moi = true;
  }

  await db
    .update(conversations)
    .set({ leadId })
    .where(eq(conversations.id, conversationId));
  // Nối theo gợi ý tên là quyết định của NGƯỜI — ghi nhật ký lead để truy được ai nối.
  if (leadIdChon) {
    await db.insert(leadActivities).values({
      leadId,
      userId: user.id,
      type: "note",
      content: `Nối hội thoại "${ht.khachTen ?? "khách"}" (#${conversationId}) vào hồ sơ này theo gợi ý trùng tên.`,
    });
  }
  // Khách inbox đã có SĐT + hồ sơ → báo "Lead" kèm PSID cho Meta (sau khi trả lời).
  after(() => banLeadInbox(conversationId).catch(() => undefined));
  return NextResponse.json({ ok: true, leadId, moi });
}
