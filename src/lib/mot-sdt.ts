import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { leadActivities, leads, users } from "@/db/schema";
import { guiThongBao } from "@/lib/thong-bao/gui";
import { chonHoSoChinh, quyetDinhNoi, THE_KHACH_CU_QUAY_LAI } from "@/lib/mot-sdt-thuan";

// ════════════════════════════════════════════════════════════════════════════
// MỘT SĐT = MỘT HỒ SƠ (08/11/2026). Mọi đường tạo khách (landing, web, page, thêm tay) gọi
// `timHoSoChinh` trước: đã có hồ sơ cùng 9 số cuối trong job → KHÔNG tạo hồ sơ mới để chia cho người
// khác. Landing / web vẫn ghi một dòng PHỤ (`gop_vao` = hồ sơ chính) để báo cáo quảng cáo và tab
// Đơn website còn đủ, nhưng dòng phụ không hiện ở danh sách làm việc (lib/khach-an.ts).
// `noiVaoHoSo` áp luật chủ chọn: giữ người đang chăm + báo họ; không ai giữ → về hàng chờ (chưa mua)
// hoặc gắn thẻ "Khách cũ quay lại" + báo QL (đã mua). Khách đang ở kho loại thì tự ra.
// ════════════════════════════════════════════════════════════════════════════

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Ket = typeof db | Tx;

const SDT9 = sql.raw("right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9)");

export function duoi9(sdt: string): string {
  const d = (sdt ?? "").replace(/\D/g, "");
  return d.length >= 9 ? d.slice(-9) : "";
}

export type HoSoChinh = { id: number; name: string; status: string; khoLoai: boolean; nguoiGiu: string | null };

/** Hồ sơ chính của SĐT trong job (bỏ hồ sơ phụ + hồ sơ admin đã ẩn). null = số mới. */
export async function timHoSoChinh(k: Ket, projectId: number, sdt: string): Promise<HoSoChinh | null> {
  const d9 = duoi9(sdt);
  if (!d9) return null;
  const r = await k.execute<{
    id: number;
    name: string;
    status: string;
    kho_loai: boolean;
    co_giu: boolean;
    co_don: boolean;
    created_at: string;
    nguoi_giu: string | null;
  }>(sql`
    select l.id, l.name, l.status::text as status, l.kho_loai_luc is not null as kho_loai, l.created_at,
           ((l.resale_user_id is not null and coalesce(ur.active, false))
             or (l.assigned_to is not null and coalesce(ua.active, false) and l.status in ('moi','dang_goi','hen_lai','chot'))) as co_giu,
           exists (select 1 from shipping_orders s where s.lead_id = l.id and s.is_mock = false) as co_don,
           coalesce(case when coalesce(ur.active, false) then ur.display_name end,
                    case when coalesce(ua.active, false) and l.status in ('moi','dang_goi','hen_lai','chot') then ua.display_name end) as nguoi_giu
    from leads l
    left join users ua on ua.id = l.assigned_to
    left join users ur on ur.id = l.resale_user_id
    where l.project_id = ${projectId} and ${SDT9} = ${d9} and l.gop_vao is null and l.an_luc is null`);
  const chon = chonHoSoChinh(
    r.rows.map((x) => ({ ...x, id: Number(x.id), coNguoiGiu: x.co_giu, coDon: x.co_don, taoLuc: new Date(x.created_at) })),
  );
  return chon ? { id: chon.id, name: chon.name, status: chon.status, khoLoai: chon.kho_loai, nguoiGiu: chon.nguoi_giu } : null;
}

export type KetQuaNoi = {
  hoSoId: number;
  ten: string;
  nguoiGiu: number[];
  khachCuQuayLai: boolean;
  veHangCho: boolean;
  tieuDe: string;
  noiDung: string;
};

/**
 * Khách đã có hồ sơ liên hệ lại (`nguon`: "web" | "landing" | "page" | …). Chạy TRONG transaction của
 * đường tạo khách; thông báo gửi sau (`baoSauNoi`) để không giữ khoá lâu.
 */
