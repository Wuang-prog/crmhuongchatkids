import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { nhanSuBanHang, nhanhSaleMap, users, type User } from "@/db/schema";
import {
  chuDon,
  chuHoiThoai,
  chuanHoaTen,
  dungTraCuu,
  phanTram,
  soNgayCuaKy,
  type ChoTrung,
  type DongNhanSu,
} from "@/lib/nhan-su-ban-hang";
import { donTinhDoanhThuSql, tienHangDonSql } from "@/lib/tien-hang-don";
import { canSeeWholesale } from "@/lib/wholesale";

// ════════════════════════════════════════════════════════════════════════════
// SỐ LIỆU TAB "SALE & CSKH" (25/09/2026). Chủ yêu cầu:
//   CSKH: lọc ngày/tháng/năm · nhận bao nhiêu số/ngày · đã chăm bao nhiêu · doanh thu
//   Sale: tổng mess nhận · số đơn · doanh thu
//
// Hai đội làm việc ở HAI HỆ khác nhau (đo 09/2026, job hcmab):
//   · SALE chat trên Pancake, nhận việc bằng THẺ TÊN trên hội thoại, lên đơn THẲNG trên
//     Nhanh — không có tài khoản CRM.
//   · CSKH có tài khoản CRM, nhận KHÁCH GIAO CHĂM (resale_assigned_at), lên đơn từ CRM.
// Bảng `nhan_su_ban_hang` nối người ↔ thẻ ↔ tên Nhanh ↔ tài khoản (lib/nhan-su-ban-hang.ts).
//
// DOANH THU theo người = tiền hàng đơn Nhanh LÊN TRONG KỲ (trừ huỷ/hoàn) — xem
// lib/tien-hang-don.ts. KHÁC "Doanh thu tháng" của Dashboard (tính theo ngày chốt khách +
// đơn tái mua ghi trong CRM, KHÔNG gồm đơn mua lại lên thẳng trên Nhanh) — trang phải nói.
// ════════════════════════════════════════════════════════════════════════════

/** Tin nhắn khách chỉ có đủ trong CRM từ ngày này (bắt đầu đồng bộ đầy đủ hộp thư). */
export const MOC_DU_TIN_NHAN = "2026-09-15";

/** Loại hoạt động coi là "ĐÃ CHĂM" một khách được giao (có người thật làm việc với khách). */
const HOAT_DONG_CHAM = ["cham_soc", "goi", "note", "len_don", "tai_mua"] as const;

export async function docNhanSuBanHang(projectId: number): Promise<DongNhanSu[]> {
  const [rows, map] = await Promise.all([
    db
      .select()
      .from(nhanSuBanHang)
      .where(eq(nhanSuBanHang.projectId, projectId))
      .orderBy(asc(nhanSuBanHang.nhom), asc(nhanSuBanHang.ten)),
    // Bảng gán cũ ở trang Bán hàng (tên Nhanh → tài khoản CRM): dùng CHUNG, không để hai
    // chỗ khai lệch nhau. Tên gán ở đó tự nhập vào dòng có cùng tài khoản.
    db
      .select({ userId: nhanhSaleMap.userId, tenNhanh: nhanhSaleMap.tenNhanh })
      .from(nhanhSaleMap)
      .where(eq(nhanhSaleMap.projectId, projectId)),
  ]);
  return rows.map((r) => {
    const them = map.filter((m) => r.userId != null && m.userId === r.userId).map((m) => m.tenNhanh);
    const ten = [...r.tenNhanh];
    for (const t of them)
      if (!ten.some((x) => chuanHoaTen(x) === chuanHoaTen(t))) ten.push(t);
    return {
      id: r.id,
      ten: r.ten,
      nhom: r.nhom,
      userId: r.userId,
      thePancake: r.thePancake,
      tenNhanh: ten,
      dangLam: r.dangLam,
      teamId: r.nhomBanHangId,
    };
  });
}

export type DongCskh = {
  id: number;
  ten: string;
  dangLam: boolean;
  /** Khách được giao chăm trong kỳ (theo ngày giao). */
  nhan: number;
  /** Trung bình mỗi ngày của kỳ (tính tới hôm nay nếu kỳ chưa hết). */
  nhanMoiNgay: number;
  /** Trong số `nhan`: đã có hoạt động của CHÍNH người đó sau khi giao (tính tới hiện tại). */
  daCham: number;
  tiLeCham: number | null;
  soDon: number;
  doanhThu: number;
};

