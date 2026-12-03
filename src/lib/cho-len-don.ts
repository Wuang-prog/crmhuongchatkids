import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { docNhanSuBanHang } from "@/lib/so-lieu-ban-hang";
import { cteMapThe, THE_CHUAN } from "@/lib/the-pancake-nguoi";
import { cheSoDai } from "@/lib/ai/de-xuat-thuan";
import { docTinHieu, sdtTrongTin, type NguonTinHieu } from "@/lib/cho-len-don-thuan";

/**
 * KHÁCH ĐÃ CHỐT MÀ CHƯA LÊN ĐƠN (04/12/2026) — phần CSDL. Luật đọc tin: lib/cho-len-don-thuan.ts.
 * Chạy mỗi phút trong cron thông báo (thong-bao/quet.ts quetChoLenDon):
 *  ① phatHien — tin 40 phút gần nhất là tín hiệu chốt, hội thoại chưa có lượt chờ / chưa có đơn → ghi `cho`.
 *  ② capNhat  — lượt `cho` đã có đơn (theo hồ sơ của hội thoại hoặc SĐT trong tin) → `da_len` + số phút;
 *               quá 3 ngày không đơn → `khong_len`.
 * "Có đơn" = MỌI đơn trong shipping_orders (bấm từ CRM, hoặc lên thẳng Nhanh rồi về CRM qua webhook).
 */

const S9 = (cot: string) => sql.raw(`right(regexp_replace(coalesce(${cot}, ''), '[^0-9]', '', 'g'), 9)`);

/** SĐT của shop: xuất hiện trong tin SHOP ở ≥ 3 hội thoại trong 7 ngày (hotline, số in trong tin CTKM). Nhớ 1 giờ. */
let soShopNho: { luc: number; ds: Set<string> } | null = null;
async function soCuaShop(): Promise<Set<string>> {
  if (soShopNho && Date.now() - soShopNho.luc < 3_600_000) return soShopNho.ds;
  const r = await db.execute<{ conversation_id: number; noi_dung: string }>(sql`
    select m.conversation_id, m.noi_dung
    from conversations c join conversation_messages m on m.conversation_id = c.id
    where c.tin_cuoi_at > now() - interval '7 days' and m.gui_luc > now() - interval '7 days'
      and not m.tu_khach and m.noi_dung ~ '[0-9]{3}'`);
  const dem = new Map<string, Set<number>>();
  for (const x of r.rows) {
    const s9 = sdtTrongTin(x.noi_dung);
    if (!s9) continue;
    const g = dem.get(s9) ?? new Set<number>();
    g.add(Number(x.conversation_id));
    dem.set(s9, g);
  }
  const ds = new Set([...dem].filter(([, g]) => g.size >= 3).map(([s]) => s));
  soShopNho = { luc: Date.now(), ds };
  return ds;
}

/** Đơn đầu tiên của khách (hồ sơ hội thoại / cùng SĐT trong tin / cùng SĐT với hồ sơ) tạo từ mốc `tu`. */
async function donTu(projectId: number, conversationId: number, s9: string | null, tu: Date) {
  const r = await db.execute<{ id: number; created_at: string }>(sql`
    with ids as (
      select c.lead_id as id from conversations c where c.id = ${conversationId} and c.lead_id is not null
      union
      select l.id from leads l
      where ${s9}::text is not null and l.project_id = ${projectId} and ${S9("l.phone")} = ${s9}::text
      union
      select l2.id from conversations c
      join leads l on l.id = c.lead_id
      join leads l2 on l2.project_id = l.project_id and ${S9("l2.phone")} = ${S9("l.phone")}
      where c.id = ${conversationId} and length(${S9("l.phone")}) = 9
    )
    select so.id, so.created_at from shipping_orders so
    where so.lead_id in (select id from ids) and so.created_at >= ${tu.toISOString()}::timestamptz
    order by so.created_at limit 1`);
  const x = r.rows[0];
  return x ? { id: Number(x.id), luc: new Date(x.created_at) } : null;
}

