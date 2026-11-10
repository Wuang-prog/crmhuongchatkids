import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { dangTru } from "@/lib/kho-crm";
import { giaVonBinhQuan, giaVonSuaCuaHang } from "@/lib/gia-von";
import { docGiaVon } from "@/lib/kho-thuan";
import { dongSpSql, maDongSql, slDongSql } from "@/lib/tien-hang-don";
import { coSoLieu, lapSoChiTiet, tinhXnt, type ButToanSo, type SoChiTiet, type TongXnt } from "@/lib/kho-so-thuan";

// ════════════════════════════════════════════════════════════════════════════
// SỔ KHO (10/11/2026) — "Tổng hợp tồn kho" (xuất – nhập – tồn theo kỳ) + "Sổ chi tiết vật tư hàng hoá" của từng mã, theo mẫu
// phần mềm kế toán chủ gửi. Bút toán lấy ĐÚNG luật tồn của tab Kho (soLieuKhoCrm, lib/kho-crm.ts) để cuối kỳ hôm nay = tồn đang hiện:
//   + tồn đầu theo ngày (kho_ton_dau) · + / − sổ kho_nhap từ mốc (phiếu nhập CRM, nhập tay, phiếu Nhanh, hàng hoàn, mở thùng)
//   − dòng SP của đơn đã xuất kho (kho_don_giao, đơn Nhanh + Shopee), bỏ đơn huỷ trước khi giao HVC.
// Mã có tồn đầu chỉ tính bút toán từ 0h ngày tồn đầu. Tính giá trị ở lib/kho-so-thuan.ts.
// ════════════════════════════════════════════════════════════════════════════

