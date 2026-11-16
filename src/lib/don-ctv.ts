import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { postV3, type NhanhCred } from "@/lib/nhanh";
import { chonNhanCtv, chonNhanTheoTen, type NhanNhanh } from "@/lib/don-ctv-thuan";

// ════════════════════════════════════════════════════════════════════════════
// ĐƠN CTV (10/11/2026 — chủ: "Đơn của CTV về từ web, làm thế nào để hiện được thông tin của CTV đơn đó ở trên Nhanh? Tôi cần tổng
// hợp doanh thu đơn về của từng CTV để tính lương"). Web gắn mã CTV vào đơn (link ?aff=) → leads.ma_doi_tac (migration 0111).
// Lúc lên đơn Nhanh, đơn web CTV CHƯA có đơn Nhanh nào còn hiệu lực thì vận đơn này là "đơn đầu" của đơn web đó (chủ chốt: chỉ
// tính đơn đầu, khách mua lại sau không tính) → ghi shipping_orders.ma_ctv + web_lead_id, và gắn nhãn CTV trên Nhanh.
// ════════════════════════════════════════════════════════════════════════════

/** Đơn web còn chờ đơn Nhanh đầu tiên chỉ trong khoảng này — quá hạn coi như khách tự mua lại, không tính CTV. */
const HAN_NGAY = 30;

export type DonWebCtv = { webLeadId: number; ma: string; webMa: string };

/**
 * Đơn web CTV của SĐT này đang chờ đơn Nhanh đầu tiên (mới nhất trước). Bỏ: khách xin gọi lại, đơn đã huỷ / xoá trong CRM,
 * đơn đã có vận đơn CRM ghi cho nó mà còn hiệu lực (huỷ / hoàn thì đơn lên lại vẫn tính).
 */
export async function donWebCtvChoDon(projectId: number, sdt: string): Promise<DonWebCtv | null> {
  const so9 = sdt.replace(/\D/g, "").slice(-9);
  if (so9.length < 9) return null;
  const r = await db.execute<{ id: number; ma: string; web_ma: string | null }>(sql`
    select l.id, l.ma_doi_tac as ma, l.source_meta->>'web_ma' as web_ma
    from leads l
    where l.project_id = ${projectId}
      and right(regexp_replace(coalesce(l.phone, ''), '[^0-9]', '', 'g'), 9) = ${so9}
      and l.ma_doi_tac is not null
      and l.source_meta->>'tu_web' = 'true'
      and coalesce(l.source_meta->>'web_loai', 'quick') <> 'callback'
      and l.source_meta->'web_huy' is null and l.source_meta->'web_xoa' is null
      and l.created_at >= now() - make_interval(days => ${HAN_NGAY})
      and not exists (
        select 1 from shipping_orders s
        where s.web_lead_id = l.id and s.nhanh_order_id is not null and s.is_mock = false
          and s.status not in ('huy', 'tra_hang'))
    order by l.created_at desc
    limit 1`);
  const x = r.rows[0];
  return x ? { webLeadId: Number(x.id), ma: x.ma, webMa: x.web_ma ?? "" } : null;
}

/** Nhãn đơn của từng cửa hàng Nhanh, nhớ 10 phút (anh tạo nhãn CTV mới trên Nhanh thì tối đa 10 phút sau CRM thấy). */
const nhoNhan = new Map<string, { luc: number; ds: NhanNhanh[] }>();

/** Danh sách nhãn đơn của cửa hàng (nhớ 10 phút). Nhanh lỗi → bản nhớ cũ hoặc []. */
async function dsNhan(cred: NhanhCred): Promise<NhanNhanh[]> {
  const khoa = cred.businessId;
  const x = nhoNhan.get(khoa);
  if (x && Date.now() - x.luc <= 10 * 60_000) return x.ds;
  try {
    const j = (await postV3("/order/tags", {}, cred)) as { code?: number; data?: NhanNhanh[] } | null;
    if (j?.code !== 1 || !Array.isArray(j.data)) return x?.ds ?? [];
    const ds = j.data.map((t) => ({ id: Number(t.id), name: String(t.name ?? ""), status: t.status }));
    nhoNhan.set(khoa, { luc: Date.now(), ds });
    return ds;
  } catch (e) {
    console.error("[don-ctv] không đọc được nhãn Nhanh", e instanceof Error ? e.message : e);
    return x?.ds ?? [];
  }
}

/** Id nhãn CTV trên Nhanh cho mã này. Nhanh lỗi / chưa tạo nhãn → [] (đơn vẫn lên bình thường, chỉ thiếu nhãn). */
export async function nhanCtvNhanh(cred: NhanhCred, ma: string): Promise<number[]> {
  return chonNhanCtv(await dsNhan(cred), ma);
}

/** Id nhãn "Upsale" trên Nhanh (16/11/2026) — chưa tạo nhãn thì [] (đơn vẫn lên, dòng upsale vẫn có ghi chú dòng). */
export async function nhanUpsaleNhanh(cred: NhanhCred): Promise<number[]> {
  return chonNhanTheoTen(await dsNhan(cred), "Upsale");
}
