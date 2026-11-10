import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { dongSpSql, maDongSql, slDongSql } from "@/lib/tien-hang-don";
import { laPhieuTuCrm } from "@/lib/kho-nhap-dau-thuan";

// ════════════════════════════════════════════════════════════════════════════
// TỒN KHO TÍNH TRONG CRM (19/10/2026, migration 0084 — chủ: "Reset kho tồn về 0" · "Lên đơn nhanh
// thì kho sẽ bị trừ khi đơn đã xử lý và giao thành công"; cộng = phiếu nhập Nhanh + nhập tay CRM;
// đơn hoàn KHÔNG cộng lại — đơn chưa thành công thì chưa từng bị trừ).
//
// Theo CỬA HÀNG (khoa '' = HCMAB + HC3DO chung). Cửa hàng có mốc (`kho_moc`):
//   tồn = Σ kho_nhap (từ mốc) − Σ SL dòng SP của đơn trong kho_don_giao (truoc_moc = false)
//   có thể bán = tồn − SL đơn đang xử lý (chờ xác nhận / đã xác nhận / đang giao, 60 ngày)
// shipping_orders KHÔNG có giờ giao thành công → sổ kho_don_giao: lúc reset ghi mọi đơn ĐÃ giao là
// truoc_moc (không trừ); mỗi lượt đồng bộ (mở tab Kho + cron 15') đơn mới thành công → ghi = trừ.
// Đơn Shopee (don_san) cũng trừ — hàng ra từ cùng kho.
//
// 02/11/2026 — XUẤT KHO KHI ĐÃ ĐÓNG GÓI (chủ: "khi hàng đã đóng gói là chuyển trạng thái xuất kho luôn",
// migration 0093): đơn lên mã Nhanh MA_DA_XUAT (Đã đóng gói trở đi) → ghi sổ = trừ ngay, không đợi giao xong.
// Huỷ TRƯỚC khi giao bên vận chuyển (MA_HUY_TRUOC_GIAO) → hàng chưa rời kho: tự thôi trừ. Hàng HOÀN (Đã chuyển
// hoàn, HVC huỷ) → vẫn trừ tới khi kho bấm "Nhận hàng" ở tab Hàng hoàn (lib/kho-hoan.ts — tách tốt / lỗi / thiếu;
// Nhanh gần như không lập phiếu nhập trả hàng nên CRM tự ghi). Dòng cho_giao = đơn đã đóng gói TRƯỚC lúc đổi quy tắc → vẫn chỉ trừ
// khi giao thành công (giữ tồn không tụt; hàng của chúng đã rời kệ trước kiểm kê 28/10).
// ════════════════════════════════════════════════════════════════════════════

/** Mã Nhanh từ "Đã đóng gói" trở đi khi hàng còn ở ngoài kho: 40 Đã đóng gói, 43 Chờ thu gom, 73 Đổi kho xuất,
 *  59 Đang chuyển, 60 Thành công, 61 Thất bại, 71 Đang chuyển hoàn, 74 Xác nhận hoàn. */
export const MA_DA_XUAT = [40, 43, 73, 59, 60, 61, 71, 74];
/** Huỷ sau đóng gói nhưng TRƯỚC khi giao bên vận chuyển (hàng còn trong kho): 63 Khách huỷ, 64 Hệ thống huỷ, 68 Hết hàng. */
export const MA_HUY_TRUOC_GIAO = [63, 64, 68];
/** Hàng hoàn về kho, CHỜ KHO NHẬN (kiểm tốt / lỗi / thiếu): 72 Đã chuyển hoàn, 58 Hãng vận chuyển huỷ. */
export const MA_CHO_NHAN_HOAN = [72, 58];
/** Đang trên đường hoàn về: 61 Thất bại, 71 Đang chuyển hoàn, 74 Xác nhận hoàn. */
export const MA_DANG_HOAN = [61, 71, 74];
/** Dòng sổ đang TRỪ kho (alias sổ g; cột mã Nhanh / trạng thái CRM của đơn). Đơn cũ (cho_giao) chỉ trừ khi giao xong;
 *  đơn mới trừ từ lúc đóng gói, thôi trừ nếu huỷ trước khi giao HVC. Hàng hoàn: cộng lại qua kho_nhap 'hoan'. */