/** CTE `mv` (pid text, luc, sl có dấu, gia_tri, loai, chung_tu, dien_giai, phieu_id, don_id) tới hết `den`. */
function butToanCte(khoa: string, den: Date, pid?: number): SQL {
  const locPid = (cot: string) => (pid ? sql`and ${sql.raw(cot)} = ${String(pid)}` : sql``);
  return sql`
    td as (
      select nhanh_product_id::text as id, sl, nullif(gia_tri, 0) as gia_tri, ghi_chu,
             (ngay::timestamp at time zone 'Asia/Ho_Chi_Minh') as tu
      from kho_ton_dau where khoa = ${khoa} ${locPid("nhanh_product_id::text")}
    ), pn as (
      select 'pn:' || d.phieu_id || ':' || (row_number() over (partition by d.phieu_id order by d.id) - 1) as khoa_dong,
             d.phieu_id, case when d.don_gia > 0 then d.gia_tri end as gia_tri, f.so_phieu, f.ncc, f.dien_giai
      from kho_phieu_nhap_dong d join kho_phieu_nhap f on f.id = d.phieu_id
      where f.khoa = ${khoa}
    ), xuat as (
      select ${maDongSql("p")} as pid, ${slDongSql("p")} as sl,
             case when g.cho_giao then coalesce(to_timestamp(nullif(nullif(s.raw_response->'info'->>'packedAt', ''), '0')::bigint), s.created_at) else g.luc end as luc,
             'don' as loai, 'Đơn ' || coalesce(s.nhanh_order_id::text, s.id::text) as chung_tu,
             case when s.status = 'da_giao' then 'Xuất bán · đã giao' else 'Xuất bán · đã đóng gói' end as dien_giai, s.id as don_id
      from kho_don_giao g join shipping_orders s on g.nguon = 'don' and s.id = g.don_id, jsonb_array_elements(${dongSpSql("s")}) p
      where g.khoa = ${khoa} and g.truoc_moc = false and ${dangTru("s.nhanh_trang_thai", "s.status")}
      union all
      select p->>'id', coalesce((p->>'sl')::numeric, 0), case when g.cho_giao then d.tao_luc else g.luc end,
             'san', 'Shopee ' || coalesce(d.ma_san, d.nhanh_order_id::text, d.id::text), 'Xuất bán sàn', null::int
      from kho_don_giao g join don_san d on g.nguon = 'san' and d.id = g.don_id, jsonb_array_elements(d.san_pham) p
      where g.khoa = ${khoa} and g.truoc_moc = false and ${dangTru("d.trang_thai_nhanh", "d.trang_thai")}
    ), mv as (
      select t.id as pid, t.tu as luc, t.sl::numeric as sl, t.gia_tri::numeric as gia_tri, 'ton_dau' as loai,
             'Tồn đầu' as chung_tu, coalesce(t.ghi_chu, 'Số dư đầu (kiểm kê)') as dien_giai, null::int as phieu_id, null::int as don_id
      from td t
      union all
      select k.nhanh_product_id::text, k.luc, k.sl::numeric, pn.gia_tri::numeric, k.loai,
             case k.loai
               when 'phieu_crm' then coalesce(pn.so_phieu, 'Phiếu nhập')
               when 'phieu' then 'Phiếu Nhanh #' || split_part(k.nguon_id, ':', 2)
               when 'tay' then case when k.sl < 0 then 'Điều chỉnh giảm' else 'Nhập tay' end
               when 'hoan' then 'Hàng hoàn'
               when 'mo_thung' then 'Mở thùng'
               else k.loai end,
             coalesce(case when k.loai = 'phieu_crm' then nullif(concat_ws(' · ', pn.ncc, pn.dien_giai), '') end, k.ghi_chu, ''),
             pn.phieu_id, null::int
      from kho_nhap k
      left join td on td.id = k.nhanh_product_id::text
      left join pn on k.loai = 'phieu_crm' and pn.khoa_dong = k.nguon_id
      where k.khoa = ${khoa} and k.sl <> 0
        and k.luc >= (select moc_luc from kho_moc where khoa = ${khoa})
        and (td.tu is null or k.luc >= td.tu) ${locPid("k.nhanh_product_id::text")}
      union all
      select x.pid, x.luc, -x.sl, null, x.loai, x.chung_tu, x.dien_giai, null, x.don_id
      from xuat x left join td on td.id = x.pid
      where x.pid is not null and x.sl <> 0 and (td.tu is null or x.luc >= td.tu) ${locPid("x.pid")}
    ), mvk as (
      select * from mv where luc <= ${den.toISOString()}::timestamptz
    )`;
}

type SpSo = { nhanhId: number; ma: string | null; ten: string; dvt: string | null; giaVon: number };

async function danhMuc(khoa: string, pids: number[]): Promise<Map<number, SpSo>> {
  if (!pids.length) return new Map();
  const [r, sua, bq] = await Promise.all([
    db.execute<{ nhanh_id: number; code: string | null; name: string; dvt: string | null; raw: unknown }>(sql`
      select nhanh_id, code, name, raw->'units'->>'name' as dvt, raw from nhanh_products
      where business_id = ${khoa} and nhanh_id = any(${`{${pids.join(",")}}`}::int[])`),
    giaVonSuaCuaHang(khoa),
    giaVonBinhQuan(khoa),
  ]);
  return new Map(
    r.rows.map((x) => {
      const id = Number(x.nhanh_id);
      return [id, { nhanhId: id, ma: x.code, ten: x.name, dvt: x.dvt, giaVon: sua.get(id)?.giaVon ?? bq.get(id)?.gia ?? docGiaVon(x.raw) }];
    }),
  );
}

export type DongXnt = TongXnt & { nhanhId: number; ma: string | null; ten: string; dvt: string | null; giaVon: number };

