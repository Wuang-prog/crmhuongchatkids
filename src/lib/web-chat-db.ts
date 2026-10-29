import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { trangThaiDonChat, type PhienWeb, type TinWeb, type TrangThaiDonChat } from "@/lib/web-chat-thuan";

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

/**
 * GHI TIN NHÂN VIÊN CRM VỪA GỬI (30/10/2026, migration 0091) kèm NGƯỜI GỬI THẬT: `userId` + tên lúc gửi lấy từ
 * phiên đăng nhập ở máy chủ (chỗ gọi), không từ trình duyệt. Webhook `tin_nv` có thể về TRƯỚC (ghi tên shop,
 * không người gửi) → upsert đè người gửi lên đúng tin đó, không tạo tin thứ hai (khoá `ma`).
 */
export async function luuTinNhanVien(phien: string, t: TinWeb, userId: number, tenLucGui: string): Promise<void> {
  await db.execute(sql`
    insert into web_chat_tin (ma, phien, luc, tu, noi_dung, nv, dk, nv_user_id)
    values (${t.ma}, ${phien}, ${t.luc.toISOString()}::timestamptz, ${t.tu}, ${t.noiDung}, ${tenLucGui},
            ${t.dk ? JSON.stringify(t.dk) : null}::jsonb, ${userId})
    on conflict (ma) do update set nv = excluded.nv, nv_user_id = excluded.nv_user_id`);
}

// GOM THEO SĐT (28/10/2026, migration 0088): mỗi Ô CHAT = một `khoa` ('sdt:<9 số>' hoặc mã phiên khi chưa có
// SĐT). Danh sách: 1 dòng / khoa, phiên đại diện = phiên khách nhắn gần nhất (web trả lời vào phiên khách đang
// dùng gần nhất dù gọi bằng phiên nào). Tin của ô = tin MỌI phiên cùng khoa.
export type DongPhien = {
  khoa: string;
  /** Phiên khách nhắn gần nhất của ô — dùng gọi web (xem / trả lời). */
  phien: string;
  soPhien: number;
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
  /** Trạng thái đơn của khách (30/10/2026) — theo SĐT trong job, không theo tên. */
  don: TrangThaiDonChat;
};

export async function dsPhienDb(projectId: number, q = ""): Promise<DongPhien[]> {
  const t = q.trim();
  const tim =
    t.length >= 2
      ? sql`and exists (select 1 from web_chat_phien y where y.project_id = ${projectId} and y.khoa = m.khoa
             and (y.ten ilike ${`%${t}%`} or y.sdt ilike ${`%${t}%`} or y.tin_cuoi ilike ${`%${t}%`}))`
      : sql``;
  const r = await db.execute<{
    khoa: string; phien: string; so_phien: number; ten: string | null; sdt: string | null; trang: string | null; so_tin: number;
    chua_doc: number; tin_cuoi: string | null; tin_cuoi_tu: string | null; tin_cuoi_luc: string | null; lead_id: number | null; ten_khach: string | null;
    don_tong: number | null; don_hop_le: number | null; don_dang_xl: number | null;
  }>(sql`
    with m as (
      select distinct on (khoa) * from web_chat_phien where project_id = ${projectId}
      order by khoa, tin_cuoi_luc desc nulls last
    ), g as (
      select khoa, count(*)::int as so_phien, sum(so_tin)::int as so_tin, sum(chua_doc)::int as chua_doc, max(lead_id) as lead_id,
             (array_agg(ten order by tin_cuoi_luc desc nulls last) filter (where coalesce(ten, '') <> ''))[1] as ten,
             (array_agg(sdt order by tin_cuoi_luc desc nulls last) filter (where coalesce(sdt, '') <> ''))[1] as sdt
      from web_chat_phien where project_id = ${projectId} group by khoa
    )
    select m.khoa, m.phien, g.so_phien, coalesce(g.ten, m.ten) as ten, coalesce(g.sdt, m.sdt) as sdt, m.trang, g.so_tin, g.chua_doc,
           m.tin_cuoi, m.tin_cuoi_tu, m.tin_cuoi_luc, g.lead_id, l.name as ten_khach,
           d.tong as don_tong, d.hop_le as don_hop_le, d.dang_xl as don_dang_xl
    from m join g on g.khoa = m.khoa left join leads l on l.id = g.lead_id
    -- ĐƠN CỦA KHÁCH (30/10/2026): mọi hồ sơ cùng 9 số cuối SĐT trong job (biểu thức y hệt chỉ mục
    -- leads_project_sdt9_idx) — cùng phạm vi lịch sử mua (lib/lich-su-mua.ts). Ô chưa có SĐT: không đếm.
    left join lateral (
      select count(*)::int as tong,
             count(*) filter (where s.status not in ('huy', 'tra_hang'))::int as hop_le,
             count(*) filter (where s.status in ('cho_xac_nhan', 'da_xac_nhan', 'dang_giao'))::int as dang_xl
      from leads l2 join shipping_orders s on s.lead_id = l2.id
      where m.khoa like 'sdt:%' and l2.project_id = ${projectId}
        and right(regexp_replace(coalesce(l2.phone, ''), '[^0-9]', '', 'g'), 9) = substr(m.khoa, 5)
        and s.is_mock = false and s.nhanh_order_id is not null
    ) d on true
    where true ${tim}
    order by m.tin_cuoi_luc desc nulls last limit 200`);
  return r.rows.map((x) => ({
    khoa: x.khoa,
    phien: x.phien,
    soPhien: Number(x.so_phien) || 1,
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
    don: trangThaiDonChat(x.khoa.startsWith("sdt:"), { tong: Number(x.don_tong) || 0, hopLe: Number(x.don_hop_le) || 0, dangXuLy: Number(x.don_dang_xl) || 0 }),
  }));
}