export const dangTru = (ma: string, tt: string) =>
  sql.raw(`(case when g.cho_giao then ${tt} = 'da_giao' else coalesce(${ma}, 0) not in (${MA_HUY_TRUOC_GIAO.join(",")}) end)`);

export type MocKho = { mocLuc: string; boi: string | null };

const dsId = (ids: number[]) => sql.raw(`(${ids.length ? ids.join(",") : "0"})`);

export async function layMocKho(khoa: string): Promise<MocKho | null> {
  const r = await db.execute<{ moc_luc: string; boi: string | null }>(sql`
    select m.moc_luc, u.display_name as boi from kho_moc m left join users u on u.id = m.boi where m.khoa = ${khoa}`);
  const x = r.rows[0];
  return x ? { mocLuc: new Date(x.moc_luc).toISOString(), boi: x.boi } : null;
}

/** Điều kiện đơn ĐÃ XUẤT KHO: lên mã Nhanh từ Đã đóng gói trở đi, hoặc CRM ghi đã giao (đơn cũ không mã). */
const daXuat = (ma: string, tt: string) => sql.raw(`(${ma} in (${MA_DA_XUAT.join(",")}) or ${tt} = 'da_giao')`);

/** Ghi các đơn MỚI xuất kho (đã đóng gói trở đi, chưa có trong sổ). Gọi được nhiều lần, không ghi trùng. */
export async function ghiDonGiaoMoi(khoa: string, jobIds: number[], truocMoc = false): Promise<number> {
  const a = await db.execute(sql`
    insert into kho_don_giao (khoa, nguon, don_id, truoc_moc)
    select ${khoa}, 'don', s.id, ${truocMoc} from shipping_orders s
    where s.project_id in ${dsId(jobIds)} and s.is_mock = false and ${daXuat("s.nhanh_trang_thai", "s.status")}
    on conflict do nothing`);
  const b = await db.execute(sql`
    insert into kho_don_giao (khoa, nguon, don_id, truoc_moc)
    select ${khoa}, 'san', d.id, ${truocMoc} from don_san d
    where d.project_id in ${dsId(jobIds)} and ${daXuat("d.trang_thai_nhanh", "d.trang_thai")}
    on conflict do nothing`);
  return (a.rowCount ?? 0) + (b.rowCount ?? 0);
}

export type PhieuGhiSo = { id: number; luc: string | null; ngay: string; type: number; orderId?: number; sanPham: { id: number; sl: number }[]; ghiChu: string | null };

/**
 * Ghi phiếu Nhanh lập SAU mốc vào sổ: phiếu NHẬP cộng; phiếu XUẤT làm tay (không gắn đơn) trừ.
 * Phiếu xuất theo đơn (orderId ≠ 0) bỏ qua — đơn đã trừ khi đóng gói (sổ kho_don_giao).
 */
export async function ghiPhieuVaoSo(khoa: string, mocLuc: string, ds: PhieuGhiSo[]): Promise<number> {
  const moc = Date.parse(mocLuc);
  const dong: { pid: number; sl: number; nguon: string; ghiChu: string; luc: string }[] = [];
  for (const p of ds) {
    const luc = p.luc ?? `${p.ngay}T00:00:00+07:00`;
    if (Date.parse(luc) < moc) continue;
    if (p.type === 2 && p.orderId) continue;
    // Phiếu do CRM đẩy sang Nhanh (05/11/2026): tồn đã cộng lúc lập phiếu trong CRM.
    if (laPhieuTuCrm(p.ghiChu)) continue;
    const dau = p.type === 1 ? 1 : p.type === 2 ? -1 : 0;
    if (!dau) continue;
    p.sanPham.forEach((x, i) => {
      if (x.id && x.sl) dong.push({ pid: x.id, sl: dau * x.sl, nguon: `bill:${p.id}:${i}`, ghiChu: `Phiếu Nhanh #${p.id}${p.ghiChu ? ` — ${p.ghiChu.slice(0, 120)}` : ""}`, luc });
    });
  }
  if (!dong.length) return 0;
  const r = await db.execute(sql`
    insert into kho_nhap (khoa, nhanh_product_id, sl, loai, nguon_id, ghi_chu, luc)
    values ${sql.join(dong.map((d) => sql`(${khoa}, ${d.pid}, ${d.sl}, 'phieu', ${d.nguon}, ${d.ghiChu}, ${d.luc}::timestamptz)`), sql`, `)}
    on conflict (khoa, nguon_id) do nothing`);
  return r.rowCount ?? 0;
}

