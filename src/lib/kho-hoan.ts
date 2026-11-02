import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { dongSpSql, maDongSql, slDongSql } from "@/lib/tien-hang-don";
import { MA_CHO_NHAN_HOAN, MA_DANG_HOAN, MA_HUY_TRUOC_GIAO } from "@/lib/kho-crm";

// ════════════════════════════════════════════════════════════════════════════
// HÀNG HOÀN / HUỶ SAU ĐÓNG GÓI (02/11/2026 — chủ duyệt đề xuất, migration 0094):
//   · Huỷ TRƯỚC khi giao bên vận chuyển (Khách / Hệ thống huỷ, Hết hàng) → hàng chưa rời kho: kho-crm.ts tự
//     thôi trừ, không qua đây.
//   · Thất bại / Đang chuyển hoàn / Xác nhận hoàn → "Đang hoàn về": vẫn trừ, chỉ theo dõi (nhắc > 7 ngày).
//   · Đã chuyển hoàn / Hãng vận chuyển huỷ → "Chờ nhận hàng hoàn": vẫn trừ tới khi kho bấm Nhận hàng —
//     tách nhập lại (cộng tồn, kho_nhap loai 'hoan') / lỗi (không cộng) / thiếu. Nhắc > 3 ngày.
//   · Đơn đóng gói TRƯỚC 02/11 (cho_giao, chưa từng trừ): huỷ hay hoàn đều vào "Chờ nhận" — hàng của chúng đã
//     rời kệ trước kiểm kê, về lại thì cộng khi kho xác nhận.
// Chỉ đơn có trong sổ xuất kho (không "trước mốc") VÀ tạo sau mốc reset → đơn hoàn từ trước khi bật sổ không bị
// cộng lần hai (89 đơn Shopee tháng 7–8 kẹt "Đang chuyển hoàn" trên Nhanh — hàng thật đã nằm trong kiểm kê 28/10).
// ════════════════════════════════════════════════════════════════════════════

export type DongHoan = { pid: number; ten: string; ma: string | null; sl: number };
export type DonHoan = {
  nguon: "don" | "san";
  donId: number;
  maDon: string;
  khach: string | null;
  sdt: string | null;
  maTrangThai: number | null;
  /** Lần cuối đơn đổi trạng thái (≈ lúc vào trạng thái hiện tại). */
  doiLuc: string;
  soNgay: number;
  dong: DongHoan[];
};
export type DongDaNhan = {
  maDon: string;
  ten: string;
  ma: string | null;
  slTra: number;
  slNhap: number;
  slLoi: number;
  slThieu: number;
  ghiChu: string | null;
  boi: string | null;
  luc: string;
};

const ds = (a: number[]) => sql.raw(`(${a.join(",")})`);