export async function noiVaoHoSo(
  tx: Ket,
  hoSoId: number,
  vao: { nguon: string; ghiChu: string; the?: string; tieuDe: string },
): Promise<KetQuaNoi | null> {
  const r = await tx
    .select({
      id: leads.id,
      name: leads.name,
      status: leads.status,
      assignedTo: leads.assignedTo,
      resaleUserId: leads.resaleUserId,
      khoLoaiLuc: leads.khoLoaiLuc,
      saleConLam: sql<boolean>`coalesce((select u.active from users u where u.id = ${leads.assignedTo}), false)`,
      cskhConLam: sql<boolean>`coalesce((select u.active from users u where u.id = ${leads.resaleUserId}), false)`,
    })
    .from(leads)
    .where(eq(leads.id, hoSoId))
    .for("update");
  const h = r[0];
  if (!h) return null;
  const qd = quyetDinhNoi({ ...h, status: h.status });
  const bayGio = new Date();
  const nk: string[] = [`🔁 Khách quay lại qua ${vao.nguon}: ${vao.ghiChu}`.slice(0, 2000)];
  const doi: Partial<typeof leads.$inferInsert> = { updatedAt: bayGio };

  if (h.khoLoaiLuc) {
    Object.assign(doi, { khoLoaiLuc: null, khoLoaiLyDo: null, khoLoaiBoi: null });
    nk.push(`Tự ra khỏi kho loại — khách liên hệ lại qua ${vao.nguon}.`);
  }
  if (qd.veHangCho) {
    Object.assign(doi, { status: "cho_chia", assignedTo: null, assignedAt: null, henLaiAt: null });
    nk.push("Không ai đang giữ khách → về hàng chờ chia.");
  } else {
    if (qd.saleGiu && h.status === "hen_lai") doi.henLaiAt = bayGio;
    if (qd.cskhGiu) doi.resaleNextAt = bayGio;
  }
  const the = [vao.the, qd.khachCuQuayLai ? THE_KHACH_CU_QUAY_LAI : null].filter((x): x is string => !!x);
  await tx
    .update(leads)
    .set({
      ...doi,
      ...(the.length
        ? { nhan: sql`array(select distinct x from unnest(coalesce(${leads.nhan}, '{}'::text[]) || array[${sql.join(the.map((t) => sql`${t}`), sql`, `)}]::text[]) x)` }
        : {}),
    })
    .where(eq(leads.id, hoSoId));
  await tx.insert(leadActivities).values(nk.map((content) => ({ leadId: hoSoId, userId: null, type: "note" as const, content })));
  return {
    hoSoId,
    ten: h.name,
    nguoiGiu: qd.nguoiGiu,
    khachCuQuayLai: qd.khachCuQuayLai,
    veHangCho: qd.veHangCho,
    tieuDe: vao.tieuDe,
    noiDung: vao.ghiChu,
  };
}

/** Báo người đang giữ khách; khách cũ không ai giữ → báo admin + QL của job (trừ khi `boQuaQl`). */
export async function baoSauNoi(projectId: number, kq: KetQuaNoi | null, opts: { boQuaQl?: boolean } = {}) {
  if (!kq) return;
  try {
    let nhan = kq.nguoiGiu;
    if (!nhan.length && kq.khachCuQuayLai && !opts.boQuaQl) {
      const ql = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.active, true),
            sql`(${users.role} = 'admin' or (${users.role} = 'ql' and exists (
              select 1 from project_members pm where pm.user_id = ${users.id} and pm.project_id = ${projectId})))`,
          ),
        );
      nhan = ql.map((u) => u.id);
    }
    if (!nhan.length) return;
    await guiThongBao(
      nhan.map((userId) => ({
        userId,
        noiDung: {
          tieuDe: kq.tieuDe,
          noiDung: `${kq.ten.slice(0, 60)}${kq.nguoiGiu.length ? "" : " (chưa ai chăm — cần chia)"} — ${kq.noiDung.slice(0, 120)}`,
          url: `/lead/${kq.hoSoId}`,
          tag: `quay-lai-${kq.hoSoId}`,
        },
      })),
      "chia_khach",
    );
  } catch (e) {
    console.error("[mot-sdt] báo người giữ khách lỗi", (e as Error).message);
  }
}