export type DongSaleChat = {
  id: number;
  ten: string;
  dangLam: boolean;
  /** Hội thoại mang thẻ tên người này, có tin KHÁCH trong kỳ (cả khách cũ quay lại). */
  messNhan: number;
  soDon: number;
  /** % đơn / mess nhận. */
  hieuSuat: number | null;
  doanhThu: number;
};

export type SoLieuBanHang = {
  soNgay: number;
  cskh: DongCskh[];
  sale: DongSaleChat[];
  /** Khách giao chăm theo từng ngày × người (bảng "theo ngày" của CSKH). */
  theoNgay: { ngay: string; theoNguoi: Record<number, number>; tong: number }[];
  /** Dấu vết CHƯA gán cho ai — để QL bổ sung vào bảng nhân sự. */
  chuaNoi: {
    the: { ten: string; soHoiThoai: number }[];
    nhanh: { ten: string; soDon: number; doanhThu: number }[];
    /** Đơn do tài khoản CRM tạo mà tài khoản đó chưa có trong bảng. */
    taiKhoan: { userId: number; ten: string; soDon: number; doanhThu: number }[];
  };
  trung: ChoTrung[];
  /** Tổng MỌI đơn trong kỳ (kể cả chưa nối) — để đối chiếu, không mất tiền nào khỏi mắt. */
  tongDon: { soDon: number; doanhThu: number };
  /** Kỳ bắt đầu trước khi hộp thư đồng bộ đủ → số mess thiếu. */
  thieuTinNhan: boolean;
};

