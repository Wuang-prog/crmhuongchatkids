import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { User } from "@/db/schema";
import { chiPhiUsd, chuCua, clientClaude } from "@/lib/ai/claude";
import { cauHinhHoiAi } from "@/lib/ai/hoi-ai";
import { bangDiemCskhTuan, bangDiemTuan } from "@/lib/bang-diem-tuan";
import { tinhDiem, tinhDiemCskh, tuanCua, tuanTruoc } from "@/lib/bang-diem-tuan-thuan";
import { phieuLead } from "@/lib/bao-cao-tong-the";
import { doanhThuDonTheoNgay } from "@/lib/doanh-thu-don";
import { formatMoney } from "@/lib/format";
import { tonKhoJob } from "@/lib/kho";
import { docKy, homNayVn } from "@/lib/ky-loc";
import { dsKhachNhac } from "@/lib/nhac-cham-hang";
import { NGUONG_MAC_DINH } from "@/lib/nhac-cham-hang-thuan";
import { donLechNguon } from "@/lib/nhanh-nguon-nhan-su";
import {
  batThuong,
  canRa,
  chonSapHet,
  loiSangMau,
  loiTuanMau,
  type DuLieuSang,
  type DuLieuTuan,
  type MucBatThuong,
  type SoNgay,
} from "@/lib/simi-bao-cao-thuan";
import { docNhanSuBanHang, soLieuBanHang } from "@/lib/so-lieu-ban-hang";
import { bamMucTieu, moTaMucTieuChoAi } from "@/lib/simi-muc-tieu";
import { keHoachMau } from "@/lib/simi-muc-tieu-thuan";
import { cteMapThe, THE_CHUAN } from "@/lib/the-pancake-nguoi";

// ════════════════════════════════════════════════════════════════════════════
// SIMI TỰ CHẠY THEO LỊCH (agent giai đoạn 3, 01/12/2026 — chủ: "làm cho a giai đoạn 2 và 3").
//  · Báo cáo sáng (7:30, thong-bao/quet.ts quetSimiBaoCaoSang): MỘT bản / job / ngày cho chủ + QL.
//  · Tổng kết tuần (thứ Hai 9h, quetSimiTuan): MỘT bản / nhân viên / job / tuần.
// Số do MÁY tính (lib báo cáo sẵn có); Claude chỉ viết nhận xét. AI lỗi / hết credit → lời mẫu.
// Không gửi SĐT sang AI. Dữ liệu cần rà chỉ BÁO, không tự sửa.
// ════════════════════════════════════════════════════════════════════════════

const ADMIN = { role: "admin" } as Pick<User, "role">;
const ngayTruoc = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

export type BaoCao = {
  id: number;
  projectId: number;
  userId: number | null;
  loai: "sang" | "tuan";
  ky: string;
  duLieu: DuLieuSang | DuLieuTuan;
  batThuong: MucBatThuong[];
  loiNhan: string;
  nhanXet: {
    nhanXet?: string[];
    viecNenLam?: string[];
    lamTot?: string[];
    canCaiThien?: string[];
    /** Bám mục tiêu (04/12/2026). */
    mucTieu?: string;
    keHoach?: { boPhan: string; viec: string[] }[];
  };
  coAi: boolean;
  taoLuc: string;
};

function tuDong(x: Record<string, unknown>): BaoCao {
  return {
    id: Number(x.id),
    projectId: Number(x.project_id),
    userId: x.user_id == null ? null : Number(x.user_id),
    loai: x.loai as "sang" | "tuan",
    ky: String(x.ky instanceof Date ? x.ky.toISOString() : x.ky).slice(0, 10),
    duLieu: x.du_lieu as DuLieuSang,
    batThuong: (x.bat_thuong ?? []) as MucBatThuong[],
    loiNhan: String(x.loi_nhan ?? ""),
    nhanXet: (x.nhan_xet ?? {}) as BaoCao["nhanXet"],
    coAi: Boolean(x.co_ai),
    taoLuc: new Date(x.tao_luc as string).toISOString(),
  };
}