/** Đơn đang hoàn về + chờ nhận của một cửa hàng (đã có mốc). */
export async function dsDonHoan(khoa: string): Promise<{ choNhan: DonHoan[]; dangVe: DonHoan[] }> {
  const r = await db.execute<{
    nguon: "don" | "san"; don_id: number; ma_don: string | null; khach: string | null; sdt: string | null; ma_tt: number | null;
    doi_luc: string; cho_giao: boolean; pid: string | null; ten_dong: string | null; sl: string;
  }>(sql`
    with don as (
      select 'don'::text as nguon, s.id as don_id, s.nhanh_order_id as ma_don, s.customer_name as khach, s.customer_mobile as sdt,
             s.nhanh_trang_thai as ma_tt, s.updated_at as doi_luc, g.cho_giao
      from kho_don_giao g join shipping_orders s on g.nguon = 'don' and s.id = g.don_id
      where g.khoa = ${khoa} and not g.truoc_moc and s.created_at >= (select moc_luc from kho_moc where khoa = ${khoa})
        and (s.nhanh_trang_thai in ${ds([...MA_CHO_NHAN_HOAN, ...MA_DANG_HOAN])} or (g.cho_giao and s.nhanh_trang_thai in ${ds(MA_HUY_TRUOC_GIAO)}))
      union all
      select 'san', d.id, coalesce(d.ma_san, d.nhanh_order_id::text), 'Shopee', null, d.trang_thai_nhanh, d.updated_at, g.cho_giao
      from kho_don_giao g join don_san d on g.nguon = 'san' and d.id = g.don_id
      where g.khoa = ${khoa} and not g.truoc_moc and d.tao_luc >= (select moc_luc from kho_moc where khoa = ${khoa})
        and (d.trang_thai_nhanh in ${ds([...MA_CHO_NHAN_HOAN, ...MA_DANG_HOAN])} or (g.cho_giao and d.trang_thai_nhanh in ${ds(MA_HUY_TRUOC_GIAO)}))
    ), chua as (
      select * from don x
      where not exists (select 1 from kho_nhan_hoan h where h.khoa = ${khoa} and h.nguon = x.nguon and h.don_id = x.don_id)
    )
    select c.*, l.pid, coalesce(np.name, l.ten) as ten_dong, l.sl
    from chua c
    cross join lateral (
      select ${maDongSql("p")} as pid, coalesce(p->>'productName', p->>'name') as ten, ${slDongSql("p")} as sl
      from shipping_orders s, jsonb_array_elements(${dongSpSql("s")}) p where c.nguon = 'don' and s.id = c.don_id
      union all
      select p->>'id', coalesce(p->>'ten', p->>'name'), coalesce((p->>'sl')::numeric, 0)
      from don_san d, jsonb_array_elements(d.san_pham) p where c.nguon = 'san' and d.id = c.don_id
    ) l
    left join nhanh_products np on np.business_id = ${khoa} and np.nhanh_id::text = l.pid
    order by c.doi_luc`);
  const theo = new Map<string, DonHoan & { choGiao: boolean }>();
  for (const x of r.rows) {
    const k = `${x.nguon}:${x.don_id}`;
    let d = theo.get(k);
    if (!d) {
      const doi = new Date(x.doi_luc).toISOString();
      d = {
        nguon: x.nguon,
        donId: Number(x.don_id),
        maDon: x.ma_don ?? `#${x.don_id}`,
        khach: x.khach,
        sdt: x.sdt,
        maTrangThai: x.ma_tt == null ? null : Number(x.ma_tt),
        doiLuc: doi,
        soNgay: Math.max(0, Math.floor((Date.now() - Date.parse(doi)) / 86_400_000)),
        dong: [],
        choGiao: Boolean(x.cho_giao),
      };
      theo.set(k, d);
    }
    const pid = Number(x.pid);
    const sl = Math.round(Number(x.sl) || 0);
    if (!Number.isInteger(pid) || pid <= 0 || sl <= 0) continue;
    const co = d.dong.find((y) => y.pid === pid);
    if (co) co.sl += sl;
    else d.dong.push({ pid, ten: x.ten_dong ?? `SP ${pid}`, ma: null, sl });
  }
  const tat = [...theo.values()];
  const dangVe = tat.filter((d) => d.maTrangThai != null && MA_DANG_HOAN.includes(d.maTrangThai));
  const choNhan = tat.filter((d) => !dangVe.includes(d) && d.dong.length > 0);
  return { choNhan, dangVe };
}

/** Hàng hoàn đã nhận gần đây (để xem lại lỗi / thiếu). */
export async function dsDaNhanHoan(khoa: string, ngay = 30): Promise<DongDaNhan[]> {
  const r = await db.execute<{
    ma_don: string | null; ten: string | null; ma: string | null; sl_tra: number; sl_nhap: number; sl_loi: number; sl_thieu: number;
    ghi_chu: string | null; boi: string | null; luc: string; pid: number;
  }>(sql`
    select coalesce(s.nhanh_order_id, d.ma_san, h.don_id::text) as ma_don, p.name as ten, p.code as ma, h.nhanh_product_id as pid,
           h.sl_tra, h.sl_nhap, h.sl_loi, h.sl_thieu, h.ghi_chu, u.display_name as boi, h.luc
    from kho_nhan_hoan h
    left join shipping_orders s on h.nguon = 'don' and s.id = h.don_id
    left join don_san d on h.nguon = 'san' and d.id = h.don_id
    left join nhanh_products p on p.business_id = h.khoa and p.nhanh_id = h.nhanh_product_id
    left join users u on u.id = h.boi
    where h.khoa = ${khoa} and h.luc >= now() - make_interval(days => ${ngay})
    order by h.luc desc limit 300`);
  return r.rows.map((x) => ({
    maDon: x.ma_don ?? "",
    ten: x.ten ?? `SP ${x.pid}`,
    ma: x.ma,
    slTra: Number(x.sl_tra),
    slNhap: Number(x.sl_nhap),
    slLoi: Number(x.sl_loi),
    slThieu: Number(x.sl_thieu),
    ghiChu: x.ghi_chu,
    boi: x.boi,
    luc: new Date(x.luc).toISOString(),
  }));
}