export async function soLieuBanHang(
  projectId: number,
  from: Date,
  to: Date,
  user: Pick<User, "role">,
): Promise<SoLieuBanHang> {
  const ds = await docNhanSuBanHang(projectId);
  const tra = dungTraCuu(ds);
  const anSi = canSeeWholesale(user)
    ? sql``
    : sql`and l.wholesale = false`;

  const [donR, nhanR, hoiThoaiR] = await Promise.all([
    // ĐƠN: gom sẵn theo (người bấm CRM, tên NV Nhanh) — vài chục dòng thay vì hàng trăm đơn.
    db.execute<{ created_by: number | null; ten_nhanh: string | null; so_don: number; doanh_thu: string }>(sql`
      select s.created_by,
             case when s.created_by is null then s.raw_response->'info'->>'saleName' end as ten_nhanh,
             count(*)::int as so_don,
             sum(${tienHangDonSql("s")})::bigint as doanh_thu
      from shipping_orders s
      where ${donTinhDoanhThuSql("s", projectId, from, to, user)}
      group by 1, 2`),
    // KHÁCH GIAO CHĂM theo ngày × người, kèm "đã chăm" = có hoạt động của CHÍNH người được
    // giao, SAU lúc giao (không cắt ở cuối kỳ: hỏi "tới giờ đã chăm được bao nhiêu").
    db.execute<{ uid: number; ngay: string; nhan: number; da_cham: number }>(sql`
      select l.resale_user_id as uid,
             to_char(l.resale_assigned_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') as ngay,
             count(*)::int as nhan,
             count(*) filter (where exists (
               select 1 from lead_activities a
               where a.lead_id = l.id and a.user_id = l.resale_user_id
                 and a.created_at >= l.resale_assigned_at
                 and a.type::text in (${sql.join(HOAT_DONG_CHAM.map((t) => sql`${t}`), sql`, `)})
             ))::int as da_cham
      from leads l
      where l.project_id = ${projectId}
        and l.resale_user_id is not null
        and l.resale_assigned_at >= ${from} and l.resale_assigned_at <= ${to}
        ${anSi}
      group by 1, 2`),
    // MESS NHẬN của Sale: hội thoại CÓ THẺ, có tin khách trong kỳ. Lọc `tin_cuoi_at >= from`
    // trước (chỉ mục project_id, tin_cuoi_at) — hội thoại có tin trong kỳ thì tin cuối chắc
    // chắn ≥ đầu kỳ — rồi mới dò bảng tin qua chỉ mục (conversation_id, gui_luc).
    db.execute<{ nhan: string[] }>(sql`
      select c.nhan
      from conversations c
      where c.project_id = ${projectId}
        and c.tin_cuoi_at >= ${from}
        and cardinality(c.nhan) > 0
        and exists (
          select 1 from conversation_messages m
          where m.conversation_id = c.id and m.tu_khach
            and m.gui_luc >= ${from} and m.gui_luc <= ${to}
        )`),
  ]);

  // ── Gán đơn cho người ─────────────────────────────────────────────────────────
  const donTheo = new Map<number, { soDon: number; doanhThu: number }>();
  const nhanhChuaNoi = new Map<string, { ten: string; soDon: number; doanhThu: number }>();
  const tkChuaNoi = new Map<number, { soDon: number; doanhThu: number }>();
  let tongSoDon = 0;
  let tongDoanhThu = 0;
  for (const r of donR.rows) {
    const soDon = Number(r.so_don);
    const doanhThu = Number(r.doanh_thu);
    tongSoDon += soDon;
    tongDoanhThu += doanhThu;
    const chu = chuDon(tra, { createdBy: r.created_by, tenNhanh: r.ten_nhanh });
    if (chu != null) {
      const d = donTheo.get(chu) ?? { soDon: 0, doanhThu: 0 };
      d.soDon += soDon;
      d.doanhThu += doanhThu;
      donTheo.set(chu, d);
    } else if (r.created_by != null) {
      const d = tkChuaNoi.get(r.created_by) ?? { soDon: 0, doanhThu: 0 };
      d.soDon += soDon;
      d.doanhThu += doanhThu;
      tkChuaNoi.set(r.created_by, d);
    } else {
      const ten = (r.ten_nhanh ?? "").trim() || "(đơn Nhanh không ghi tên NV)";
      const k = chuanHoaTen(ten);
      const d = nhanhChuaNoi.get(k) ?? { ten, soDon: 0, doanhThu: 0 };
      d.soDon += soDon;
      d.doanhThu += doanhThu;
      nhanhChuaNoi.set(k, d);
    }
  }

  // ── Khách giao chăm ───────────────────────────────────────────────────────────
  const nhanTheo = new Map<number, { nhan: number; daCham: number }>();
  const ngayMap = new Map<string, Record<number, number>>();
  for (const r of nhanR.rows) {
    const chu = tra.theoUser.get(Number(r.uid));
    if (chu == null) continue; // tài khoản không nằm trong bảng nhân sự
    const d = nhanTheo.get(chu) ?? { nhan: 0, daCham: 0 };
    d.nhan += Number(r.nhan);
    d.daCham += Number(r.da_cham);
    nhanTheo.set(chu, d);
    const ngay = ngayMap.get(r.ngay) ?? {};
    ngay[chu] = (ngay[chu] ?? 0) + Number(r.nhan);
    ngayMap.set(r.ngay, ngay);
  }

  // ── Mess nhận ──────────────────────────────────────────────────────────────────
  const messTheo = new Map<number, number>();
  const theChuaNoi = new Map<string, { ten: string; soHoiThoai: number }>();
  for (const r of hoiThoaiR.rows) {
    for (const id of chuHoiThoai(tra, r.nhan)) messTheo.set(id, (messTheo.get(id) ?? 0) + 1);
    for (const t of r.nhan ?? []) {
      const k = chuanHoaTen(t);
      if (!k || tra.theoThe.has(k)) continue;
      const d = theChuaNoi.get(k) ?? { ten: t.trim(), soHoiThoai: 0 };
      d.soHoiThoai += 1;
      theChuaNoi.set(k, d);
    }
  }

  const soNgay = soNgayCuaKy(from, to);

  const cskh: DongCskh[] = ds
    .filter((d) => d.nhom === "cskh")
    .map((d) => {
      const n = nhanTheo.get(d.id) ?? { nhan: 0, daCham: 0 };
      const don = donTheo.get(d.id) ?? { soDon: 0, doanhThu: 0 };
      return {
        id: d.id,
        ten: d.ten,
        dangLam: d.dangLam,
        nhan: n.nhan,
        nhanMoiNgay: Math.round((n.nhan / soNgay) * 10) / 10,
        daCham: n.daCham,
        tiLeCham: phanTram(n.daCham, n.nhan),
        soDon: don.soDon,
        doanhThu: don.doanhThu,
      };
    })
    // Người nghỉ mà kỳ này không có gì thì không chiếm dòng; người đang làm luôn hiện
    // (một dòng 0 nhận / 0 đơn cũng là thông tin — QL cần thấy ai đang ngồi không).
    .filter((r) => r.dangLam || r.nhan > 0 || r.soDon > 0)
    .sort((a, b) => b.doanhThu - a.doanhThu || b.nhan - a.nhan);

  const sale: DongSaleChat[] = ds
    .filter((d) => d.nhom === "sale")
    .map((d) => {
      const mess = messTheo.get(d.id) ?? 0;
      const don = donTheo.get(d.id) ?? { soDon: 0, doanhThu: 0 };
      return {
        id: d.id,
        ten: d.ten,
        dangLam: d.dangLam,
        messNhan: mess,
        soDon: don.soDon,
        hieuSuat: phanTram(don.soDon, mess),
        doanhThu: don.doanhThu,
      };
    })
    .filter((r) => r.dangLam || r.messNhan > 0 || r.soDon > 0)
    .sort((a, b) => b.doanhThu - a.doanhThu || b.messNhan - a.messNhan);

  const theoNgay = [...ngayMap.entries()]
    .map(([ngay, theoNguoi]) => ({
      ngay,
      theoNguoi,
      tong: Object.values(theoNguoi).reduce((t, v) => t + v, 0),
    }))
    .sort((a, b) => b.ngay.localeCompare(a.ngay));

  // Tên tài khoản CRM chưa có trong bảng — lấy một lượt.
  const idsTk = [...tkChuaNoi.keys()];
  const tenTk = idsTk.length
    ? await db
        .select({ id: users.id, ten: users.displayName })
        .from(users)
        .where(sql`${users.id} in (${sql.join(idsTk.map((i) => sql`${i}`), sql`, `)})`)
    : [];
  const tenTkMap = new Map(tenTk.map((u) => [u.id, u.ten]));

  return {
    soNgay,
    cskh,
    sale,
    theoNgay,
    chuaNoi: {
      the: [...theChuaNoi.values()].sort((a, b) => b.soHoiThoai - a.soHoiThoai),
      nhanh: [...nhanhChuaNoi.values()].sort((a, b) => b.doanhThu - a.doanhThu),
      taiKhoan: idsTk
        .map((id) => ({ userId: id, ten: tenTkMap.get(id) ?? `#${id}`, ...tkChuaNoi.get(id)! }))
        .sort((a, b) => b.doanhThu - a.doanhThu),
    },
    trung: tra.trung,
    tongDon: { soDon: tongSoDon, doanhThu: tongDoanhThu },
    thieuTinNhan: from < new Date(`${MOC_DU_TIN_NHAN}T00:00:00+07:00`),
  };
}

