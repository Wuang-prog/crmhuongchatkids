import "server-only";
import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { dkDonCuaNguoi } from "@/lib/doanh-thu-team";
import { docNhanSuBanHang, soLieuBanHang } from "@/lib/so-lieu-ban-hang";
import { cteMapThe, THE_CHUAN } from "@/lib/the-pancake-nguoi";
import type { DongDiem, DongDiemCskh } from "@/lib/bang-diem-tuan-thuan";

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

/** Đơn huỷ/hoàn lên trong kỳ của từng dòng nhân sự (luật chủ đơn = dkDonCuaNguoi). */
async function demHuyHoan(projectId: number, from: Date, to: Date, ds: Awaited<ReturnType<typeof docNhanSuBanHang>>) {
  const r = await Promise.all(
    ds.map(async (d) => {
      const x = await db.execute<{ n: number }>(sql`
        select count(*)::int as n from shipping_orders s
        where s.project_id = ${projectId} and s.is_mock = false and s.created_at >= ${from} and s.created_at <= ${to}
          and s.status in ('huy', 'tra_hang') and ${dkDonCuaNguoi([d], "s")}`);
      return [d.id, Number(x.rows[0]?.n ?? 0)] as const;
    }),
  );
  return new Map(r);
}

/**
 * BẢNG ĐIỂM TUẦN ĐỘI CSKH & RESALE (01/12/2026). Người = dòng nhân sự nhóm "cskh" đang làm (tài khoản
 * resale + CSKH page). Khách nhận / đã chăm / đơn / doanh thu = `soLieuBanHang` (khớp tab Sale & CSKH);
 * việc D đến hạn trong tuần + đúng hạn = cùng định nghĩa Hồ sơ Sale (xong trước hạn + 1 ngày, khách
 * đang do người đó phụ trách); khách đã chăm = khách khác nhau có nhật ký chăm của người đó hoặc việc D
 * người đó làm xong trong tuần.
 */
export async function bangDiemCskhTuan(projectId: number, from: Date, to: Date): Promise<DongDiemCskh[]> {
  const ds = (await docNhanSuBanHang(projectId)).filter((d) => d.nhom === "cskh" && d.dangLam);
  const uids = ds.map((d) => d.userId).filter((x): x is number => x != null);
  const dsUid = uids.length ? sql.join(uids.map((u) => sql`${u}`), sql`, `) : sql`null`;
  const [so, viec, cham, huy, vt] = await Promise.all([
    soLieuBanHang(projectId, from, to, { role: "admin" }),
    db.execute<{ uid: number; den_han: number; dung_han: number }>(sql`
      select l.resale_user_id as uid, count(*)::int as den_han,
             count(*) filter (where t.status = 'xong' and t.done_at < t.due_at + interval '1 day')::int as dung_han
      from care_tasks t join leads l on l.id = t.lead_id
      where t.project_id = ${projectId} and l.resale_user_id in (${dsUid})
        and t.due_at >= ${from} and t.due_at <= least(${to}::timestamptz, now())
      group by 1`),
    db.execute<{ uid: number; khach: number }>(sql`
      select uid, count(distinct lead_id)::int as khach from (
        select a.user_id as uid, a.lead_id from lead_activities a join leads l on l.id = a.lead_id
        where l.project_id = ${projectId} and a.user_id in (${dsUid})
          and a.created_at >= ${from} and a.created_at <= ${to}
          and a.type::text in ('cham_soc', 'goi', 'note', 'len_don', 'tai_mua')
        union all
        select t.done_by, t.lead_id from care_tasks t
        where t.project_id = ${projectId} and t.done_by in (${dsUid})
          and t.done_at >= ${from} and t.done_at <= ${to}
      ) x group by uid`),
    demHuyHoan(projectId, from, to, ds),
    uids.length ? db.select({ id: users.id, role: users.role, active: users.active }).from(users).where(inArray(users.id, uids)) : Promise.resolve([]),
  ]);
  const viecMap = new Map(viec.rows.map((r) => [Number(r.uid), r]));
  const chamMap = new Map(cham.rows.map((r) => [Number(r.uid), Number(r.khach)]));
  const vtMap = new Map(vt.map((u) => [u.id, u.role as string]));
  const khoa = new Set(vt.filter((u) => !u.active).map((u) => u.id));
  const soMap = new Map(so.cskh.map((s) => [s.id, s]));
  const dong = ds.map((d) => {
    const s = soMap.get(d.id);
    const v = d.userId != null ? viecMap.get(d.userId) : undefined;
    return {
      nsId: d.id,
      ten: d.ten,
      userId: d.userId,
      vaiTro: d.userId != null ? (vtMap.get(d.userId) ?? null) : null,
      nhan: s?.nhan ?? 0,
      daCham: s?.daCham ?? 0,
      viecDenHan: Number(v?.den_han ?? 0),
      viecDungHan: Number(v?.dung_han ?? 0),
      khachCham: d.userId != null ? (chamMap.get(d.userId) ?? 0) : 0,
      soDon: s?.soDon ?? 0,
      doanhThu: s?.doanhThu ?? 0,
      huyHoan: huy.get(d.id) ?? 0,
    };
  });
  // Tài khoản đã khoá, hoặc cả tuần không có gì (không nhận, không chăm, không đơn, không việc đến hạn) → bỏ dòng:
  // bảng nhân sự còn nhiều người cũ (đo 01/12: 9/15 dòng nhóm cskh toàn số 0).
  return dong.filter(
    (d) => !(d.userId != null && khoa.has(d.userId)) && d.nhan + d.khachCham + d.soDon + d.viecDenHan + d.huyHoan > 0,
  );
}