/**
 * KHO XÁC NHẬN NHẬN HÀNG HOÀN cho một đơn: mỗi SP nhập lại / lỗi (thiếu = phải về − nhập − lỗi). Kiểm lại ở
 * máy chủ: đơn phải đang "Chờ nhận", số không vượt số trên đơn. Một giao dịch; bấm 2 lần → lần sau báo đã nhận.
 */
export async function ghiNhanHoan(
  khoa: string,
  nguon: "don" | "san",
  donId: number,
  nhap: { pid: number; nhap: number; loi: number }[],
  ghiChu: string,
  userId: number,
): Promise<{ ok: true; tongNhap: number; tongLoi: number; tongThieu: number } | { ok: false; loi: string }> {
  const { choNhan } = await dsDonHoan(khoa);
  const don = choNhan.find((d) => d.nguon === nguon && d.donId === donId);
  if (!don) return { ok: false, loi: "Đơn không còn trong danh sách chờ nhận (đã nhận rồi, hoặc trạng thái đổi)." };
  const theo = new Map(nhap.map((x) => [Number(x.pid), x]));
  const dong = don.dong.map((d) => {
    const x = theo.get(d.pid);
    const n = Math.max(0, Math.trunc(Number(x?.nhap ?? 0)) || 0);
    const l = Math.max(0, Math.trunc(Number(x?.loi ?? 0)) || 0);
    return { ...d, nhap: n, loi: l, thieu: d.sl - n - l };
  });
  const sai = dong.find((d) => d.thieu < 0);
  if (sai) return { ok: false, loi: `${sai.ten}: nhập lại + lỗi vượt số trên đơn (${sai.sl}).` };
  const gc = ghiChu.trim().slice(0, 300) || null;
  try {
    await db.transaction(async (tx) => {
      for (const d of dong) {
        await tx.execute(sql`
          insert into kho_nhan_hoan (khoa, nguon, don_id, nhanh_product_id, sl_tra, sl_nhap, sl_loi, sl_thieu, ghi_chu, boi)
          values (${khoa}, ${nguon}, ${donId}, ${d.pid}, ${d.sl}, ${d.nhap}, ${d.loi}, ${d.thieu}, ${gc}, ${userId})`);
        if (d.nhap > 0)
          await tx.execute(sql`
            insert into kho_nhap (khoa, nhanh_product_id, sl, loai, nguon_id, ghi_chu, boi)
            values (${khoa}, ${d.pid}, ${d.nhap}, 'hoan', ${`hoan:${nguon}:${donId}:${d.pid}`},
                    ${`Hàng hoàn đơn ${don.maDon} nhập lại${d.loi ? ` (lỗi ${d.loi})` : ""}${d.thieu ? ` (thiếu ${d.thieu})` : ""}${gc ? ` — ${gc}` : ""}`.slice(0, 300)}, ${userId})`);
      }
    });
  } catch (e) {
    if (/duplicate key|unique/i.test((e as Error).message)) return { ok: false, loi: "Đơn này vừa được nhận rồi." };
    throw e;
  }
  return {
    ok: true,
    tongNhap: dong.reduce((t, d) => t + d.nhap, 0),
    tongLoi: dong.reduce((t, d) => t + d.loi, 0),
    tongThieu: dong.reduce((t, d) => t + d.thieu, 0),
  };
}
