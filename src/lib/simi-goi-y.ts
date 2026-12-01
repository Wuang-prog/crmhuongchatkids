import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { clientClaude, chiPhiUsd, chuCua } from "@/lib/ai/claude";
import { cauHinhHoiAi } from "@/lib/ai/hoi-ai";
import { laChamChung } from "@/lib/cham-chung";
import { layDsHangTv } from "@/lib/hang-thanh-vien-db";
import { s9KhachCuaToi } from "@/lib/khach-cua-toi";
import { homNayVn } from "@/lib/ky-loc";
import {
  chonGoiY,
  loiNhanMau,
  NHAN_LY_DO,
  SO_GOI_Y,
  type GoiYKhach,
  type KhachUngVien,
  type ViecHomNay,
} from "@/lib/simi-goi-y-thuan";
import { dongSpSql, tenDongSql } from "@/lib/tien-hang-don";
import { MOC_CHAM } from "@/lib/viec-cham";

// ════════════════════════════════════════════════════════════════════════════
// TĂNG DOANH THU CÙNG SIMI (01/12/2026) — phần CSDL + AI. Luật chọn khách ở simi-goi-y-thuan.ts.
// Bản tin = MỘT dòng simi_ban_tin / người / job / ngày VN, sinh lúc 8h (quetSimiSang, thong-bao/quet.ts)
// hoặc khi người đó mở /tang-doanh-thu. AI chỉ viết lời — hết credit / lỗi thì dùng lời nhắn mẫu.
// Không gửi SĐT sang AI.
// ════════════════════════════════════════════════════════════════════════════

export const VAI_TRO_SIMI = ["admin", "ql", "sale", "resale", "cskh", "sale_page"] as const;
export const laQuanLySimi = (role: string) => role === "admin" || role === "ql";

type Nguoi = Pick<User, "id" | "role" | "displayName">;

export type BanTin = {
  ngay: string;
  viec: ViecHomNay;
  goiY: GoiYKhach[];
  loiNhan: string;
  moLoi: Record<string, string>;
  coAi: boolean;
  taoLuc: string;
};

const s9 = (a: string) => sql.raw(`right(regexp_replace(coalesce(${a}.phone, ''), '[^0-9]', '', 'g'), 9)`);
const ngay = (v: unknown) => (v == null ? null : v instanceof Date ? v : new Date(v as string));
const soNgayTu = (v: unknown, now: number) => {
  const d = ngay(v);
  return d && !Number.isNaN(d.getTime()) ? Math.max(0, Math.floor((now - d.getTime()) / 86_400_000)) : null;
};

/**
 * Khách ứng viên. `pham`: khách người này phụ trách (+ phần khách chưa ai phụ trách chia đều theo SĐT
 * khi job chăm chung) hoặc `chuaAi` (quản lý: khách giá trị chưa giao ai).
 */