async function goiAi(loiDan: string, duLieu: unknown, schema: Record<string, unknown>): Promise<{ j: Record<string, unknown>; model: string; usd: number } | null> {
  const ch = await cauHinhHoiAi();
  if (!ch.coKey) return null;
  try {
    const client = await clientClaude();
    const duPhong = ch.model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
    const m = await client.beta.messages.create({
      model: ch.model,
      max_tokens: 3000,
      ...duPhong,
      system: [{ type: "text", text: loiDan, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: JSON.stringify(duLieu) }],
      output_config: { effort: "low", format: { type: "json_schema", schema } },
    });
    if (m.stop_reason === "refusal") return null;
    return { j: JSON.parse(chuCua(m.content)) as Record<string, unknown>, model: ch.model, usd: chiPhiUsd(m.usage, false) };
  } catch (e) {
    console.error("simi báo cáo: AI lỗi, dùng lời mẫu:", e instanceof Error ? e.message.slice(0, 200) : e);
    return null;
  }
}

const mangChu = (v: unknown, n: number) =>
  (Array.isArray(v) ? v : []).map((x) => String(x).replaceAll("**", "").trim()).filter(Boolean).slice(0, n);

// ── BÁO CÁO SÁNG ──────────────────────────────────────────────────────────────
async function nvKhongHoatDong(projectId: number, from: Date, to: Date): Promise<string[]> {
  const ds = (await docNhanSuBanHang(projectId)).filter((d) => d.dangLam && d.userId != null);
  const r = await db.execute<{ ten: string }>(sql`
    with ${cteMapThe(ds)},
    nv as (
      select u.id, u.display_name from users u join project_members pm on pm.user_id = u.id and pm.project_id = ${projectId}
      where u.active and pm.role in ('sale', 'resale', 'cskh', 'sale_page')
    ),
    hd as (
      select a.user_id as uid from lead_activities a join leads l on l.id = a.lead_id
      where l.project_id = ${projectId} and a.created_at >= ${from} and a.created_at <= ${to}
      union select s.created_by from shipping_orders s
      where s.project_id = ${projectId} and s.created_at >= ${from} and s.created_at <= ${to}
      union select t.done_by from care_tasks t
      where t.project_id = ${projectId} and t.done_at >= ${from} and t.done_at <= ${to}
      union select m.gui_boi from conversation_messages m join conversations c on c.id = m.conversation_id
      where c.project_id = ${projectId} and m.gui_luc >= ${from} and m.gui_luc <= ${to} and m.gui_boi is not null
      union select n.user_id from shipping_orders s join nhan_su_ban_hang n on n.project_id = ${projectId} and n.user_id is not null
        and exists (select 1 from unnest(n.ten_nhanh) t where lower(btrim(t)) = lower(btrim(s.raw_response->'info'->>'saleName')))
      where s.project_id = ${projectId} and s.created_at >= ${from} and s.created_at <= ${to} and s.created_by is null
      union select mt.uid from conversations c cross join lateral unnest(c.nhan) x join map_the mt on mt.the = ${THE_CHUAN("x")}
      where c.project_id = ${projectId} and c.tin_cuoi_at >= ${from}
        and exists (select 1 from conversation_messages m where m.conversation_id = c.id and not m.tu_khach
                    and m.gui_luc >= ${from} and m.gui_luc <= ${to})
    )
    select nv.display_name as ten from nv where nv.id not in (select uid from hd where uid is not null) order by 1`);
  return r.rows.map((x) => x.ten);
}

