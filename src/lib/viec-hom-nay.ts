import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  careTasks,
  conversations,
  kichBanCham,
  leadActivities,
  users,
  type User,
} from "@/db/schema";
import { dongSanPhamCuaDon } from "@/lib/dong-san-pham-don";
import { MOC_CHAM } from "@/lib/viec-cham";
import { chonKichBan, noiDungMoc, type KichBan, type NoiDungMoc } from "@/lib/kich-ban-cham";
import { cheLichSuMua } from "@/lib/pham-vi-don";
import type { VaiTroHieuDung } from "@/lib/scope";
import { laChamChung } from "@/lib/cham-chung";
import { coTheKhongPhanHoi, MAU_THAT_BAI, NGAY_DEM_THAT_BAI, NHAN_KHONG_PHAN_HOI, type LocKhongPhanHoi } from "@/lib/khong-phan-hoi";

// ════════════════════════════════════════════════════════════════════════════
// TAB "VIỆC CẦN LÀM HÔM NAY" (28/09/2026 — chủ đặc tả)
//
//  · Lịch D3/D7/D15/D30/D45/D60 tính từ NGÀY GIAO THÀNH CÔNG CỦA TỪNG ĐƠN (viec-cham-sinh.ts).
//  · "Đến hạn hôm nay" chia 4 nhóm theo mốc; "Quá hạn chưa hoàn thành" ghi mốc gốc, ngày
//    đến hạn, số ngày trễ — việc cũ chưa xong VẪN giữ khi khách tới mốc sau.
//  · Trạng thái: Chưa làm (cho) / Đã liên hệ, chờ phản hồi (da_lien_he) / Hoàn thành (xong).
//  · Phân quyền: nhân viên chỉ thấy việc của khách mình phụ trách (leads.resale_user_id);
//    QL/admin thấy cả đội + "Chờ phân công". SẢN PHẨM ĐÃ MUA chỉ hiện cho người phụ trách
//    khách đó và admin — QL chia data xem tên + SĐT (lib/pham-vi-don.ts). Không hiện giá
//    trị đơn / doanh thu ở tab này.
// ════════════════════════════════════════════════════════════════════════════

export type TrangThaiViec = "cho" | "da_lien_he" | "xong";

export type ViecCham = {
  id: number;
  leadId: number;
  ten: string;
  sdt: string;
  /** null = người xem không được thấy sản phẩm của khách này. */
  sanPham: string[] | null;
  giaoLuc: string | null;
  moc: number;
  hanLuc: string;
  treNgay: number;
  nguoiPhuTrach: string | null;
  nguoiPhuTrachId: number | null;
  trangThai: TrangThaiViec;
  phanHoi: string | null;
  /** Khách mang thẻ "Không phản hồi" (02/12/2026). */
  khongPhanHoi: boolean;
  /** Số lần chăm không thành công 180 ngày (nhật ký khớp MAU_THAT_BAI). */
  soThatBai: number;
};

export type ViecHomNay = {
  denHan: Record<number, ViecCham[]>;
  quaHan: ViecCham[];
  quaHanTong: number;
  choPhanCong: ViecCham[];
  laQuanLy: boolean;
};

