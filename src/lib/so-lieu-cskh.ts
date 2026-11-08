import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import type { Ky } from "@/lib/ky-loc";
import { dauNgayVn } from "@/lib/viec-hom-nay";
import { MOC_CHAM } from "@/lib/viec-cham";

// ════════════════════════════════════════════════════════════════════════════
// DASHBOARD CSKH (02/10/2026 — chủ: "Đối với tài khoản CSKH: doanh thu theo ngày/tháng/năm,
// nhận bao nhiêu data, chăm sóc được bao nhiêu data, bao nhiêu data chưa chăm, số đơn, sản
// phẩm bán tốt nhất"). "Data" của CSKH = khách được GIAO CHĂM (`leads.resale_user_id`).
//   · Nhận trong kỳ  = khách đang giao cho người đó có `resale_assigned_at` trong kỳ.
//   · Đã chăm (kỳ)   = khách người đó có ghi nhận chăm trong kỳ: gọi / ghi chú / chăm sóc /
//                      tái mua / lên đơn (nhật ký), đánh dấu xong một việc chăm, hoặc PAGE
//                      đã nhắn cho khách (tin gửi đi trong hộp thư — CSKH trả lời trên
//                      Pancake nên CRM không biết ai gõ; tính cho người đang giữ khách).
//   · Chưa chăm      = khách ĐANG GIỮ mà người đó CHƯA chăm lần nào kể từ khi được giao.
// Doanh thu / đơn / sản phẩm: cùng nguồn tab Sale & CSKH (lib/doanh-thu-team.ts).
// ════════════════════════════════════════════════════════════════════════════

const LOAI_CHAM = sql.raw(`('goi', 'note', 'cham_soc', 'tai_mua', 'len_don')`);

export type KhachChuaCham = { id: number; ten: string; sdt: string; giaoLuc: string | null };

export type SoLieuCskh = {
  dangGiu: number;
  nhanTrongKy: number;
  daChamTrongKy: number;
  chuaCham: number;
  dsChuaCham: KhachChuaCham[];
  viecHomNay: number;
  viecQuaHan: number;
};

export async function soLieuCskh(
  projectId: number,
  userId: number,
  ky: Pick<Ky, "from" | "to">,
  user: Pick<User, "role">,
): Promise<SoLieuCskh> {
  const anSi = user.role === "admin" ? sql`` : sql`and l.wholesale = false`;
  const giu = sql`l.project_id = ${projectId} and l.resale_user_id = ${userId} and l.status <> 'bo' and l.an_luc is null and l.gop_vao is null and l.kho_loai_luc is null ${anSi}`;
  // Đã chăm kể từ lúc được giao (không có mốc giao → tính mọi lúc).
  const daChamTuKhiGiao = sql`(
    exists (select 1 from lead_activities a where a.lead_id = l.id and a.user_id = ${userId}
              and a.type in ${LOAI_CHAM} and a.created_at >= coalesce(l.resale_assigned_at, '-infinity'::timestamptz))
    or exists (select 1 from care_tasks t where t.lead_id = l.id and t.done_by = ${userId}
              and t.done_at >= coalesce(l.resale_assigned_at, '-infinity'::timestamptz))
    or exists (select 1 from conversations c join conversation_messages m on m.conversation_id = c.id
              where c.lead_id = l.id and m.tu_khach = false
                and m.gui_luc >= coalesce(l.resale_assigned_at, '-infinity'::timestamptz)))`;
  const dau = dauNgayVn();
  const cuoi = new Date(dau.getTime() + 86_400_000);
  const moc = sql.join(MOC_CHAM.map((m) => sql`${m}`), sql`, `);

  const [tong, daCham, ds, viec] = await Promise.all([
    db.execute<{ giu: number; nhan: number; chua: number }>(sql`
      select count(*)::int as giu,
             count(*) filter (where l.resale_assigned_at >= ${ky.from} and l.resale_assigned_at <= ${ky.to})::int as nhan,
             count(*) filter (where not ${daChamTuKhiGiao})::int as chua
      from leads l where ${giu}`),
    db.execute<{ n: number }>(sql`
      select count(distinct x.lead_id)::int as n from (
        select a.lead_id from lead_activities a join leads l on l.id = a.lead_id
        where l.project_id = ${projectId} and a.user_id = ${userId} and a.type in ${LOAI_CHAM}
          and a.created_at >= ${ky.from} and a.created_at <= ${ky.to} ${anSi}
        union
        select t.lead_id from care_tasks t join leads l on l.id = t.lead_id
        where t.project_id = ${projectId} and t.done_by = ${userId}
          and t.done_at >= ${ky.from} and t.done_at <= ${ky.to} ${anSi}
        union
        select l.id from leads l join conversations c on c.lead_id = l.id
        join conversation_messages m on m.conversation_id = c.id
        where l.project_id = ${projectId} and l.resale_user_id = ${userId} and m.tu_khach = false
          and m.gui_luc >= ${ky.from} and m.gui_luc <= ${ky.to} ${anSi}
      ) x`),
    db.execute<{ id: number; name: string; phone: string; giao: string | null }>(sql`
      select l.id, l.name, l.phone, l.resale_assigned_at as giao
      from leads l where ${giu} and not ${daChamTuKhiGiao}
      order by l.resale_assigned_at asc nulls first
      limit 30`),
    db.execute<{ hom_nay: number; qua_han: number }>(sql`
      select count(*) filter (where t.due_at >= ${dau} and t.due_at < ${cuoi})::int as hom_nay,
             count(*) filter (where t.due_at < ${dau})::int as qua_han
      from care_tasks t join leads l on l.id = t.lead_id
      where t.project_id = ${projectId} and l.resale_user_id = ${userId}
        and t.status in ('cho', 'da_lien_he') and t.moc in (${moc})
        and l.wholesale = false and l.status <> 'bo'`),
  ]);
  const t = tong.rows[0];
  return {
    dangGiu: Number(t?.giu ?? 0),
    nhanTrongKy: Number(t?.nhan ?? 0),
    daChamTrongKy: Number(daCham.rows[0]?.n ?? 0),
    chuaCham: Number(t?.chua ?? 0),
    dsChuaCham: ds.rows.map((r) => ({
      id: Number(r.id),
      ten: r.name,
      sdt: r.phone,
      giaoLuc: r.giao ? new Date(r.giao).toISOString() : null,
    })),
    viecHomNay: Number(viec.rows[0]?.hom_nay ?? 0),
    viecQuaHan: Number(viec.rows[0]?.qua_han ?? 0),
  };
}