async function ungVien(
  projectId: number,
  pham: { userId: number; chiaChung: { idx: number; n: number } | null } | "chuaAi",
): Promise<KhachUngVien[]> {
  // Khách của tôi gồm cả khách từng mua đơn của mình / chat page mang thẻ tên mình (lib/khach-cua-toi.ts).
  const cuaToi = pham === "chuaAi" ? null : await s9KhachCuaToi(projectId, pham.userId);
  const loc: SQL =
    pham === "chuaAi"
      ? sql`n.phu_trach is null`
      : pham.chiaChung
        ? sql`(n.phu_trach = ${pham.userId} or n.s9 in (${cuaToi}) or (n.phu_trach is null and mod(hashtext(n.s9)::bigint + 2147483648, ${pham.chiaChung.n}) = ${pham.chiaChung.idx}))`
        : sql`(n.phu_trach = ${pham.userId} or n.s9 in (${cuaToi}))`;
  const uid = pham === "chuaAi" ? null : pham.userId;
  const r = await db.execute<{
    lead_id: number;
    ten: string;
    sdt: string;
    tong: string | null;
    ghi_de: string | null;
    so_don: number;
    dau: string | null;
    cuoi: string | null;
    dang: boolean;
    cham_cuoi: string | null;
    sp: string | null;
  }>(sql`
    with hs as (
      select l.id, l.name, l.phone, l.tong_mua, l.hang_tv_ghi_de, l.resale_user_id, l.assigned_to, ${s9("l")} as s9
      from leads l
      where l.project_id = ${projectId} and l.an_luc is null and coalesce(l.wholesale, false) = false and l.phone is not null
    ),
    n as (select s9, max(coalesce(resale_user_id, assigned_to)) as phu_trach from hs where length(s9) = 9 group by s9),
    chon as (select n.s9 from n where ${loc}),
    thanh as (select h.s9, h.id from hs h join chon c on c.s9 = h.s9),
    dai_dien as (
      select distinct on (h.s9) h.s9, h.id as lead_id, h.name as ten, h.phone as sdt
      from hs h join chon c on c.s9 = h.s9
      order by h.s9, (coalesce(h.resale_user_id, h.assigned_to) is not distinct from ${uid}::int) desc, h.id desc
    ),
    tong as (
      select h.s9, max(coalesce(h.tong_mua, 0)) as tong, max(h.hang_tv_ghi_de) as ghi_de
      from hs h join chon c on c.s9 = h.s9 group by h.s9
    ),
    don as (
      select t.s9,
             count(*) filter (where o.status = 'da_giao')::int as so_giao,
             min(coalesce(o.shipped_at, o.created_at)) filter (where o.status = 'da_giao') as dau,
             max(coalesce(o.shipped_at, o.created_at)) filter (where o.status = 'da_giao') as cuoi,
             bool_or(o.status in ('cho_xac_nhan', 'da_xac_nhan', 'dang_giao') and o.created_at > now() - interval '30 days') as dang
      from thanh t join shipping_orders o on o.lead_id = t.id
      where o.is_mock = false
      group by t.s9
    ),
    cu as (
      select t.s9, count(*)::int as n, min(d.ngay) as dau, max(d.ngay) as cuoi
      from thanh t join don_mua_cu d on d.lead_id = t.id group by t.s9
    ),
    cham as (
      select s9, max(luc) as luc from (
        select t.s9, a.created_at as luc from thanh t join lead_activities a on a.lead_id = t.id
          where a.user_id is not null and a.type in ('goi', 'note', 'cham_soc', 'len_don', 'tai_mua', 'doi_trang_thai')
        union all
        select t.s9, ct.done_at from thanh t join care_tasks ct on ct.lead_id = t.id where ct.done_by is not null
        union all
        select t.s9, m.gui_luc from thanh t join conversations c on c.lead_id = t.id
          join conversation_messages m on m.conversation_id = c.id where m.tu_khach = false
      ) x group by s9
    ),
    sp as (
      select distinct on (t.s9) t.s9,
             (select string_agg(x, ', ') from (
                select ${tenDongSql("p")} as x from jsonb_array_elements(${dongSpSql("o")}) p limit 3) z
              where x is not null) as ten
      from thanh t join shipping_orders o on o.lead_id = t.id
      where o.is_mock = false and o.status = 'da_giao'
      order by t.s9, o.created_at desc
    )
    select d.lead_id, d.ten, d.sdt, d.tong, d.ghi_de,
           (coalesce(don.so_giao, 0) + coalesce(cu.n, 0))::int as so_don,
           least(don.dau, cu.dau) as dau, greatest(don.cuoi, cu.cuoi) as cuoi,
           coalesce(don.dang, false) as dang, cham.luc as cham_cuoi, sp.ten as sp
    from (select dd.*, t.tong, t.ghi_de from dai_dien dd join tong t on t.s9 = dd.s9) d
    left join don on don.s9 = d.s9
    left join cu on cu.s9 = d.s9
    left join cham on cham.s9 = d.s9
    left join sp on sp.s9 = d.s9
    where coalesce(don.so_giao, 0) + coalesce(cu.n, 0) > 0`);
  const now = Date.now();
  return r.rows.map((x) => {
    const dau = ngay(x.dau);
    const cuoi = ngay(x.cuoi);
    return {
      leadId: Number(x.lead_id),
      ten: x.ten,
      sdt: x.sdt,
      tongMua: Number(x.tong ?? 0),
      ghiDe: x.ghi_de,
      soDon: Number(x.so_don),
      ngayDauDenCuoi: dau && cuoi ? Math.round((cuoi.getTime() - dau.getTime()) / 86_400_000) : null,
      soNgayMua: soNgayTu(x.cuoi, now),
      soNgayCham: soNgayTu(x.cham_cuoi, now),
      dangCoDon: Boolean(x.dang),
      spGanNhat: x.sp,
    };
  });
}