/** ① Ghi lượt chờ mới từ tin 40 phút gần nhất. Trả số lượt mới. */
export async function phatHienChoLenDon(): Promise<number> {
  const r = await db.execute<{
    id: number;
    conversation_id: number;
    project_id: number;
    gui_luc: string;
    tu_khach: boolean;
    noi_dung: string | null;
    dinh_kem: unknown;
    gui_boi: number | null;
  }>(sql`
    select m.id, m.conversation_id, c.project_id, m.gui_luc, m.tu_khach, m.noi_dung, m.dinh_kem, m.gui_boi
    from conversations c join conversation_messages m on m.conversation_id = c.id
    where c.tin_cuoi_at > now() - interval '40 minutes' and m.gui_luc > now() - interval '40 minutes'
      and (m.noi_dung ~ '[0-9]{3}' or m.dinh_kem::text like '%"address"%')
      and not exists (select 1 from cho_len_don x where x.conversation_id = c.id and x.trang_thai = 'cho')
    order by m.gui_luc`);
  if (r.rows.length === 0) return 0;
  const soShop = await soCuaShop();
  // Tín hiệu SỚM NHẤT của mỗi hội thoại.
  const dau = new Map<number, { tinId: number; projectId: number; luc: Date; nguon: NguonTinHieu; s9: string | null; guiBoi: number | null }>();
  for (const m of r.rows) {
    if (dau.has(Number(m.conversation_id))) continue;
    const th = docTinHieu({ tuKhach: m.tu_khach, noiDung: m.noi_dung, dinhKem: m.dinh_kem }, soShop);
    if (!th) continue;
    dau.set(Number(m.conversation_id), {
      tinId: Number(m.id),
      projectId: Number(m.project_id),
      luc: new Date(m.gui_luc),
      nguon: th.nguon,
      s9: th.s9,
      guiBoi: m.gui_boi == null ? null : Number(m.gui_boi),
    });
  }
  let moi = 0;
  for (const [cid, t] of dau) {
    // Đã có đơn trong 6 giờ trước tín hiệu (sale gửi tin tóm tắt SAU khi lên đơn) → không phải chờ.
    if (await donTu(t.projectId, cid, t.s9, new Date(t.luc.getTime() - 6 * 3_600_000))) continue;
    // Lượt trước của hội thoại (đã lên / bỏ qua) trong 12 giờ → cùng một lần chốt, không ghi lại.
    const gan = await db.execute(sql`
      select 1 from cho_len_don where conversation_id = ${cid} and tin_luc > ${new Date(t.luc.getTime() - 12 * 3_600_000).toISOString()}::timestamptz limit 1`);
    if (gan.rows.length) continue;
    const nguoi = await nguoiPhuTrach(t.projectId, cid, t.guiBoi);
    const ins = await db.execute(sql`
      insert into cho_len_don (project_id, conversation_id, tin_id, tin_luc, nguon, s9, nguoi_uid, nguoi_ten)
      values (${t.projectId}, ${cid}, ${t.tinId}, ${t.luc.toISOString()}::timestamptz, ${t.nguon}, ${t.s9}, ${nguoi.uid}, ${nguoi.ten})
      on conflict do nothing returning id`);
    moi += ins.rows.length;
  }
  return moi;
}

/** Người phụ trách: người gửi tin chốt qua CRM → giao trong CRM → thẻ tên Pancake (bảng nhân sự). */
async function nguoiPhuTrach(projectId: number, conversationId: number, guiBoi: number | null): Promise<{ uid: number | null; ten: string | null }> {
  if (guiBoi != null) {
    const u = await db.execute<{ display_name: string }>(sql`select display_name from users where id = ${guiBoi}`);
    if (u.rows[0]) return { uid: guiBoi, ten: u.rows[0].display_name };
  }
  const ns = (await docNhanSuBanHang(projectId)).filter((d) => d.dangLam);
  const r = await db.execute<{ giao_uid: number | null; giao_ten: string | null; the_uid: number | null; the_ten: string | null }>(sql`
    with ${cteMapThe(ns)}
    select c.assigned_to as giao_uid, u.display_name as giao_ten,
           (select mt.uid from unnest(c.nhan) x join map_the mt on mt.the = ${THE_CHUAN("x")} limit 1) as the_uid,
           (select mt.ten from unnest(c.nhan) x join map_the mt on mt.the = ${THE_CHUAN("x")} limit 1) as the_ten
    from conversations c left join users u on u.id = c.assigned_to and u.active
    where c.id = ${conversationId}`);
  const x = r.rows[0];
  if (x?.giao_uid != null && x.giao_ten) return { uid: Number(x.giao_uid), ten: x.giao_ten };
  if (x?.the_ten) return { uid: x.the_uid == null ? null : Number(x.the_uid), ten: x.the_ten };
  return { uid: null, ten: null };
}