/** `nv` = tên nhân viên lúc gửi (CHỈ dùng trong CRM); `nvNghi` = tài khoản gửi nay đã bị khoá. */
export type DongTin = { ma: string; luc: string; tu: string; noiDung: string; nv: string | null; dk: Record<string, unknown> | null; nvNghi?: boolean };

/** Tin của CẢ Ô (mọi phiên cùng khoa), bỏ trùng theo mã. */
export async function tinCuaKhoa(projectId: number, khoa: string, sauMs = 0): Promise<DongTin[]> {
  const r = await db.execute<{ ma: string; luc: string; tu: string; noi_dung: string; nv: string | null; dk: Record<string, unknown> | null; nv_nghi: boolean | null }>(sql`
    select t.ma, t.luc, t.tu, t.noi_dung, coalesce(t.nv, u.display_name) as nv, t.dk, (u.id is not null and not u.active) as nv_nghi
    from web_chat_tin t left join users u on u.id = t.nv_user_id
    where t.phien in (select phien from web_chat_phien where project_id = ${projectId} and khoa = ${khoa})
      ${sauMs ? sql`and t.luc > ${new Date(sauMs).toISOString()}::timestamptz` : sql``}
    order by t.luc, t.created_at limit 2000`);
  return r.rows.map((x) => ({ ma: x.ma, luc: new Date(x.luc).toISOString(), tu: x.tu, noiDung: x.noi_dung, nv: x.nv, dk: x.dk, nvNghi: Boolean(x.nv_nghi) }));
}

/** Phiên thuộc job web → ô của nó (khoa) + phiên khách nhắn gần nhất của ô (để gọi web). */
export async function phienCuaJob(
  projectId: number,
  phien: string,
): Promise<{ phien: string; phienMoiNhat: string; khoa: string; ten: string | null; sdt: string | null; leadId: number | null } | null> {
  const r = await db.execute<{ phien: string; khoa: string; ten: string | null; sdt: string | null; lead_id: number | null; moi_nhat: string }>(sql`
    select p.phien, p.khoa,
           (select ten from web_chat_phien y where y.project_id = p.project_id and y.khoa = p.khoa and coalesce(y.ten, '') <> '' order by y.tin_cuoi_luc desc nulls last limit 1) as ten,
           (select sdt from web_chat_phien y where y.project_id = p.project_id and y.khoa = p.khoa and coalesce(y.sdt, '') <> '' order by y.tin_cuoi_luc desc nulls last limit 1) as sdt,
           (select max(lead_id) from web_chat_phien y where y.project_id = p.project_id and y.khoa = p.khoa) as lead_id,
           (select phien from web_chat_phien y where y.project_id = p.project_id and y.khoa = p.khoa order by y.tin_cuoi_luc desc nulls last limit 1) as moi_nhat
    from web_chat_phien p where p.phien = ${phien} and p.project_id = ${projectId}`);
  const x = r.rows[0];
  return x
    ? { phien: x.phien, phienMoiNhat: x.moi_nhat, khoa: x.khoa, ten: x.ten, sdt: x.sdt, leadId: x.lead_id == null ? null : Number(x.lead_id) }
    : null;
}

/**
 * Hồ sơ đại diện của một ô chat để mở lịch sử đơn (30/10/2026): hồ sơ đã gắn, không có thì hồ sơ mới nhất cùng
 * 9 số cuối SĐT trong job. Ô chưa có SĐT → null (không đoán theo tên).
 */
export async function leadCuaKhoa(projectId: number, khoa: string): Promise<number | null> {
  if (!khoa.startsWith("sdt:")) return null;
  const r = await db.execute<{ id: number }>(sql`
    select coalesce(
      (select max(lead_id) from web_chat_phien where project_id = ${projectId} and khoa = ${khoa}),
      (select l.id from leads l where l.project_id = ${projectId}
         and right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) = ${khoa.slice(4)}
       order by l.created_at desc limit 1)) as id`);
  const id = r.rows[0]?.id;
  return id == null ? null : Number(id);
}

/** Đã đọc cả ô (mọi phiên cùng khoa). */
export async function danhDauDaDoc(projectId: number, khoa: string): Promise<void> {
  await db.execute(sql`update web_chat_phien set chua_doc = 0 where project_id = ${projectId} and khoa = ${khoa}`);
}

/** Số Ô chat còn tin chưa đọc (số đỏ trên menu). */
export async function demChuaDocWeb(projectId: number): Promise<number> {
  const r = await db.execute<{ n: number }>(sql`select count(distinct khoa)::int as n from web_chat_phien where project_id = ${projectId} and chua_doc > 0`);
  return Number(r.rows[0]?.n ?? 0);
}

/** Khoá ô của một phiên (webhook — tag báo đẩy theo ô). */
export async function khoaCuaPhien(phien: string): Promise<string> {
  const r = await db.execute<{ khoa: string }>(sql`select khoa from web_chat_phien where phien = ${phien}`);
  return r.rows[0]?.khoa ?? phien;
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