/** Việc hôm nay theo người trong job (một truy vấn cho cả đội — dùng cho cả bảng quản lý). */
export async function viecTheoNguoi(projectId: number): Promise<Map<number, ViecHomNay>> {
  const r = await db.execute<{
    uid: number;
    cham_den_han: number;
    cham_qua_han: number;
    hen_goi: number;
    so_moi: number;
    hen_cham: number;
  }>(sql`
    with mocs as (
      select (date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh') as dau,
             ((date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') + interval '1 day') at time zone 'Asia/Ho_Chi_Minh') as cuoi
    ),
    viec as (
      select l.resale_user_id as uid,
             count(*) filter (where t.due_at >= m.dau)::int as cham_den_han,
             count(*) filter (where t.due_at < m.dau)::int as cham_qua_han
      from care_tasks t join leads l on l.id = t.lead_id cross join mocs m
      where t.project_id = ${projectId} and t.status = 'cho' and t.due_at < m.cuoi
        and t.moc in (${sql.join(MOC_CHAM.map((x) => sql`${x}`), sql`, `)})
        and l.resale_user_id is not null and coalesce(l.wholesale, false) = false and l.an_luc is null
      group by 1
    ),
    goi as (
      select l.assigned_to as uid,
             count(*) filter (where l.status = 'hen_lai' and l.hen_lai_at <= now())::int as hen_goi,
             count(*) filter (where l.status = 'moi')::int as so_moi
      from leads l
      where l.project_id = ${projectId} and l.assigned_to is not null
        and l.status in ('moi', 'hen_lai') and coalesce(l.wholesale, false) = false and l.an_luc is null
      group by 1
    ),
    hen as (
      select l.resale_user_id as uid, count(*)::int as hen_cham
      from leads l cross join mocs m
      where l.project_id = ${projectId} and l.resale_user_id is not null and l.resale_next_at < m.cuoi
        and coalesce(l.wholesale, false) = false and l.an_luc is null
      group by 1
    )
    select coalesce(viec.uid, goi.uid, hen.uid) as uid,
           coalesce(viec.cham_den_han, 0) as cham_den_han, coalesce(viec.cham_qua_han, 0) as cham_qua_han,
           coalesce(goi.hen_goi, 0) as hen_goi, coalesce(goi.so_moi, 0) as so_moi, coalesce(hen.hen_cham, 0) as hen_cham
    from viec full join goi on goi.uid = viec.uid full join hen on hen.uid = coalesce(viec.uid, goi.uid)`);
  return new Map(
    r.rows.map((x) => [
      Number(x.uid),
      {
        chamDenHan: Number(x.cham_den_han),
        chamQuaHan: Number(x.cham_qua_han),
        henGoi: Number(x.hen_goi),
        soMoiChuaGoi: Number(x.so_moi),
        henCham: Number(x.hen_cham),
      },
    ]),
  );
}

const VIEC_RONG: ViecHomNay = { chamDenHan: 0, chamQuaHan: 0, henGoi: 0, soMoiChuaGoi: 0, henCham: 0 };

/** Đội bán của job (để chia khách chưa ai phụ trách khi job chăm chung). */
async function doiBanCuaJob(projectId: number): Promise<number[]> {
  const r = await db.execute<{ id: number }>(sql`
    select u.id from users u join project_members pm on pm.user_id = u.id and pm.project_id = ${projectId}
    where u.active and u.role in ('sale', 'resale', 'cskh', 'sale_page') order by u.id`);
  return r.rows.map((x) => Number(x.id));
}

