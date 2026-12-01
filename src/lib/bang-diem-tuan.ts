import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { dkDonCuaNguoi } from "@/lib/doanh-thu-team";
import { docNhanSuBanHang, soLieuBanHang } from "@/lib/so-lieu-ban-hang";
import { cteMapThe, THE_CHUAN } from "@/lib/the-pancake-nguoi";
import type { DongDiem } from "@/lib/bang-diem-tuan-thuan";

/**
 * BẢNG ĐIỂM TUẦN SALE PAGE (01/12/2026 — chủ chọn từ đề xuất cải tổ đội page). Một tuần = T2 00:00 →
 * CN 23:59 giờ VN. Đơn / doanh thu / hội thoại nhận lấy CHÍNH hàm tab Sale & CSKH (`soLieuBanHang`) để
 * hai màn không lệch số; phần thêm:
 *  · % xin được SĐT — hội thoại nhận trong tuần đã nối hồ sơ khách (Pancake bắt được số);
 *  · bỏ sót 24h — lượt khách nhắn trong tuần mà 24 giờ sau vẫn chưa có tin nhân viên;
 *  · huỷ / hoàn — đơn của người đó lên trong tuần, đang huỷ / hoàn / thất bại.
 * Người = dòng nhân sự nhóm "sale" (chat page) đang làm. Thẻ trạng thái không thuộc ai → "chưa ai nhận".
 */
export async function bangDiemTuan(
  projectId: number,
  from: Date,
  to: Date,
): Promise<{ dong: DongDiem[]; chuaAiNhan: { hoiThoai: number; boSot: number } }> {
  // Dòng không khai thẻ Pancake lẫn tên NV Nhanh thì không đo được gì — bỏ khỏi bảng.
  const ds = (await docNhanSuBanHang(projectId)).filter(
    (d) => d.nhom === "sale" && d.dangLam && (d.thePancake.length > 0 || d.tenNhanh.length > 0),
  );
  const [so, hoiThoai, huy] = await Promise.all([
    soLieuBanHang(projectId, from, to, { role: "admin" }),
    db.execute<{ ns_id: number | null; hoi_thoai: number; co_sdt: number; bo_sot: number }>(sql`
      with ${cteMapThe(ds)},
      c as (
        select c.id, c.lead_id, c.nhan from conversations c
        where c.project_id = ${projectId} and c.tin_cuoi_at >= ${from}
          and exists (select 1 from conversation_messages m
                      where m.conversation_id = c.id and m.tu_khach and m.gui_luc >= ${from} and m.gui_luc <= ${to})
      ),
      chu as (
        select c.id, c.lead_id,
               (select mt.ns_id from unnest(c.nhan) x join map_the mt on mt.the = ${THE_CHUAN("x")} limit 1) as ns_id
        from c
      ),
      tin as (
        select m.conversation_id as cid, m.tu_khach, m.gui_luc,
               lag(m.tu_khach) over (partition by m.conversation_id order by m.gui_luc) as truoc
        from conversation_messages m join c on c.id = m.conversation_id
        where m.gui_luc >= ${from}::timestamptz - interval '1 day' and m.gui_luc <= ${to}::timestamptz + interval '1 day'
      ),
      luot as (
        select t.cid from tin t
        where t.tu_khach and coalesce(t.truoc, false) = false and t.gui_luc >= ${from} and t.gui_luc <= ${to}
          and t.gui_luc < now() - interval '24 hours'
          and not exists (select 1 from tin b where b.cid = t.cid and not b.tu_khach
                            and b.gui_luc > t.gui_luc and b.gui_luc <= t.gui_luc + interval '24 hours')
      )
      select chu.ns_id, count(*)::int as hoi_thoai, count(chu.lead_id)::int as co_sdt,
             (select count(*) from luot l join chu c2 on c2.id = l.cid where c2.ns_id is not distinct from chu.ns_id)::int as bo_sot
      from chu group by chu.ns_id`),
    Promise.all(
      ds.map(async (d) => {
        const r = await db.execute<{ n: number }>(sql`
          select count(*)::int as n from shipping_orders s
          where s.project_id = ${projectId} and s.is_mock = false and s.created_at >= ${from} and s.created_at <= ${to}
            and s.status in ('huy', 'tra_hang') and ${dkDonCuaNguoi([d], "s")}`);
        return [d.id, Number(r.rows[0]?.n ?? 0)] as const;
      }),
    ),
  ]);
  const ht = new Map(hoiThoai.rows.map((r) => [r.ns_id == null ? null : Number(r.ns_id), r]));
  const huyMap = new Map(huy);
  const saleMap = new Map(so.sale.map((s) => [s.id, s]));
  const dong: DongDiem[] = ds.map((d) => {
    const s = saleMap.get(d.id);
    const h = ht.get(d.id);
    return {
      nsId: d.id,
      ten: d.ten,
      userId: d.userId,
      hoiThoai: s?.messNhan ?? Number(h?.hoi_thoai ?? 0),
      coSdt: Number(h?.co_sdt ?? 0),
      hoiThoaiDem: Number(h?.hoi_thoai ?? 0),
      soDon: s?.soDon ?? 0,
      doanhThu: s?.doanhThu ?? 0,
      huyHoan: huyMap.get(d.id) ?? 0,
      boSot: Number(h?.bo_sot ?? 0),
    };
  });
  const chua = ht.get(null);
  return { dong, chuaAiNhan: { hoiThoai: Number(chua?.hoi_thoai ?? 0), boSot: Number(chua?.bo_sot ?? 0) } };
}