/** 00:00 hôm nay theo giờ VN (UTC+7, không đổi giờ mùa hè). */
export function dauNgayVn(bayGio = new Date()): Date {
  const ngay = new Date(bayGio.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  return new Date(`${ngay}T00:00:00.000+07:00`);
}

/** Số ngày trễ theo lịch VN giữa ngày đến hạn và hôm nay. */
export function soNgayTre(hanLuc: Date, bayGio = new Date()): number {
  const d = (x: Date) => Math.floor((x.getTime() + 7 * 3600_000) / 86_400_000);
  return Math.max(0, d(bayGio) - d(hanLuc));
}

const GIOI_HAN_QUA_HAN = 300;

type DongDb = {
  id: number;
  moc: number;
  due_at: string;
  status: string;
  phan_hoi: string | null;
  lead_id: number;
  name: string;
  phone: string;
  resale_user_id: number | null;
  nguoi: string | null;
  shipped_at: string | null;
  sp: unknown;
  nhan?: string[] | null;
  so_tb?: number | null;
};

function doiViec(r: DongDb, xemSanPham: (r: DongDb) => boolean, bayGio: Date): ViecCham {
  const han = new Date(r.due_at);
  return {
    id: Number(r.id),
    leadId: Number(r.lead_id),
    ten: r.name,
    sdt: r.phone,
    sanPham: xemSanPham(r)
      ? dongSanPhamCuaDon({ rawResponse: { products: r.sp } }).map((d) => d.ten)
      : null,
    giaoLuc: r.shipped_at ? new Date(r.shipped_at).toISOString() : null,
    moc: Number(r.moc),
    hanLuc: han.toISOString(),
    treNgay: soNgayTre(han, bayGio),
    nguoiPhuTrach: r.nguoi,
    nguoiPhuTrachId: r.resale_user_id == null ? null : Number(r.resale_user_id),
    trangThai: (r.status === "da_lien_he" ? "da_lien_he" : "cho") as TrangThaiViec,
    phanHoi: r.phan_hoi,
    khongPhanHoi: coTheKhongPhanHoi(r.nhan),
    soThatBai: Number(r.so_tb ?? 0),
  };
}

export async function docViecHomNay(opts: {
  user: Pick<User, "id" | "role">;
  vaiTro: VaiTroHieuDung;
  projectId: number;
  /** Lọc quá hạn theo một mốc (tuỳ chọn). */
  mocQuaHan?: number;
  /** Thẻ "Không phản hồi": ẩn / chỉ hiện (mọi nhóm việc). */
  kph?: LocKhongPhanHoi;
  bayGio?: Date;
}): Promise<ViecHomNay> {
  const bayGio = opts.bayGio ?? new Date();
  const dau = dauNgayVn(bayGio);
  const cuoi = new Date(dau.getTime() + 86_400_000);
  const laQuanLy = opts.vaiTro === "admin" || opts.vaiTro === "project_admin" || opts.vaiTro === "ql";
  const laAdmin = opts.user.role === "admin";
  // CHĂM CHUNG (05/10/2026, HC COS): khách chưa ai phụ trách → việc vào thẳng các D cho cả
  // đội (không qua "Chờ phân công"); ai mở việc cũng là người đang chăm khách đó.
  const chamChung = await laChamChung(opts.projectId);
  // Người xem thấy sản phẩm khi là admin hoặc chính người phụ trách khách (job chăm chung:
  // cả khách chưa ai phụ trách — người gọi cần biết khách đã mua gì).
  const xemSanPham = (r: DongDb) =>
    laAdmin || Number(r.resale_user_id) === opts.user.id || (chamChung && r.resale_user_id == null);

  const phamVi = laQuanLy
    ? sql``
    : chamChung
      ? sql`and (l.resale_user_id = ${opts.user.id} or l.resale_user_id is null)`
      : sql`and l.resale_user_id = ${opts.user.id}`;
  // Quá hạn: job thường chỉ việc ĐÃ có người phụ trách (chưa ai → "Chờ phân công").
  const coNguoi = chamChung ? sql`` : sql`and l.resale_user_id is not null`;
  const coBan = sql`
    from care_tasks t
    join leads l on l.id = t.lead_id
    left join users u on u.id = l.resale_user_id
    left join shipping_orders s on s.id = t.shipping_order_id
    where t.project_id = ${opts.projectId}
      and t.status in ('cho', 'da_lien_he')
      and t.moc in (${sql.join(MOC_CHAM.map((m) => sql`${m}`), sql`, `)})
      and l.wholesale = false and l.status <> 'bo'
      ${opts.kph === "an" ? sql`and not (coalesce(l.nhan, '{}') @> array[${NHAN_KHONG_PHAN_HOI}]::text[])` : sql``}
      ${opts.kph === "chi" ? sql`and coalesce(l.nhan, '{}') @> array[${NHAN_KHONG_PHAN_HOI}]::text[]` : sql``}`;
  const cot = sql`t.id, t.moc, t.due_at, t.status, t.phan_hoi, l.id as lead_id, l.name, l.phone,
    l.resale_user_id, u.display_name as nguoi, s.shipped_at,
    coalesce(s.raw_response->'products', s.raw_response->'productList',
             s.raw_request->'products', s.raw_request->'productList') as sp,
    l.nhan,
    (select count(*)::int from lead_activities a
      where a.lead_id = l.id and a.user_id is not null
        and a.created_at > now() - make_interval(days => ${NGAY_DEM_THAT_BAI})
        and a.content ~* ${MAU_THAT_BAI}) as so_tb`;

  const [homNay, quaHan, demQuaHan] = await Promise.all([
    db.execute<DongDb>(sql`select ${cot} ${coBan}
      and t.due_at >= ${dau} and t.due_at < ${cuoi}
      order by t.moc, l.name`),
    db.execute<DongDb>(sql`select ${cot} ${coBan}
      and t.due_at < ${dau} ${coNguoi}
      ${phamVi}
      ${opts.mocQuaHan ? sql`and t.moc = ${opts.mocQuaHan}` : sql``}
      order by t.due_at desc
      limit ${GIOI_HAN_QUA_HAN}`),
    db.execute<{ n: number }>(sql`select count(*)::int as n ${coBan}
      and t.due_at < ${dau} ${coNguoi} ${phamVi}
      ${opts.mocQuaHan ? sql`and t.moc = ${opts.mocQuaHan}` : sql``}`),
  ]);

  const denHan: Record<number, ViecCham[]> = Object.fromEntries(MOC_CHAM.map((m) => [m, []]));
  const choPhanCong: ViecCham[] = [];
  for (const r of homNay.rows) {
    const v = doiViec(r, xemSanPham, bayGio);
    if (r.resale_user_id == null) {
      if (chamChung) denHan[v.moc]?.push(v);
      else if (laQuanLy) choPhanCong.push(v);
      continue;
    }
    if (!laQuanLy && Number(r.resale_user_id) !== opts.user.id) continue;
    denHan[v.moc]?.push(v);
  }
  // Chờ phân công gồm cả việc quá hạn chưa ai nhận (QL/admin cần thấy để chia).
  if (laQuanLy && !chamChung) {
    const chuaAi = await db.execute<DongDb>(sql`select ${cot} ${coBan}
      and t.due_at < ${dau} and l.resale_user_id is null
      order by t.due_at desc limit ${GIOI_HAN_QUA_HAN}`);
    for (const r of chuaAi.rows) choPhanCong.push(doiViec(r, xemSanPham, bayGio));
  }
  return {
    denHan,
    quaHan: quaHan.rows.map((r) => doiViec(r, xemSanPham, bayGio)),
    quaHanTong: Number(demQuaHan.rows[0]?.n ?? 0),
    choPhanCong,
    laQuanLy,
  };
}

export type ChiTietViec = {
  viec: ViecCham;
  kichBan: string | null;
  noiDung: NoiDungMoc | null;
  hoiThoaiId: number | null;
  lichSu: { luc: string; moc: number | null; trangThai: string | null; noiDung: string; boi: string | null }[];
};

/** Mở một việc: kịch bản theo sản phẩm × mốc + lịch sử chăm trước. Kiểm quyền ở đây. */
export async function docChiTietViec(opts: {
  user: Pick<User, "id" | "role">;
  vaiTro: VaiTroHieuDung | null;
  taskId: number;
}): Promise<ChiTietViec | null> {
  const r = await db.execute<DongDb & { project_id: number }>(sql`
    select t.id, t.moc, t.due_at, t.status, t.phan_hoi, t.project_id, l.id as lead_id, l.name, l.phone,
      l.resale_user_id, u.display_name as nguoi, s.shipped_at,
      coalesce(s.raw_response->'products', s.raw_response->'productList',
               s.raw_request->'products', s.raw_request->'productList') as sp
    from care_tasks t join leads l on l.id = t.lead_id
    left join users u on u.id = l.resale_user_id
    left join shipping_orders s on s.id = t.shipping_order_id
    where t.id = ${opts.taskId} and l.wholesale = false`);
  const d = r.rows[0];
  if (!d || !opts.vaiTro) return null;
  const laQuanLy = opts.vaiTro === "admin" || opts.vaiTro === "project_admin" || opts.vaiTro === "ql";
  const chungChuaAi = d.resale_user_id == null && (await laChamChung(Number(d.project_id)));
  if (!laQuanLy && Number(d.resale_user_id) !== opts.user.id && !chungChuaAi) return null;

  const laAdmin = opts.user.role === "admin";
  const viec = doiViec(d, (x) => laAdmin || Number(x.resale_user_id) === opts.user.id || chungChuaAi, new Date());

  const [dsKichBan, hoiThoai, viecCu, ghiChu] = await Promise.all([
    db
      .select()
      .from(kichBanCham)
      .where(and(eq(kichBanCham.projectId, Number(d.project_id)), eq(kichBanCham.daDuyet, true)))
      .orderBy(asc(kichBanCham.thuTu)),
    db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.leadId, viec.leadId))
      .orderBy(desc(conversations.tinCuoiAt))
      .limit(1),
    db
      .select({
        luc: careTasks.capNhatLuc,
        moc: careTasks.moc,
        trangThai: careTasks.status,
        phanHoi: careTasks.phanHoi,
        boi: users.displayName,
      })
      .from(careTasks)
      .leftJoin(users, eq(users.id, careTasks.capNhatBoi))
      .where(and(eq(careTasks.leadId, viec.leadId), sql`${careTasks.phanHoi} is not null`)),
    db
      .select({
        luc: leadActivities.createdAt,
        noiDung: leadActivities.content,
        userId: leadActivities.userId,
        boi: users.displayName,
      })
      .from(leadActivities)
      .leftJoin(users, eq(users.id, leadActivities.userId))
      .where(
        and(
          eq(leadActivities.leadId, viec.leadId),
          inArray(leadActivities.type, ["cham_soc", "note"]),
          sql`${leadActivities.userId} is not null`,
        ),
      )
      .orderBy(desc(leadActivities.createdAt))
      .limit(15),
  ]);

  // Kịch bản: theo sản phẩm của ĐƠN (người không được xem sản phẩm vẫn nhận kịch bản mặc
  // định — không lộ sản phẩm qua tên kịch bản).
  const kb = chonKichBan(
    dsKichBan.map((k) => ({
      id: k.id,
      ten: k.ten,
      tuKhoa: k.tuKhoa,
      macDinh: k.macDinh,
      thuTu: k.thuTu,
      daDuyet: k.daDuyet,
      theoMoc: (k.theoMoc ?? {}) as KichBan["theoMoc"],
    })),
    viec.sanPham ?? [],
  );

  const lichSu: ChiTietViec["lichSu"] = [
    ...viecCu.map((v) => ({
      luc: (v.luc ?? new Date(0)).toISOString(),
      moc: v.moc,
      trangThai: v.trangThai,
      noiDung: v.phanHoi ?? "",
      boi: v.boi,
    })),
    ...ghiChu.map((g) => ({
      luc: g.luc.toISOString(),
      moc: null,
      trangThai: null,
      // Ghi chú người khác: bỏ tóm tắt lịch sử mua + che tiền (phân quyền đơn).
      noiDung:
        (laAdmin || g.userId === opts.user.id || Number(d.resale_user_id) === opts.user.id
          ? g.noiDung
          : cheLichSuMua(g.noiDung)) ?? "",
      boi: g.boi,
    })),
  ]
    .filter((x) => x.noiDung.trim())
    .sort((a, b) => b.luc.localeCompare(a.luc))
    .slice(0, 20);

  return {
    viec,
    kichBan: kb?.ten ?? null,
    noiDung: noiDungMoc(kb, viec.moc, viec.ten),
    hoiThoaiId: hoiThoai[0]?.id ?? null,
    lichSu,
  };
}