export type SoLieuCrm = { nhap: number; daGiao: number; dangXuLy: number };

/** Số liệu tồn CRM theo id SP Nhanh (chuỗi). */
export async function soLieuKhoCrm(khoa: string, jobIds: number[], mocLuc: string): Promise<Map<string, SoLieuCrm>> {
  const r = await db.execute<{ id: string; nhap: string; da_giao: string; dang: string }>(sql`
    with td as (
      -- TỒN ĐẦU THEO NGÀY (05/11/2026, lib/kho-nhap-dau.ts): mã có tồn đầu chỉ tính nhập / xuất TỪ 0h ngày đó (giờ VN).
      select nhanh_product_id::text as id, sl, (ngay::timestamp at time zone 'Asia/Ho_Chi_Minh') as tu from kho_ton_dau where khoa = ${khoa}
    ), nhap as (
      select k.nhanh_product_id::text as id, sum(k.sl) as sl
      from kho_nhap k left join td on td.id = k.nhanh_product_id::text
      where k.khoa = ${khoa} and k.luc >= ${mocLuc}::timestamptz and (td.tu is null or k.luc >= td.tu)
      group by 1
    ), giao as (
      select x.id, sum(x.sl) as sl from (
        -- lúc xuất: dòng thường = lúc ghi sổ (khi đóng gói). Dòng cho_giao đều ghi cùng ngày 02/11 nên lấy giờ đóng gói trên đơn.
        select ${maDongSql("p")} as id, ${slDongSql("p")} as sl,
               case when g.cho_giao then coalesce(to_timestamp(nullif(nullif(s.raw_response->'info'->>'packedAt', ''), '0')::bigint), s.created_at) else g.luc end as luc
        from kho_don_giao g join shipping_orders s on g.nguon = 'don' and s.id = g.don_id, jsonb_array_elements(${dongSpSql("s")}) p
        where g.khoa = ${khoa} and g.truoc_moc = false and ${dangTru("s.nhanh_trang_thai", "s.status")}
        union all
        select p->>'id', coalesce((p->>'sl')::numeric, 0),
               case when g.cho_giao then d.tao_luc else g.luc end
        from kho_don_giao g join don_san d on g.nguon = 'san' and d.id = g.don_id, jsonb_array_elements(d.san_pham) p
        where g.khoa = ${khoa} and g.truoc_moc = false and ${dangTru("d.trang_thai_nhanh", "d.trang_thai")}
      ) x left join td on td.id = x.id
      where x.id is not null and (td.tu is null or x.luc >= td.tu)
      group by x.id
    ), dang as (
      select id, sum(sl) as sl from (
        select ${maDongSql("p")} as id, ${slDongSql("p")} as sl
        from shipping_orders s, jsonb_array_elements(${dongSpSql("s")}) p
        where s.project_id in ${dsId(jobIds)} and s.is_mock = false and s.nhanh_order_id is not null
          and s.status in ('cho_xac_nhan', 'da_xac_nhan', 'dang_giao') and s.created_at >= now() - interval '60 days'
          -- Đã ghi sổ xuất kho (đóng gói) → đã trừ ở tồn, không giữ chỗ lần nữa.
          and not exists (select 1 from kho_don_giao g where g.khoa = ${khoa} and g.nguon = 'don' and g.don_id = s.id and not g.cho_giao)
        union all
        select p->>'id', coalesce((p->>'sl')::numeric, 0)
        from don_san d, jsonb_array_elements(d.san_pham) p
        where d.project_id in ${dsId(jobIds)}
          and d.trang_thai in ('cho_xac_nhan', 'da_xac_nhan', 'dang_giao') and d.tao_luc >= now() - interval '60 days'
          and not exists (select 1 from kho_don_giao g where g.khoa = ${khoa} and g.nguon = 'san' and g.don_id = d.id and not g.cho_giao)
      ) x where id is not null group by id
    )
    select coalesce(n.id, g.id, d.id, t.id) as id, coalesce(n.sl, 0) + coalesce(t.sl, 0) as nhap, coalesce(g.sl, 0) as da_giao, coalesce(d.sl, 0) as dang
    from nhap n full join giao g on g.id = n.id full join dang d on d.id = coalesce(n.id, g.id)
    full join td t on t.id = coalesce(n.id, g.id, d.id)`);
  return new Map(r.rows.map((x) => [String(x.id), { nhap: Number(x.nhap) || 0, daGiao: Number(x.da_giao) || 0, dangXuLy: Number(x.dang) || 0 }]));
}