/** Tổng việc của cả đội (bản tin quản lý). */
function cong(ds: Iterable<ViecHomNay>): ViecHomNay {
  const t = { ...VIEC_RONG };
  for (const v of ds) {
    t.chamDenHan += v.chamDenHan;
    t.chamQuaHan += v.chamQuaHan;
    t.henGoi += v.henGoi;
    t.soMoiChuaGoi += v.soMoiChuaGoi;
    t.henCham += v.henCham;
  }
  return t;
}

// ── AI viết lời ───────────────────────────────────────────────────────────────
const SCHEMA = {
  type: "object",
  properties: {
    loiNhan: { type: "string" },
    khach: {
      type: "array",
      items: {
        type: "object",
        properties: { maKhach: { type: "integer" }, moLoi: { type: "string" } },
        required: ["maKhach", "moLoi"],
        additionalProperties: false,
      },
    },
  },
  required: ["loiNhan", "khach"],
  additionalProperties: false,
} as const;

const LOI_DAN = `Bạn là SIMI, trợ lý của đội bán hàng shop Hương Chất Kids (sản phẩm dinh dưỡng mẹ và bé, mỹ phẩm). Mỗi sáng bạn gửi mỗi nhân viên một bản tin ngắn để họ chăm khách tốt hơn và tăng doanh thu.

Bạn nhận dữ liệu máy đã tính: việc hôm nay và danh sách khách nên chăm (đã xếp ưu tiên, kèm lý do đo từ đơn hàng). Viết:
1. loiNhan: 2–4 câu gửi nhân viên, gọi đúng tên, ấm áp và cụ thể: hôm nay làm gì trước (việc quá hạn, hẹn gọi), nhóm khách nào đáng gọi nhất và vì sao. Không lặp lại cả danh sách. Không markdown.
2. khach: với MỖI khách trong danh sách, moLoi = một câu mở lời gợi ý nhân viên nhắn/gọi khách (xưng "em", gọi "chị"/"mẹ"), dựa đúng lý do: đến chu kỳ thì hỏi thăm bé dùng sản phẩm gần nhất thế nào và gợi ý mua tiếp; sắp lên hạng thì nhắc còn ít nữa là lên hạng mới được giảm thêm; lâu chưa mua/chưa chăm thì hỏi thăm trước, không vồ vập bán.

QUY TẮC:
- Chỉ dùng dữ liệu được đưa. KHÔNG bịa giá, khuyến mãi, quà, công dụng sản phẩm, liều dùng. Không nói sản phẩm chữa bệnh.
- Không nhắc số tiền khách đã mua trong câu mở lời (nhắc hạng và % giảm thì được).
- Quản lý (vaiTro quản lý): loiNhan nói về tình hình cả đội (việc quá hạn, khách giá trị chưa ai phụ trách nên giao), câu moLoi gợi ý nên giao khách cho ai nhóm nào thì không cần — viết câu mở lời như cho nhân viên.
- Tên khách có thể kèm mã nội bộ (ví dụ "KT05.51/6 Chị Hạnh"): chỉ dùng phần tên người.`;