/** TỔNG HỢP TỒN KHO trong kỳ [tu, den] — mỗi mã một dòng, mã không có số trong kỳ bỏ qua. */
export async function tongHopTonKho(khoa: string, tu: Date, den: Date): Promise<DongXnt[]> {
  const r = await db.transaction(async (tx) => {
    await tx.execute(sql`set local statement_timeout = '25s'`);
    return tx.execute<{ pid: string; dau_sl: string; dau_gt: string; dau_kg: string; nhap_sl: string; nhap_gt: string; nhap_kg: string; xuat_sl: string }>(sql`
      with ${butToanCte(khoa, den)},
      g as (select *, (loai = 'ton_dau' or luc < ${tu.toISOString()}::timestamptz) as truoc from mvk)
      select pid,
        coalesce(sum(sl) filter (where truoc), 0) as dau_sl,
        coalesce(sum(gia_tri) filter (where truoc and gia_tri is not null), 0) as dau_gt,
        coalesce(sum(sl) filter (where truoc and gia_tri is null), 0) as dau_kg,
        coalesce(sum(sl) filter (where not truoc and sl > 0), 0) as nhap_sl,
        coalesce(sum(gia_tri) filter (where not truoc and sl > 0 and gia_tri is not null), 0) as nhap_gt,
        coalesce(sum(sl) filter (where not truoc and sl > 0 and gia_tri is null), 0) as nhap_kg,
        coalesce(-sum(sl) filter (where not truoc and sl < 0), 0) as xuat_sl
      from g where pid ~ '^[0-9]+$' group by pid`);
  });
  const pids = r.rows.map((x) => Number(x.pid));
  const dm = await danhMuc(khoa, pids);
  return r.rows
    .map((x) => {
      const id = Number(x.pid);
      const sp = dm.get(id);
      const giaVon = sp?.giaVon ?? 0;
      const tong = tinhXnt(
        {
          dauSl: Number(x.dau_sl),
          dauGtThuc: Number(x.dau_gt),
          dauKg: Number(x.dau_kg),
          nhapSl: Number(x.nhap_sl),
          nhapGtThuc: Number(x.nhap_gt),
          nhapKg: Number(x.nhap_kg),
          xuatSl: Number(x.xuat_sl),
        },
        giaVon,
      );
      return { ...tong, nhanhId: id, ma: sp?.ma ?? null, ten: sp?.ten ?? `SP #${id}`, dvt: sp?.dvt ?? null, giaVon };
    })
    .filter(coSoLieu)
    .sort((a, b) => (a.ma ?? "￿").localeCompare(b.ma ?? "￿", "vi") || a.ten.localeCompare(b.ten, "vi"));
}

/** SỔ CHI TIẾT VẬT TƯ HÀNG HOÁ của một mã trong kỳ [tu, den]. */
export async function soChiTietMa(khoa: string, pid: number, tu: Date, den: Date): Promise<{ sp: SpSo | null; so: SoChiTiet }> {
  const r = await db.transaction(async (tx) => {
    await tx.execute(sql`set local statement_timeout = '25s'`);
    return tx.execute<{ luc: string; sl: string; gia_tri: string | null; loai: string; chung_tu: string; dien_giai: string; phieu_id: number | null; don_id: number | null }>(sql`
      with ${butToanCte(khoa, den, pid)}
      select luc, sl, gia_tri, loai, chung_tu, dien_giai, phieu_id, don_id from mvk
      order by (loai = 'ton_dau') desc, luc, chung_tu`);
  });
  const sp = (await danhMuc(khoa, [pid])).get(pid) ?? null;
  const ds: ButToanSo[] = r.rows.map((x) => ({
    luc: new Date(x.luc).toISOString(),
    sl: Number(x.sl),
    giaTri: x.gia_tri == null ? null : Number(x.gia_tri),
    loai: x.loai,
    chungTu: x.chung_tu,
    dienGiai: x.dien_giai,
    phieuId: x.phieu_id == null ? null : Number(x.phieu_id),
    donId: x.don_id == null ? null : Number(x.don_id),
  }));
  return { sp, so: lapSoChiTiet(ds, tu, sp?.giaVon ?? 0) };
}