/** ② Cập nhật lượt đang chờ: có đơn → da_len; quá 3 ngày → khong_len. */
export async function capNhatChoLenDon(): Promise<{ daLen: number; het: number }> {
  const r = await db.execute<{ id: number; project_id: number; conversation_id: number; s9: string | null; tin_luc: string }>(sql`
    select id, project_id, conversation_id, s9, tin_luc from cho_len_don where trang_thai = 'cho' order by tin_luc limit 300`);
  let daLen = 0;
  for (const x of r.rows) {
    const tin = new Date(x.tin_luc);
    const don = await donTu(Number(x.project_id), Number(x.conversation_id), x.s9, new Date(tin.getTime() - 6 * 3_600_000));
    if (!don) continue;
    const phut = Math.max(0, Math.round((don.luc.getTime() - tin.getTime()) / 60_000));
    await db.execute(sql`
      update cho_len_don set trang_thai = 'da_len', don_id = ${don.id}, don_luc = ${don.luc.toISOString()}::timestamptz, phut_len = ${phut}
      where id = ${x.id} and trang_thai = 'cho'`);
    daLen++;
  }
  const het = await db.execute(sql`
    update cho_len_don set trang_thai = 'khong_len' where trang_thai = 'cho' and tin_luc < now() - interval '3 days' returning id`);
  return { daLen, het: het.rows.length };
}

// ── Đọc cho trang /cho-len-don ─────────────────────────────────────────────────────

export type DongChoLenDon = {
  id: number;
  conversationId: number;
  kenh: string;
  khach: string;
  page: string | null;
  nguon: NguonTinHieu;
  tinLuc: string;
  phutCho: number;
  nguoiUid: number | null;
  nguoiTen: string | null;
  trangThai: string;
  phutLen: number | null;
  donId: number | null;
  tin: string | null;
};

/** Danh sách theo trạng thái. `chiCua` = chỉ lượt của người này. */
export async function dsChoLenDon(
  projectId: number,
  opt: { trangThai: "cho" | "tre"; tuNgay?: Date; chiCua?: number | null; nguoi?: number | "chua" | null; gioiHan?: number },
): Promise<DongChoLenDon[]> {
  const r = await db.execute<Record<string, unknown>>(sql`
    select x.id, x.conversation_id, ca.kenh::text as kenh, coalesce(nullif(btrim(c.khach_ten), ''), 'Khách') as khach, ca.ten as page,
           x.nguon, x.tin_luc, x.nguoi_uid, x.nguoi_ten, x.trang_thai, x.phut_len, x.don_id, m.noi_dung as tin
    from cho_len_don x
    join conversations c on c.id = x.conversation_id
    left join channel_accounts ca on ca.id = c.channel_account_id
    left join conversation_messages m on m.id = x.tin_id
    where x.project_id = ${projectId}
      ${opt.trangThai === "cho" ? sql`and x.trang_thai = 'cho'` : sql`and (x.trang_thai = 'khong_len' or (x.trang_thai = 'da_len' and x.phut_len > 5))`}
      ${opt.tuNgay ? sql`and x.tin_luc >= ${opt.tuNgay.toISOString()}::timestamptz` : sql``}
      ${opt.chiCua != null ? sql`and x.nguoi_uid = ${opt.chiCua}` : sql``}
      ${opt.nguoi === "chua" ? sql`and x.nguoi_uid is null and x.nguoi_ten is null` : typeof opt.nguoi === "number" ? sql`and x.nguoi_uid = ${opt.nguoi}` : sql``}
    order by x.tin_luc ${opt.trangThai === "cho" ? sql`asc` : sql`desc`}
    limit ${opt.gioiHan ?? 200}`);
  const bayGio = Date.now();
  return r.rows.map((x) => ({
    id: Number(x.id),
    conversationId: Number(x.conversation_id),
    kenh: String(x.kenh ?? ""),
    khach: String(x.khach),
    page: (x.page as string | null) ?? null,
    nguon: x.nguon as NguonTinHieu,
    tinLuc: new Date(x.tin_luc as string).toISOString(),
    phutCho: Math.max(0, Math.floor((bayGio - new Date(x.tin_luc as string).getTime()) / 60_000)),
    nguoiUid: x.nguoi_uid == null ? null : Number(x.nguoi_uid),
    nguoiTen: (x.nguoi_ten as string | null) ?? null,
    trangThai: String(x.trang_thai),
    phutLen: x.phut_len == null ? null : Number(x.phut_len),
    donId: x.don_id == null ? null : Number(x.don_id),
    // Che SĐT/dãy số trong tin (màn này nhiều người xem).
    tin: x.tin ? cheSoDai(String(x.tin)).replace(/\s+/g, " ").slice(0, 180) : null,
  }));
}

export type DongBangNguoi = {
  uid: number | null;
  ten: string;
  tong: number;
  le5: number;
  tu5_30: number;
  tren30: number;
  chua: number;
  boQua: number;
  tbPhut: number | null;
  trungVi: number | null;
};

