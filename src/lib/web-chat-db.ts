import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { PhienWeb, TinWeb } from "@/lib/web-chat-thuan";

// CHAT WEBSITE — LƯU BẢN SAO trong CRM (28/10/2026, migration 0087). Web giữ bản gốc. Tin trùng (cùng
// `ma`, webhook + gọi bù) bỏ qua. Phiên có SĐT → gắn hồ sơ khách cùng 9 số cuối trong job web.

const sdt9 = (s: string) => s.replace(/\D/g, "").slice(-9);

/** Ghi / cập nhật phiên. `giuChuaDoc` = giữ số chưa đọc của CRM (webhook tự cộng). */
export async function luuPhien(projectId: number, p: Partial<PhienWeb> & { phien: string }): Promise<void> {
  await db.execute(sql`
    insert into web_chat_phien (phien, project_id, ten, sdt, trang, so_tin, chua_doc, tin_cuoi, tin_cuoi_tu, tin_cuoi_luc, updated_at)
    values (${p.phien}, ${projectId}, ${p.ten || null}, ${p.sdt || null}, ${p.trang || null}, ${p.soTin ?? 0}, ${p.chuaDoc ?? 0},
            ${p.cuoi ?? null}, ${p.cuoiTu ?? null}, ${p.luc ? p.luc.toISOString() : null}, now())
    on conflict (phien) do update set
      ten = coalesce(nullif(excluded.ten, ''), web_chat_phien.ten),
      sdt = coalesce(nullif(excluded.sdt, ''), web_chat_phien.sdt),
      trang = coalesce(nullif(excluded.trang, ''), web_chat_phien.trang),
      so_tin = greatest(excluded.so_tin, web_chat_phien.so_tin),
      chua_doc = ${p.chuaDoc == null ? sql`web_chat_phien.chua_doc` : sql`excluded.chua_doc`},
      tin_cuoi = case when excluded.tin_cuoi_luc >= coalesce(web_chat_phien.tin_cuoi_luc, 'epoch') then excluded.tin_cuoi else web_chat_phien.tin_cuoi end,
      tin_cuoi_tu = case when excluded.tin_cuoi_luc >= coalesce(web_chat_phien.tin_cuoi_luc, 'epoch') then excluded.tin_cuoi_tu else web_chat_phien.tin_cuoi_tu end,
      tin_cuoi_luc = greatest(excluded.tin_cuoi_luc, web_chat_phien.tin_cuoi_luc),
      updated_at = now()`);
  if (p.sdt) await noiKhach(projectId, p.phien, p.sdt);
}

/** Gắn phiên vào hồ sơ khách mới nhất cùng SĐT (9 số cuối) trong job web. */
async function noiKhach(projectId: number, phien: string, sdt: string): Promise<void> {
  const s = sdt9(sdt);
  if (s.length !== 9) return;
  await db.execute(sql`
    update web_chat_phien set lead_id = (
      select l.id from leads l where l.project_id = ${projectId}
        and right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) = ${s}
      order by l.created_at desc limit 1)
    where phien = ${phien} and lead_id is null`);
}

/** Ghi tin (bỏ trùng theo mã). Trả số tin MỚI thật sự ghi được. */
export async function luuTin(phien: string, ds: TinWeb[]): Promise<number> {
  if (!ds.length) return 0;
  const r = await db.execute(sql`
    insert into web_chat_tin (ma, phien, luc, tu, noi_dung, nv, dk)
    values ${sql.join(
      ds.map((t) => sql`(${t.ma}, ${phien}, ${t.luc.toISOString()}::timestamptz, ${t.tu}, ${t.noiDung}, ${t.nv}, ${t.dk ? JSON.stringify(t.dk) : null}::jsonb)`),
      sql`, `,
    )}
    on conflict (ma) do nothing`);
  return r.rowCount ?? 0;
}

export type DongPhien = {
  phien: string;
  ten: string | null;
  sdt: string | null;
  trang: string | null;
  soTin: number;
  chuaDoc: number;
  tinCuoi: string | null;
  tinCuoiTu: string | null;
  tinCuoiLuc: string | null;
  leadId: number | null;
  tenKhach: string | null;
};