/**
 * SỐ CỦA MỘT TÀI KHOẢN CSKH PAGE cho trang "Doanh số của tôi" (25/09/2026) — CÙNG cách
 * tính với tab Sale & CSKH và Dashboard (đơn Nhanh, tiền hàng), để ba nơi không lệch.
 *   · Tài khoản ĐÃ được QL nối vào bảng nhân sự → lấy đúng dòng đó (gồm cả đơn người đó
 *     lên thẳng trên Nhanh bằng tên NV, và mess nhận theo thẻ Pancake nếu có khai thẻ).
 *   · CHƯA nối → chỉ đếm đơn tài khoản này tự lên từ CRM; mess nhận = null (chưa biết
 *     thẻ nào là của họ, không bịa số).
 */
export async function soLieuCaNhanPage(
  projectId: number,
  userId: number,
  from: Date,
  to: Date,
  user: Pick<User, "role">,
): Promise<{ daNoi: boolean; coThe: boolean; messNhan: number | null; soDon: number; doanhThu: number }> {
  const ds = await docNhanSuBanHang(projectId);
  const dong = ds.find((d) => d.userId === userId);
  if (dong) {
    const so = await soLieuBanHang(projectId, from, to, user);
    const r = so.sale.find((x) => x.id === dong.id);
    const c = so.cskh.find((x) => x.id === dong.id);
    return {
      daNoi: true,
      coThe: dong.thePancake.length > 0,
      messNhan: dong.thePancake.length > 0 ? (r?.messNhan ?? 0) : null,
      soDon: r?.soDon ?? c?.soDon ?? 0,
      doanhThu: r?.doanhThu ?? c?.doanhThu ?? 0,
    };
  }
  const q = await db.execute<{ so_don: number; doanh_thu: string | null }>(sql`
    select count(*)::int as so_don, sum(${tienHangDonSql("s")})::bigint as doanh_thu
    from shipping_orders s
    where ${donTinhDoanhThuSql("s", projectId, from, to, user)} and s.created_by = ${userId}`);
  return {
    daNoi: false,
    coThe: false,
    messNhan: null,
    soDon: Number(q.rows[0]?.so_don ?? 0),
    doanhThu: Number(q.rows[0]?.doanh_thu ?? 0),
  };
}