/** Bảng theo người trong kỳ (từ `tuNgay`). */
export async function bangChoLenDon(projectId: number, tuNgay: Date, chiCua?: number | null): Promise<DongBangNguoi[]> {
  const r = await db.execute<Record<string, unknown>>(sql`
    select x.nguoi_uid as uid, coalesce(x.nguoi_ten, 'Chưa rõ ai phụ trách') as ten, count(*) as tong,
           count(*) filter (where x.trang_thai = 'da_len' and x.phut_len <= 5) as le5,
           count(*) filter (where x.trang_thai = 'da_len' and x.phut_len > 5 and x.phut_len <= 30) as tu5_30,
           count(*) filter (where x.trang_thai = 'da_len' and x.phut_len > 30) as tren30,
           count(*) filter (where x.trang_thai in ('cho', 'khong_len')) as chua,
           count(*) filter (where x.trang_thai = 'bo_qua') as bo_qua,
           round(avg(x.phut_len) filter (where x.trang_thai = 'da_len')) as tb,
           percentile_cont(0.5) within group (order by x.phut_len) filter (where x.trang_thai = 'da_len') as tv
    from cho_len_don x
    where x.project_id = ${projectId} and x.tin_luc >= ${tuNgay.toISOString()}::timestamptz
      ${chiCua != null ? sql`and x.nguoi_uid = ${chiCua}` : sql``}
    group by 1, 2
    order by (count(*) filter (where x.trang_thai = 'da_len' and x.phut_len > 5)
              + count(*) filter (where x.trang_thai in ('cho', 'khong_len'))) desc, 3 desc`);
  return r.rows.map((x) => ({
    uid: x.uid == null ? null : Number(x.uid),
    ten: String(x.ten),
    tong: Number(x.tong),
    le5: Number(x.le5),
    tu5_30: Number(x.tu5_30),
    tren30: Number(x.tren30),
    chua: Number(x.chua),
    boQua: Number(x.bo_qua),
    tbPhut: x.tb == null ? null : Number(x.tb),
    trungVi: x.tv == null ? null : Math.round(Number(x.tv)),
  }));
}

/** Nhân viên bấm "Khách không mua" — lượt chờ này không tính là chậm. */
export async function boQuaChoLenDon(id: number, userId: number) {
  const r = await db.execute<{ id: number }>(sql`
    update cho_len_don set trang_thai = 'bo_qua', xu_ly_boi = ${userId}, xu_ly_luc = now()
    where id = ${id} and trang_thai = 'cho' returning id`);
  return r.rows.length > 0;
}

export async function docMotChoLenDon(id: number) {
  const r = await db.execute<{ project_id: number; nguoi_uid: number | null }>(sql`
    select project_id, nguoi_uid from cho_len_don where id = ${id}`);
  const x = r.rows[0];
  return x ? { projectId: Number(x.project_id), nguoiUid: x.nguoi_uid == null ? null : Number(x.nguoi_uid) } : null;
}

/** Lượt cần báo: chờ ≥ phút, chưa báo mức đó, tín hiệu ≤ 12 giờ. */
export async function luotCanBao(muc: "nguoi" | "ql", phut: number) {
  const cot = muc === "nguoi" ? sql.raw("bao_nguoi_luc") : sql.raw("bao_ql_luc");
  const r = await db.execute<Record<string, unknown>>(sql`
    select x.id, x.project_id, x.conversation_id, x.nguoi_uid, x.nguoi_ten, x.tin_luc, ca.kenh::text as kenh,
           coalesce(nullif(btrim(c.khach_ten), ''), 'Khách') as khach
    from cho_len_don x
    join conversations c on c.id = x.conversation_id
    left join channel_accounts ca on ca.id = c.channel_account_id
    where x.trang_thai = 'cho' and x.${cot} is null
      and x.tin_luc <= now() - make_interval(mins => ${phut})
      and x.tin_luc >= now() - interval '12 hours'
    order by x.tin_luc limit 200`);
  const bayGio = Date.now();
  return r.rows.map((x) => ({
    id: Number(x.id),
    projectId: Number(x.project_id),
    conversationId: Number(x.conversation_id),
    nguoiUid: x.nguoi_uid == null ? null : Number(x.nguoi_uid),
    nguoiTen: (x.nguoi_ten as string | null) ?? null,
    khach: String(x.khach),
    zalo: x.kenh === "zalo_oa",
    phut: Math.floor((bayGio - new Date(x.tin_luc as string).getTime()) / 60_000),
  }));
}

export async function danhDauDaBao(ids: number[], muc: "nguoi" | "ql") {
  if (!ids.length) return;
  const cot = muc === "nguoi" ? sql.raw("bao_nguoi_luc") : sql.raw("bao_ql_luc");
  await db.execute(sql`update cho_len_don set ${cot} = now() where id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
}