/** RESET TỒN VỀ 0: mốc = bây giờ; đơn đã xuất kho (đóng gói trở đi) trước đó ghi "trước mốc" (không trừ). */
export async function resetKho(khoa: string, jobIds: number[], userId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`delete from kho_don_giao where khoa = ${khoa}`);
    await tx.execute(sql`delete from kho_ton_dau where khoa = ${khoa}`);
    await tx.execute(sql`
      insert into kho_moc (khoa, moc_luc, boi) values (${khoa}, now(), ${userId})
      on conflict (khoa) do update set moc_luc = excluded.moc_luc, boi = excluded.boi`);
    await tx.execute(sql`
      insert into kho_don_giao (khoa, nguon, don_id, truoc_moc)
      select ${khoa}, 'don', s.id, true from shipping_orders s
      where s.project_id in ${dsId(jobIds)} and s.is_mock = false and ${daXuat("s.nhanh_trang_thai", "s.status")}
      on conflict do nothing`);
    await tx.execute(sql`
      insert into kho_don_giao (khoa, nguon, don_id, truoc_moc)
      select ${khoa}, 'san', d.id, true from don_san d
      where d.project_id in ${dsId(jobIds)} and ${daXuat("d.trang_thai_nhanh", "d.trang_thai")}
      on conflict do nothing`);
  });
}

export async function themNhapTay(khoa: string, pid: number, sl: number, ghiChu: string, userId: number): Promise<void> {
  await db.execute(sql`
    insert into kho_nhap (khoa, nhanh_product_id, sl, loai, nguon_id, ghi_chu, boi)
    values (${khoa}, ${pid}, ${sl}, 'tay', ${`tay:${crypto.randomUUID()}`}, ${ghiChu || null}, ${userId})`);
}

export async function xoaNhapTay(khoa: string, id: number): Promise<boolean> {
  const r = await db.execute(sql`delete from kho_nhap where id = ${id} and khoa = ${khoa} and loai = 'tay'`);
  return (r.rowCount ?? 0) > 0;
}

export type ButToan = { id: number; pid: number; ten: string | null; ma: string | null; sl: number; loai: string; ghiChu: string | null; boi: string | null; luc: string };

/** Sổ nhập / điều chỉnh từ mốc, mới nhất trước. */
export async function dsButToan(khoa: string, mocLuc: string): Promise<ButToan[]> {
  const r = await db.execute<{ id: number; pid: number; ten: string | null; ma: string | null; sl: number; loai: string; ghi_chu: string | null; boi: string | null; luc: string }>(sql`
    select k.id, k.nhanh_product_id as pid, p.name as ten, p.code as ma, k.sl, k.loai, k.ghi_chu, u.display_name as boi, k.luc
    from kho_nhap k
    left join nhanh_products p on p.business_id = k.khoa and p.nhanh_id = k.nhanh_product_id
    left join users u on u.id = k.boi
    where k.khoa = ${khoa} and k.luc >= ${mocLuc}::timestamptz
    order by k.luc desc, k.id desc limit 500`);
  return r.rows.map((x) => ({ id: Number(x.id), pid: Number(x.pid), ten: x.ten, ma: x.ma, sl: Number(x.sl), loai: x.loai, ghiChu: x.ghi_chu, boi: x.boi, luc: new Date(x.luc).toISOString() }));
}

/** Ghi một LÔ nhập (file Excel) trong một câu lệnh. `lo` = mã lô để truy lại trong sổ. */
export async function themNhapLo(
  khoa: string,
  ds: { pid: number; sl: number; ghiChu: string }[],
  userId: number,
  lo: string,
): Promise<number> {
  if (!ds.length) return 0;
  const r = await db.execute(sql`
    insert into kho_nhap (khoa, nhanh_product_id, sl, loai, nguon_id, ghi_chu, boi)
    values ${sql.join(ds.map((d, i) => sql`(${khoa}, ${d.pid}, ${d.sl}, 'tay', ${`file:${lo}:${i}`}, ${d.ghiChu || null}, ${userId})`), sql`, `)}
    on conflict (khoa, nguon_id) do nothing`);
  return r.rowCount ?? 0;
}