export async function dsPhienDb(projectId: number, q = ""): Promise<DongPhien[]> {
  const tim = q.trim().length >= 2 ? sql`and (p.ten ilike ${`%${q.trim()}%`} or p.sdt ilike ${`%${q.trim()}%`} or p.tin_cuoi ilike ${`%${q.trim()}%`})` : sql``;
  const r = await db.execute<{
    phien: string; ten: string | null; sdt: string | null; trang: string | null; so_tin: number; chua_doc: number;
    tin_cuoi: string | null; tin_cuoi_tu: string | null; tin_cuoi_luc: string | null; lead_id: number | null; ten_khach: string | null;
  }>(sql`
    select p.*, l.name as ten_khach from web_chat_phien p left join leads l on l.id = p.lead_id
    where p.project_id = ${projectId} ${tim}
    order by p.tin_cuoi_luc desc nulls last limit 200`);
  return r.rows.map((x) => ({
    phien: x.phien,
    ten: x.ten,
    sdt: x.sdt,
    trang: x.trang,
    soTin: Number(x.so_tin) || 0,
    chuaDoc: Number(x.chua_doc) || 0,
    tinCuoi: x.tin_cuoi,
    tinCuoiTu: x.tin_cuoi_tu,
    tinCuoiLuc: x.tin_cuoi_luc ? new Date(x.tin_cuoi_luc).toISOString() : null,
    leadId: x.lead_id == null ? null : Number(x.lead_id),
    tenKhach: x.ten_khach,
  }));
}

export type DongTin = { ma: string; luc: string; tu: string; noiDung: string; nv: string | null; dk: Record<string, unknown> | null };

export async function tinCuaPhien(phien: string, sauMs = 0): Promise<DongTin[]> {
  const r = await db.execute<{ ma: string; luc: string; tu: string; noi_dung: string; nv: string | null; dk: Record<string, unknown> | null }>(sql`
    select ma, luc, tu, noi_dung, nv, dk from web_chat_tin
    where phien = ${phien} ${sauMs ? sql`and luc > ${new Date(sauMs).toISOString()}::timestamptz` : sql``}
    order by luc, created_at limit 1000`);
  return r.rows.map((x) => ({ ma: x.ma, luc: new Date(x.luc).toISOString(), tu: x.tu, noiDung: x.noi_dung, nv: x.nv, dk: x.dk }));
}

export async function phienCuaJob(projectId: number, phien: string): Promise<{ phien: string; ten: string | null; sdt: string | null; leadId: number | null } | null> {
  const r = await db.execute<{ phien: string; ten: string | null; sdt: string | null; lead_id: number | null }>(sql`
    select phien, ten, sdt, lead_id from web_chat_phien where phien = ${phien} and project_id = ${projectId}`);
  const x = r.rows[0];
  return x ? { phien: x.phien, ten: x.ten, sdt: x.sdt, leadId: x.lead_id == null ? null : Number(x.lead_id) } : null;
}

export async function danhDauDaDoc(phien: string): Promise<void> {
  await db.execute(sql`update web_chat_phien set chua_doc = 0 where phien = ${phien}`);
}

/** Tổng số cuộc chat còn tin chưa đọc (số đỏ trên menu). */
export async function demChuaDocWeb(projectId: number): Promise<number> {
  const r = await db.execute<{ n: number }>(sql`select count(*)::int as n from web_chat_phien where project_id = ${projectId} and chua_doc > 0`);
  return Number(r.rows[0]?.n ?? 0);
}

/** Cộng số tin chưa đọc + số tin, cập nhật tin cuối (webhook). */
export async function capNhatSauTin(phien: string, tinMoiKhach: number, tongMoi: number, cuoi: { noiDung: string; tu: string; luc: Date } | null): Promise<void> {
  await db.execute(sql`
    update web_chat_phien set
      chua_doc = chua_doc + ${tinMoiKhach},
      so_tin = so_tin + ${tongMoi},
      tin_cuoi = case when ${cuoi ? cuoi.luc.toISOString() : null}::timestamptz >= coalesce(tin_cuoi_luc, 'epoch') then coalesce(${cuoi?.noiDung ?? null}, tin_cuoi) else tin_cuoi end,
      tin_cuoi_tu = case when ${cuoi ? cuoi.luc.toISOString() : null}::timestamptz >= coalesce(tin_cuoi_luc, 'epoch') then coalesce(${cuoi?.tu ?? null}, tin_cuoi_tu) else tin_cuoi_tu end,
      tin_cuoi_luc = greatest(tin_cuoi_luc, ${cuoi ? cuoi.luc.toISOString() : null}::timestamptz),
      updated_at = now()
    where phien = ${phien}`);
}

/** Người nhận báo tin chat web: admin + QL / CSKH / Sale page của job web. */
export async function nguoiNhanChatWeb(projectId: number): Promise<number[]> {
  const r = await db.execute<{ id: number }>(sql`
    select u.id from users u where u.active and (u.role = 'admin' or exists (
      select 1 from project_members pm where pm.user_id = u.id and pm.project_id = ${projectId} and pm.role in ('ql', 'cskh', 'sale_page')))`);
  return r.rows.map((x) => Number(x.id));
}
