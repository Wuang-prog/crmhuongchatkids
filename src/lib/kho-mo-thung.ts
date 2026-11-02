import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

// ════════════════════════════════════════════════════════════════════════════
// MỞ THÙNG BÁN GÓI LẺ (02/11/2026, migration 0095 — kiểm tra kho: Lotte xanh thùng +30 nhưng gói −59 vì mở thùng
// bán lẻ không ghi lại). Cặp thùng / gói = mã Nhanh X và X.G (X.M, X.1) cùng cửa hàng; số gói / thùng ở
// kho_quy_doi (cài sẵn theo sheet kiểm kê 28/10; cặp chưa có thì nhập ở lần mở đầu). Mở n thùng = 2 bút toán
// kho_nhap loai 'mo_thung': −n thùng, +n × số gói. Không ghi sang Nhanh.
// ════════════════════════════════════════════════════════════════════════════

export type CapThung = { thungId: number; thungTen: string; thungMa: string; goiId: number; goiTen: string; goiMa: string; soGoi: number | null };

/** Các cặp thùng → gói lẻ của cửa hàng (theo mã), kèm số gói / thùng đã cài. */
export async function dsCapThung(khoa: string): Promise<CapThung[]> {
  const r = await db.execute<{ thung_id: number; thung_ten: string; thung_ma: string; goi_id: number; goi_ten: string; goi_ma: string; so_goi: number | null }>(sql`
    select t.nhanh_id as thung_id, t.name as thung_ten, t.code as thung_ma, g.nhanh_id as goi_id, g.name as goi_ten, g.code as goi_ma, q.so_goi
    from nhanh_products g
    join nhanh_products t on t.business_id = g.business_id and lower(t.code) = lower(regexp_replace(g.code, '\\.(g|m|1)$', '', 'i'))
    left join kho_quy_doi q on q.khoa = g.business_id and q.thung_id = t.nhanh_id
    where g.business_id = ${khoa} and g.code ~* '\\.(g|m|1)$' and g.active and t.active
    order by t.name`);
  return r.rows.map((x) => ({
    thungId: Number(x.thung_id),
    thungTen: x.thung_ten,
    thungMa: x.thung_ma,
    goiId: Number(x.goi_id),
    goiTen: x.goi_ten,
    goiMa: x.goi_ma,
    soGoi: x.so_goi == null ? null : Number(x.so_goi),
  }));
}

/**
 * Ghi mở `soThung` thùng. `soGoiMoi` = số gói / thùng người dùng nhập khi cặp CHƯA cài (hoặc admin sửa).
 * Kiểm cặp ở máy chủ (không tin trình duyệt).
 */
export async function ghiMoThung(
  khoa: string,
  thungId: number,
  soThung: number,
  soGoiMoi: number | null,
  choSuaQuyDoi: boolean,
  ghiChu: string,
  userId: number,
): Promise<{ ok: true; cap: CapThung; soGoi: number; tongGoi: number } | { ok: false; loi: string }> {
  const cap = (await dsCapThung(khoa)).find((c) => c.thungId === thungId);
  if (!cap) return { ok: false, loi: "Không thấy cặp thùng / gói lẻ của mã này." };
  const n = Math.trunc(Number(soThung));
  if (!Number.isInteger(n) || n < 1 || n > 200) return { ok: false, loi: "Số thùng từ 1 đến 200." };
  let soGoi = cap.soGoi;
  if (soGoiMoi != null && (soGoi == null || choSuaQuyDoi) && soGoiMoi !== soGoi) {
    const v = Math.trunc(Number(soGoiMoi));
    if (!Number.isInteger(v) || v < 1 || v > 1000) return { ok: false, loi: "Số gói mỗi thùng từ 1 đến 1000." };
    soGoi = v;
  } else if (soGoiMoi != null && soGoi != null && soGoiMoi !== soGoi && !choSuaQuyDoi) {
    return { ok: false, loi: "Chỉ admin được đổi số gói / thùng đã cài." };
  }
  if (soGoi == null) return { ok: false, loi: "Nhập số gói trong 1 thùng." };
  const tong = n * soGoi;
  const ma = crypto.randomUUID();
  const gc = ghiChu.trim().slice(0, 150);
  await db.transaction(async (tx) => {
    if (soGoi !== cap.soGoi)
      await tx.execute(sql`
        insert into kho_quy_doi (khoa, thung_id, goi_id, so_goi, updated_by) values (${khoa}, ${cap.thungId}, ${cap.goiId}, ${soGoi}, ${userId})
        on conflict (khoa, thung_id) do update set goi_id = excluded.goi_id, so_goi = excluded.so_goi, updated_by = excluded.updated_by, updated_at = now()`);
    await tx.execute(sql`
      insert into kho_nhap (khoa, nhanh_product_id, sl, loai, nguon_id, ghi_chu, boi) values
        (${khoa}, ${cap.thungId}, ${-n}, 'mo_thung', ${`mo:${ma}:thung`}, ${`Mở ${n} thùng → +${tong} ${cap.goiMa}${gc ? ` — ${gc}` : ""}`}, ${userId}),
        (${khoa}, ${cap.goiId}, ${tong}, 'mo_thung', ${`mo:${ma}:goi`}, ${`Từ ${n} thùng ${cap.thungMa} × ${soGoi} gói${gc ? ` — ${gc}` : ""}`}, ${userId})`);
  });
  return { ok: true, cap, soGoi, tongGoi: tong };
}
