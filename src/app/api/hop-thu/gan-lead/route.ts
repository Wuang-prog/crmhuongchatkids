// GÁN hội thoại vào một LEAD theo số điện thoại — để "kết nối lên đơn".
//
// 15/09/2026 (sếp: hộp thư "thiếu phần lên đơn hàng"): số chưa có trong job thì TẠO
// hồ sơ khách ngay tại đây (tên lấy từ hội thoại, nguồn "Từ hộp thư", về tay người
// đang trả lời) rồi nối — sale không phải rời hộp thư sang màn Lead để nhập tay. Trả
// `moi: true` để màn hình đưa thẳng sang trang khách chốt + lên đơn Nhanh.
import { NextRequest, NextResponse, after } from "next/server";
import { banLeadInbox } from "@/lib/capi-inbox";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { conversations, leadActivities, leads } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api";
import { vaoHoiThoai, vaoHopThuNaoDo } from "@/lib/quyen-zalo-oa";
import { getProjectRole } from "@/lib/scope";
import { taoLeadThuCong } from "@/app/(app)/leads/create-lead-action";
import { normalizePhone } from "@/lib/phone";
import { timHoSoChinh } from "@/lib/mot-sdt";
import { sdtTrongChu } from "@/lib/sdt-trong-chu";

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
  // CHẶN NỐI NHẦM THEO TÊN (04/12/2026 — đơn 897375285: hai chị "Thu Thuỷ" khác người, nối theo gợi ý
  // tên → đơn khách Phú Thọ (0988339084) vào hồ sơ khách Mỹ Hào (0975613345)).
  if (leadIdChon && leadId) {
    const ly = await khacNguoi(ht, leadId);
    if (ly) return jsonError(409, ly);
  }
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

/**
 * Hội thoại và hồ sơ là HAI NGƯỜI khác nhau? Trả câu báo cho người bấm, null = không thấy dấu hiệu.
 *  1. Hồ sơ đã nối hội thoại khác CÙNG PAGE với tài khoản Facebook/Zalo khác.
 *  2. Hồ sơ tạo từ hộp thư (source_meta.psid) của tài khoản khác trên cùng page.
 *  3. Khách nhắn SĐT trong hội thoại mà không số nào trùng SĐT hồ sơ.
 */
async function khacNguoi(
  ht: { id: number; channelAccountId: number; externalId: string; khachExternalId: string | null },
  leadId: number,
): Promise<string | null> {
  const hs = await db.execute<{ phone: string; psid: string | null; page_id: string | null }>(sql`
    select phone, source_meta->>'psid' as psid, source_meta->>'page_id' as page_id from leads where id = ${leadId}`);
  const l = hs.rows[0];
  if (!l) return null;
  const tk = ht.khachExternalId;
  if (tk) {
    const khac = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from conversations
      where lead_id = ${leadId} and id <> ${ht.id} and channel_account_id = ${ht.channelAccountId}
        and khach_external_id is not null and khach_external_id <> ${tk}`);
    const pageHt = ht.externalId.split("_")[0];
    if (Number(khac.rows[0]?.n) > 0 || (l.psid && l.psid !== tk && l.page_id === pageHt)) {
      return "Hồ sơ này là của một tài khoản khác chỉ trùng tên — không phải khách đang nhắn. Hỏi SĐT khách rồi nối theo số.";
    }
  }
  const duoi = l.phone.replace(/\D/g, "").slice(-9);
  const tin = await db.execute<{ noi_dung: string }>(sql`
    select noi_dung from conversation_messages
    where conversation_id = ${ht.id} and tu_khach and noi_dung ~ '[0-9]{3}'
    order by gui_luc desc limit 200`);
  const so = [...new Set(tin.rows.flatMap((t) => sdtTrongChu(t.noi_dung ?? "")))];
  if (duoi.length === 9 && so.length > 0 && !so.includes(duoi)) {
    return `Khách để lại SĐT 0${so[0]} trong tin nhắn, khác SĐT hồ sơ — không phải cùng khách. Nối theo SĐT 0${so[0]}.`;
  }
  return null;
}