async function vietLoi(
  nguoi: Nguoi,
  laQuanLy: boolean,
  viec: ViecHomNay,
  goiY: GoiYKhach[],
): Promise<{ loiNhan: string; moLoi: Record<string, string>; model: string; usd: number } | null> {
  const ch = await cauHinhHoiAi();
  if (!ch.coKey) return null;
  const dsHang = await layDsHangTv();
  const duLieu = {
    nhanVien: nguoi.displayName,
    vaiTro: laQuanLy ? "quản lý" : "nhân viên bán hàng",
    viecHomNay: viec,
    bangHang: dsHang.map((h) => ({ hang: h.ten, tu: h.tu, giam: `${h.giam}%` })),
    khachNenCham: goiY.map((k) => ({
      maKhach: k.leadId,
      ten: k.ten,
      hang: k.hang,
      lyDo: k.lyDo.map((l) => NHAN_LY_DO[l]),
      soDonDaMua: k.soDon,
      soNgayTuLanMuaCuoi: k.soNgayMua,
      chuKyMuaNgay: k.chuKy,
      soNgayTuLanChamCuoi: k.soNgayCham,
      sanPhamLanCuoi: k.spGanNhat,
      lenHang: k.lenHang && k.lyDo.includes("len_hang") ? { hangKe: k.lenHang.hang, conThieu: k.lenHang.thieu } : null,
    })),
  };
  const client = await clientClaude();
  const duPhong = ch.model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
  const m = await client.beta.messages.create({
    model: ch.model,
    max_tokens: 6000,
    ...duPhong,
    system: [{ type: "text", text: LOI_DAN, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: JSON.stringify(duLieu) }],
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
  });
  if (m.stop_reason === "refusal") return null;
  try {
    const j = JSON.parse(chuCua(m.content)) as { loiNhan?: string; khach?: { maKhach: number; moLoi: string }[] };
    const loiNhan = (j.loiNhan ?? "").replaceAll("**", "").trim();
    if (!loiNhan) return null;
    const moLoi: Record<string, string> = {};
    const hopLe = new Set(goiY.map((k) => k.leadId));
    for (const k of j.khach ?? []) if (hopLe.has(k.maKhach) && k.moLoi?.trim()) moLoi[String(k.maKhach)] = k.moLoi.trim();
    return { loiNhan, moLoi, model: ch.model, usd: chiPhiUsd(m.usage, false) };
  } catch {
    return null;
  }
}

// ── Bản tin ───────────────────────────────────────────────────────────────────
function tuDong(x: Record<string, unknown>): BanTin {
  return {
    ngay: String(x.ngay).slice(0, 10),
    viec: x.viec as ViecHomNay,
    goiY: x.goi_y as GoiYKhach[],
    loiNhan: String(x.loi_nhan ?? ""),
    moLoi: (x.mo_loi ?? {}) as Record<string, string>,
    coAi: Boolean(x.co_ai),
    taoLuc: new Date(x.tao_luc as string).toISOString(),
  };
}

export async function docBanTinHomNay(userId: number, projectId: number): Promise<BanTin | null> {
  const r = await db.execute(sql`
    select * from simi_ban_tin where user_id = ${userId} and project_id = ${projectId} and ngay = ${homNayVn()}::date`);
  return r.rows[0] ? tuDong(r.rows[0] as Record<string, unknown>) : null;
}

/** Tính + (thử) AI + lưu bản tin hôm nay. Đã có thì trả bản cũ (`moi: false`). */
export async function taoBanTin(nguoi: Nguoi, projectId: number): Promise<{ banTin: BanTin; moi: boolean }> {
  const cu = await docBanTinHomNay(nguoi.id, projectId);
  if (cu) return { banTin: cu, moi: false };
  const quanLy = laQuanLySimi(nguoi.role);
  const [viecMap, dsHang] = await Promise.all([viecTheoNguoi(projectId), layDsHangTv()]);
  let viec: ViecHomNay;
  let ungVienDs: KhachUngVien[];
  if (quanLy) {
    viec = cong(viecMap.values());
    ungVienDs = await ungVien(projectId, "chuaAi");
  } else {
    viec = viecMap.get(nguoi.id) ?? { ...VIEC_RONG };
    let chiaChung: { idx: number; n: number } | null = null;
    if (await laChamChung(projectId)) {
      const doi = await doiBanCuaJob(projectId);
      const idx = doi.indexOf(nguoi.id);
      if (idx >= 0) chiaChung = { idx, n: doi.length };
    }
    ungVienDs = await ungVien(projectId, { userId: nguoi.id, chiaChung });
  }
  const goiY = chonGoiY(ungVienDs, dsHang, SO_GOI_Y);

  let ai: Awaited<ReturnType<typeof vietLoi>> = null;
  try {
    ai = await vietLoi(nguoi, quanLy, viec, goiY);
  } catch (e) {
    // Hết credit / chưa key / lỗi mạng → lời nhắn mẫu, bản tin vẫn đủ việc + gợi ý.
    console.error("simi bản tin: AI lỗi, dùng lời mẫu:", e instanceof Error ? e.message.slice(0, 200) : e);
  }
  const loiNhan = ai?.loiNhan ?? loiNhanMau(nguoi.displayName, viec, goiY.length);
  const r = await db.execute(sql`
    insert into simi_ban_tin (user_id, project_id, ngay, viec, goi_y, loi_nhan, mo_loi, co_ai, model, chi_phi_usd)
    values (${nguoi.id}, ${projectId}, ${homNayVn()}::date, ${JSON.stringify(viec)}::jsonb, ${JSON.stringify(goiY)}::jsonb,
            ${loiNhan}, ${JSON.stringify(ai?.moLoi ?? {})}::jsonb, ${Boolean(ai)}, ${ai?.model ?? null}, ${(ai?.usd ?? 0).toFixed(4)})
    on conflict (user_id, project_id, ngay) do nothing
    returning *`);
  if (r.rows[0]) return { banTin: tuDong(r.rows[0] as Record<string, unknown>), moi: true };
  // Chạy song song (cron + mở trang cùng lúc): lấy bản đã có.
  const daCo = await docBanTinHomNay(nguoi.id, projectId);
  return { banTin: daCo!, moi: false };
}