export async function duLieuSang(projectId: number, ngay: string): Promise<DuLieuSang> {
  const ky = docKy("ngay", ngay);
  const ky7 = { from: docKy("ngay", ngayTruoc(ngay, 7)).from, to: docKy("ngay", ngayTruoc(ngay, 1)).to };
  const [theoNgay, huy, lead, demR, nvIm, kho, lech, so] = await Promise.all([
    doanhThuDonTheoNgay(projectId, ky7.from, ky.to, ADMIN),
    db.execute<{ ngay: string; n: number }>(sql`
      select to_char(created_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as ngay, count(*)::int as n
      from shipping_orders where project_id = ${projectId} and is_mock = false and status in ('huy', 'tra_hang')
        and created_at >= ${ky7.from} and created_at <= ${ky.to}
      group by 1`),
    phieuLead(projectId, ky, ADMIN),
    db.execute<{ hang_cho: number; qua_han: number; trung: number }>(sql`
      select
        (select count(*) from leads where project_id = ${projectId} and status = 'cho_chia' and an_luc is null and gop_vao is null)::int as hang_cho,
        (select count(*) from care_tasks t where t.project_id = ${projectId} and t.status = 'cho' and t.due_at < ${docKy("ngay", homNayVn()).from})::int as qua_han,
        (select count(*) from (
           select z.s9 from (
             select right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) as s9 from leads
             where project_id = ${projectId} and an_luc is null and gop_vao is null) z
           where length(z.s9) = 9 group by z.s9 having count(*) > 1) x)::int as trung`),
    nvKhongHoatDong(projectId, ky.from, ky.to),
    tonKhoJob(projectId).catch((e) => {
      console.error("simi báo cáo: đọc tồn kho lỗi:", e instanceof Error ? e.message.slice(0, 200) : e);
      return null;
    }),
    donLechNguon(ADMIN, 7, 500).then(async (ds) => {
      const ids = [...new Set(ds.map((d) => d.leadId).filter((x): x is number => x != null))];
      if (!ids.length) return 0;
      const r = await db.execute<{ id: number }>(sql`select id from leads where project_id = ${projectId} and id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
      const cua = new Set(r.rows.map((x) => Number(x.id)));
      return ds.filter((d) => d.leadId != null && cua.has(d.leadId)).length;
    }),
    soLieuBanHang(projectId, ky.from, ky.to, ADMIN),
  ]);
  const huyMap = new Map(huy.rows.map((r) => [r.ngay, Number(r.n)]));
  const lay = (d: string): SoNgay => ({
    soDon: theoNgay.get(d)?.soDon ?? 0,
    doanhThu: theoNgay.get(d)?.doanhThu ?? 0,
    huyHoan: huyMap.get(d) ?? 0,
  });
  const bay = Array.from({ length: 7 }, (_, i) => lay(ngayTruoc(ngay, i + 1)));
  const tb = (k: keyof SoNgay) => Math.round((10 * bay.reduce((t, x) => t + x[k], 0)) / 7) / 10;
  const dem = demR.rows[0];
  return {
    ngay,
    homQua: lay(ngay),
    tb7: { soDon: tb("soDon"), doanhThu: Math.round(tb("doanhThu")), huyHoan: tb("huyHoan") },
    leadMoi: lead.tatCa,
    hangCho: Number(dem?.hang_cho ?? 0),
    viecQuaHan: Number(dem?.qua_han ?? 0),
    nvKhongHoatDong: nvIm,
    khoSapHet: kho ? chonSapHet(kho.ds) : [],
    duLieuBan: {
      khachTrung: Number(dem?.trung ?? 0),
      donLechNguon: lech,
      tenNhanhChuaNoi: so.chuaNoi.nhanh.slice(0, 5).map((x) => ({ ten: x.ten, soDon: x.soDon })),
      theChuaNoi: so.chuaNoi.the.filter((x) => x.soHoiThoai >= 3).slice(0, 5),
    },
  };
}

const SCHEMA_SANG = {
  type: "object",
  properties: {
    loiNhan: { type: "string" },
    nhanXet: { type: "array", items: { type: "string" } },
    viecNenLam: { type: "array", items: { type: "string" } },
    mucTieu: { type: "string" },
    keHoach: {
      type: "array",
      items: {
        type: "object",
        properties: { boPhan: { type: "string" }, viec: { type: "array", items: { type: "string" } } },
        required: ["boPhan", "viec"],
        additionalProperties: false,
      },
    },
  },
  required: ["loiNhan", "nhanXet", "viecNenLam", "mucTieu", "keHoach"],
  additionalProperties: false,
} as const;

const LOI_DAN_SANG = `Bạn là SIMI, trợ lý vận hành của chủ shop Hương Chất Kids. Mỗi sáng bạn gửi chủ và quản lý một báo cáo ngắn về NGÀY HÔM QUA của một job bán hàng. Bạn nhận dữ liệu máy đã tính: số hôm qua, trung bình 7 ngày trước, danh sách bất thường (máy đã phát hiện), dữ liệu cần rà.

Viết:
- loiNhan: 2–3 câu tổng quan hôm qua, có so với trung bình 7 ngày (nêu % tăng/giảm khi rõ). Giọng gọn, như trợ lý báo sếp, xưng "em", gọi "anh/chị".
- nhanXet: 0–4 ý nhận xét CÓ CĂN CỨ trên số liệu (ví dụ nguyên nhân có thể của doanh thu giảm khi dữ liệu gợi ý, mức độ của bất thường). Không lặp lại nguyên văn danh sách bất thường.
- viecNenLam: 1–4 việc cụ thể nên làm hôm nay (ai/cái gì), xếp việc gấp trước.

QUY TẮC: Chỉ dựa trên số được đưa, không bịa số, không đoán lý do ngoài dữ liệu (nói "cần kiểm tra" nếu chưa rõ). Tiền viết dạng 1.234.000đ. Không markdown.
- Thẻ Pancake trạng thái (đã lên đơn, đang tư vấn, chưa vào đơn…) KHÔNG phải người: đừng bảo nối vào bảng nhân sự, chỉ nhắc đội gắn thêm thẻ tên người nhận.
- Hàng chờ lớn có thể gồm khách nhắn page cũ chưa từng chia: gợi ý chia phần mới nhất trước, không bảo chia hết.

BÁM MỤC TIÊU (có khi dữ liệu có "mucTieu"; không có thì mucTieu = "" và keHoach = []):
- mucTieu: 2–3 câu: tháng đã đạt bao nhiêu % mục tiêu so với mức lẽ ra phải đạt tới hôm qua, giữ nhịp hiện tại thì cuối tháng về đâu (thiếu/vượt bao nhiêu), chỉ tiêu HÔM NAY là bao nhiêu, hôm qua đạt bao nhiêu % bình quân ngày; một câu về năm nếu có mục tiêu năm.
- keHoach: mỗi bộ phận ĐANG THIẾU chỉ tiêu (boPhan đúng tên trong dữ liệu: Website, Resale, CSKH, Sale Page, Shopee, Khác) một mục, 2–4 việc cụ thể để kéo doanh thu HÔM NAY và tuần này. Việc đầu tiên luôn nêu số cần mỗi ngày của bộ phận đó. Các việc sau dựa vào "donBay" (số khách/việc đang chờ = tiền đang nằm sẵn): Sale Page ← khách chốt chưa lên đơn, khách inbox tiềm năng, khách đang chờ trả lời; Resale ← hàng chờ chia, khách có hạng lâu chưa mua; CSKH ← việc chăm đến hạn/quá hạn, khách sắp lên hạng; Website ← đơn web chưa lên; thêm "Kho" nếu có mã bán chạy sắp hết. Bộ phận đang theo kịp hoặc vượt mức "lẽ ra" thì KHÔNG lập kế hoạch (có thể nhắc một câu giữ nhịp trong mucTieu). Chỉ tiêu bộ phận là đề xuất của máy theo tỉ trọng 3 tháng trước — gọi là "chỉ tiêu đề xuất".
- Không bịa chương trình khuyến mãi, giá, sản phẩm không có trong dữ liệu; có thể gợi ý dạng việc ("gọi lại", "nhắn lại", "lên đơn ngay", "mời mua thêm để lên hạng").`;

export async function docBaoCaoSang(projectId: number, ngay: string): Promise<BaoCao | null> {
  const r = await db.execute(sql`select * from simi_bao_cao where project_id = ${projectId} and user_id is null and loai = 'sang' and ky = ${ngay}::date`);
  return r.rows[0] ? tuDong(r.rows[0] as Record<string, unknown>) : null;
}

/** Lập (hoặc trả bản đã có) báo cáo sáng của job cho ngày `ngay` (thường là hôm qua). */
export async function taoBaoCaoSang(projectId: number, ngay: string): Promise<{ bc: BaoCao; moi: boolean }> {
  const cu = await docBaoCaoSang(projectId, ngay);
  if (cu) return { bc: cu, moi: false };
  const d0 = await duLieuSang(projectId, ngay);
  // Bám mục tiêu (04/12/2026): số tới hết `ngay` (hôm qua) → chỉ tiêu cho ngày sau đó (hôm nay).
  const mt = await bamMucTieu(projectId, ngayTruoc(ngay, -1), {
    hangCho: d0.hangCho,
    viecQuaHan: d0.viecQuaHan,
    khoSapHet: d0.khoSapHet.length,
  }).catch((e) => {
    console.error("simi báo cáo: bám mục tiêu lỗi:", e instanceof Error ? e.message.slice(0, 200) : e);
    return null;
  });
  const d: DuLieuSang = { ...d0, mucTieu: mt };
  const bt = batThuong(d);
  const ra = canRa(d);
  const ai = await goiAi(
    LOI_DAN_SANG,
    {
      ngay: d.ngay,
      homQua: { ...d.homQua, doanhThu: formatMoney(d.homQua.doanhThu) },
      trungBinh7NgayTruoc: { ...d.tb7, doanhThu: formatMoney(d.tb7.doanhThu) },
      leadMoiHomQua: d.leadMoi,
      hangChoChuaChia: d.hangCho,
      viecChamQuaHan: d.viecQuaHan,
      batThuong: bt.map((b) => b.noiDung),
      duLieuCanRa: ra,
      ...(mt?.mucTieu ? { mucTieu: moTaMucTieuChoAi(mt) } : {}),
    },
    SCHEMA_SANG,
  );
  const loiNhan = (ai ? String(ai.j.loiNhan ?? "").replaceAll("**", "").trim() : "") || loiSangMau(d, bt);
  const keHoachAi = (Array.isArray(ai?.j.keHoach) ? (ai.j.keHoach as { boPhan?: unknown; viec?: unknown }[]) : [])
    .map((k) => ({ boPhan: String(k.boPhan ?? "").trim(), viec: mangChu(k.viec, 4) }))
    .filter((k) => k.boPhan && k.viec.length)
    .slice(0, 7);
  const nhanXet = {
    nhanXet: mangChu(ai?.j.nhanXet, 4),
    viecNenLam: mangChu(ai?.j.viecNenLam, 4),
    mucTieu: mt?.mucTieu ? String(ai?.j.mucTieu ?? "").replaceAll("**", "").trim() : "",
    keHoach: mt?.mucTieu ? (keHoachAi.length ? keHoachAi : keHoachMau(mt)) : [],
  };
  const r = await db.execute(sql`
    insert into simi_bao_cao (project_id, user_id, loai, ky, du_lieu, bat_thuong, loi_nhan, nhan_xet, co_ai, model, chi_phi_usd)
    values (${projectId}, null, 'sang', ${ngay}::date, ${JSON.stringify({ ...d, canRa: ra })}::jsonb, ${JSON.stringify(bt)}::jsonb,
            ${loiNhan}, ${JSON.stringify(nhanXet)}::jsonb, ${Boolean(ai)}, ${ai?.model ?? null}, ${(ai?.usd ?? 0).toFixed(4)})
    on conflict do nothing returning *`);
  if (r.rows[0]) return { bc: tuDong(r.rows[0] as Record<string, unknown>), moi: true };
  return { bc: (await docBaoCaoSang(projectId, ngay))!, moi: false };
}

/** Job cần báo cáo sáng hôm nay mà chưa báo (có khách, có ít nhất một admin/QL nhận). */
export async function jobCanBaoCaoSang(ngay: string, gioiHan: number): Promise<{ projectId: number; ten: string }[]> {
  const r = await db.execute<{ id: number; name: string }>(sql`
    select p.id, p.name from projects p
    where exists (select 1 from shipping_orders s where s.project_id = p.id and s.created_at >= now() - interval '30 days')
      and not exists (select 1 from simi_bao_cao b where b.project_id = p.id and b.user_id is null and b.loai = 'sang'
                        and b.ky = ${ngay}::date and b.da_bao)
    order by p.id limit ${gioiHan}`);
  return r.rows.map((x) => ({ projectId: Number(x.id), ten: x.name }));
}

/** Người nhận báo cáo sáng của job: admin + QL là thành viên job. */
export async function nguoiNhanBaoCaoSang(projectId: number): Promise<number[]> {
  const r = await db.execute<{ id: number }>(sql`
    select u.id from users u where u.active and (u.role = 'admin' or (u.role = 'ql' and exists (
      select 1 from project_members pm where pm.user_id = u.id and pm.project_id = ${projectId})))`);
  return r.rows.map((x) => Number(x.id));
}

export async function danhDauBaoCao(id: number): Promise<void> {
  await db.execute(sql`update simi_bao_cao set da_bao = true where id = ${id}`);
}

// ── TỔNG KẾT TUẦN TỪNG NHÂN VIÊN ───────────────────────────────────────────────
const SCHEMA_TUAN = {
  type: "object",
  properties: {
    loiNhan: { type: "string" },
    lamTot: { type: "array", items: { type: "string" } },
    canCaiThien: { type: "array", items: { type: "string" } },
  },
  required: ["loiNhan", "lamTot", "canCaiThien"],
  additionalProperties: false,
} as const;

const LOI_DAN_TUAN = `Bạn là SIMI, trợ lý của đội bán hàng shop Hương Chất Kids. Mỗi thứ Hai bạn gửi từng nhân viên một bản tổng kết tuần trước của CHÍNH họ. Dữ liệu máy đã tính: điểm tuần (0–100), thứ hạng trong đội, điểm tuần trước, các chỉ số, và khách lâu chưa được chăm.

Viết:
- loiNhan: 2–3 câu gọi đúng tên, ấm áp, khích lệ nhưng thẳng thắn: kết quả tuần, so tuần trước.
- lamTot: 1–3 điều làm tốt, dựa đúng chỉ số cao.
- canCaiThien: 1–3 điều cần cải thiện tuần này, cụ thể, có thể làm được (ví dụ "trả lời khách trong 24 giờ", "làm việc D đúng hạn", "chăm lại các khách bên dưới").

QUY TẮC: Chỉ dựa trên số được đưa, không bịa. Không so sánh hay nêu tên đồng nghiệp. Không markdown. Không nhắc số tiền của từng khách.`;

type BangTuan = Awaited<ReturnType<typeof bangTuan>>;
const nhoBang = new Map<string, Promise<BangTuan>>();

async function bangTuan(projectId: number, tu: string) {
  const t = tuanCua(tu);
  const tr = tuanCua(tuanTruoc(t.tu));
  const [page, pageTr, cham, chamTr] = await Promise.all([
    bangDiemTuan(projectId, t.from, t.to),
    bangDiemTuan(projectId, tr.from, tr.to),
    bangDiemCskhTuan(projectId, t.from, t.to),
    bangDiemCskhTuan(projectId, tr.from, tr.to),
  ]);
  return {
    nhan: t.nhan,
    page: tinhDiem(page.dong),
    pageTr: new Map(tinhDiem(pageTr.dong).map((d) => [d.userId, d.diem])),
    cham: tinhDiemCskh(cham),
    chamTr: new Map(tinhDiemCskh(chamTr).map((d) => [d.userId, d.diem])),
  };
}

/** Bảng điểm 2 đội của tuần — nhớ trong tiến trình theo (job, tuần) để cron không tính lại cho từng người. */
function bangTuanNho(projectId: number, tu: string): Promise<BangTuan> {
  const k = `${projectId}:${tu}`;
  let p = nhoBang.get(k);
  if (!p) {
    p = bangTuan(projectId, tu);
    nhoBang.set(k, p);
    if (nhoBang.size > 20) nhoBang.delete(nhoBang.keys().next().value!);
    p.catch(() => nhoBang.delete(k));
  }
  return p;
}

export async function duLieuTuan(user: Pick<User, "id" | "displayName">, projectId: number, tu: string): Promise<DuLieuTuan | null> {
  const b = await bangTuanNho(projectId, tu);
  const iP = b.page.findIndex((d) => d.userId === user.id);
  const iC = b.cham.findIndex((d) => d.userId === user.id);
  if (iP < 0 && iC < 0) return null;
  let base: Omit<DuLieuTuan, "khachBoQuen" | "tuan" | "ten">;
  if (iP >= 0) {
    const d = b.page[iP];
    base = {
      doi: "page",
      diem: d.diem,
      hang: iP + 1,
      tong: b.page.length,
      diemTuanTruoc: b.pageTr.get(user.id) ?? null,
      chiSo: {
        "Doanh thu": formatMoney(d.doanhThu),
        "Số đơn": String(d.soDon),
        "Hội thoại nhận": String(d.hoiThoai),
        "Tỉ lệ ra đơn": d.tiLeDon == null ? "—" : `${d.tiLeDon}%`,
        "% xin được SĐT": d.pctSdt == null ? "—" : `${d.pctSdt}%`,
        "Khách bị bỏ quá 24 giờ": String(d.boSot),
        "Đơn huỷ/hoàn": String(d.huyHoan),
      },
    };
  } else {
    const d = b.cham[iC];
    base = {
      doi: "cham",
      diem: d.diem,
      hang: iC + 1,
      tong: b.cham.length,
      diemTuanTruoc: b.chamTr.get(user.id) ?? null,
      chiSo: {
        "Doanh thu": formatMoney(d.doanhThu),
        "Số đơn": String(d.soDon),
        "Khách đã chăm": String(d.khachCham),
        "Việc D đúng hạn": d.pctDungHan == null ? "—" : `${d.pctDungHan}% (${d.viecDungHan}/${d.viecDenHan})`,
        "Khách nhận · đã chăm": `${d.nhan} · ${d.daCham}`,
        "Đơn huỷ/hoàn": String(d.huyHoan),
      },
    };
  }
  const nhac = await dsKhachNhac(projectId, NGUONG_MAC_DINH, { chiCua: user.id });
  const khachBoQuen = nhac
    .filter((k) => k.lauChuaCham)
    .sort((a, c) => (c.soNgayCham ?? 9999) - (a.soNgayCham ?? 9999))
    .slice(0, 5)
    .map((k) => ({ maKhach: k.leadId, ten: k.ten, hang: k.hang?.ten ?? null, soNgayMua: k.soNgayMua, soNgayCham: k.soNgayCham }));
  return { ...base, tuan: b.nhan, ten: user.displayName, khachBoQuen };
}

export async function docBaoCaoTuan(userId: number, projectId: number, tu: string): Promise<BaoCao | null> {
  const r = await db.execute(sql`select * from simi_bao_cao where project_id = ${projectId} and user_id = ${userId} and loai = 'tuan' and ky = ${tu}::date`);
  return r.rows[0] ? tuDong(r.rows[0] as Record<string, unknown>) : null;
}

/** Lập (hoặc trả bản đã có) tổng kết tuần `tu` (thứ Hai) cho một nhân viên; null = người không có trong bảng điểm. */
export async function taoBaoCaoTuan(user: Pick<User, "id" | "displayName">, projectId: number, tu: string): Promise<{ bc: BaoCao; moi: boolean } | null> {
  const cu = await docBaoCaoTuan(user.id, projectId, tu);
  if (cu) return { bc: cu, moi: false };
  const d = await duLieuTuan(user, projectId, tu);
  if (!d) return null;
  const ai = await goiAi(
    LOI_DAN_TUAN,
    {
      nhanVien: d.ten,
      tuan: d.tuan,
      doi: d.doi === "page" ? "Sale page (chat page)" : "CSKH & Resale (chăm khách được giao)",
      diem: d.diem,
      xepHang: `${d.hang}/${d.tong}`,
      diemTuanTruoc: d.diemTuanTruoc,
      chiSo: d.chiSo,
      khachLauChuaCham: d.khachBoQuen.map((k) => ({ ten: k.ten, hang: k.hang, soNgayChuaMua: k.soNgayMua, soNgayChuaCham: k.soNgayCham })),
    },
    SCHEMA_TUAN,
  );
  const loiNhan = (ai ? String(ai.j.loiNhan ?? "").replaceAll("**", "").trim() : "") || loiTuanMau(d);
  const nhanXet = { lamTot: mangChu(ai?.j.lamTot, 3), canCaiThien: mangChu(ai?.j.canCaiThien, 3) };
  const r = await db.execute(sql`
    insert into simi_bao_cao (project_id, user_id, loai, ky, du_lieu, loi_nhan, nhan_xet, co_ai, model, chi_phi_usd)
    values (${projectId}, ${user.id}, 'tuan', ${tu}::date, ${JSON.stringify(d)}::jsonb, ${loiNhan}, ${JSON.stringify(nhanXet)}::jsonb,
            ${Boolean(ai)}, ${ai?.model ?? null}, ${(ai?.usd ?? 0).toFixed(4)})
    on conflict do nothing returning *`);
  if (r.rows[0]) return { bc: tuDong(r.rows[0] as Record<string, unknown>), moi: true };
  const daCo = await docBaoCaoTuan(user.id, projectId, tu);
  return daCo ? { bc: daCo, moi: false } : null;
}

/** Nhân viên đội bán (đang làm) × job chưa nhận tổng kết tuần `tu`. Người không có trong bảng điểm được ghi bỏ qua ở lớp gọi. */
export async function canBaoCaoTuan(tu: string, gioiHan: number, boQua: Set<string>): Promise<{ user: Pick<User, "id" | "displayName">; projectId: number }[]> {
  const r = await db.execute<{ id: number; ten: string; project_id: number }>(sql`
    select u.id, u.display_name as ten, pm.project_id from users u join project_members pm on pm.user_id = u.id
    where u.active and u.role in ('sale', 'resale', 'cskh', 'sale_page')
      and not exists (select 1 from simi_bao_cao b where b.user_id = u.id and b.project_id = pm.project_id
                        and b.loai = 'tuan' and b.ky = ${tu}::date and b.da_bao)
    order by u.id, pm.project_id`);
  return r.rows
    .filter((x) => !boQua.has(`${x.id}:${x.project_id}`))
    .slice(0, gioiHan)
    .map((x) => ({ user: { id: Number(x.id), displayName: x.ten }, projectId: Number(x.project_id) }));
}

/** Báo cáo tuần gần đây của một người (trang /bao-cao-simi), hoặc của cả job (quản lý). */
export async function dsBaoCaoTuan(projectId: number, userId: number | null, gioiHan = 12): Promise<(BaoCao & { tenNguoi: string })[]> {
  const r = await db.execute(sql`
    select b.*, u.display_name as ten_nguoi from simi_bao_cao b join users u on u.id = b.user_id
    where b.project_id = ${projectId} and b.loai = 'tuan' ${userId == null ? sql`` : sql`and b.user_id = ${userId}`}
    order by b.ky desc, u.display_name limit ${gioiHan}`);
  return r.rows.map((x) => ({ ...tuDong(x as Record<string, unknown>), tenNguoi: String((x as Record<string, unknown>).ten_nguoi) }));
}

export async function dsBaoCaoSang(projectId: number, gioiHan = 7): Promise<BaoCao[]> {
  const r = await db.execute(sql`
    select * from simi_bao_cao where project_id = ${projectId} and user_id is null and loai = 'sang' order by ky desc limit ${gioiHan}`);
  return r.rows.map((x) => tuDong(x as Record<string, unknown>));
}