/** Bảng đội cho quản lý: việc hôm nay từng người. */
export async function bangDoi(projectId: number): Promise<{ id: number; ten: string; vaiTro: string; viec: ViecHomNay }[]> {
  const [viecMap, r] = await Promise.all([
    viecTheoNguoi(projectId),
    db.execute<{ id: number; ten: string; vai_tro: string }>(sql`
      select u.id, u.display_name as ten, pm.role::text as vai_tro
      from users u join project_members pm on pm.user_id = u.id and pm.project_id = ${projectId}
      where u.active and pm.role in ('sale', 'resale', 'cskh', 'sale_page', 'ql')
      order by u.display_name`),
  ]);
  return r.rows.map((x) => ({ id: Number(x.id), ten: x.ten, vaiTro: x.vai_tro, viec: viecMap.get(Number(x.id)) ?? { ...VIEC_RONG } }));
}

/** Người × job cần bản tin sáng nay mà chưa có (cron lấy dần vài người mỗi phút). */
export async function canBanTinHomNay(gioiHan: number): Promise<{ user: Nguoi; projectId: number; job: string; soJob: number }[]> {
  const r = await db.execute<{ id: number; role: string; ten: string; project_id: number; job: string; so_job: number }>(sql`
    with cap as (
      select u.id, u.role::text as role, u.display_name as ten, p.id as project_id, p.name as job
      from users u join projects p on (
        u.role = 'admin' or exists (select 1 from project_members pm where pm.user_id = u.id and pm.project_id = p.id))
      where u.active and u.role in (${sql.join(VAI_TRO_SIMI.map((v) => sql`${v}`), sql`, `)})
        and exists (select 1 from leads l where l.project_id = p.id limit 1)
    )
    , dem as (select c.*, (count(*) over (partition by c.id))::int as so_job from cap c)
    select * from dem c
    -- Chưa có bản tin, hoặc có (người đó mở trang trước 8h) mà chưa báo.
    where not exists (select 1 from simi_ban_tin b where b.user_id = c.id and b.project_id = c.project_id
                        and b.ngay = ${homNayVn()}::date and b.da_bao)
    order by (c.role in ('admin', 'ql')), c.id, c.project_id
    limit ${gioiHan}`);
  return r.rows.map((x) => ({
    user: { id: Number(x.id), role: x.role as User["role"], displayName: x.ten },
    projectId: Number(x.project_id),
    job: x.job,
    soJob: Number(x.so_job),
  }));
}

export async function danhDauDaBao(userId: number, projectId: number): Promise<void> {
  await db.execute(sql`update simi_ban_tin set da_bao = true where user_id = ${userId} and project_id = ${projectId} and ngay = ${homNayVn()}::date`);
}
