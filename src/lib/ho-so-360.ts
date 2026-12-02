import "server-only";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { xemZaloOA } from "@/lib/quyen-zalo-oa";
import { db } from "@/db";
import {
  careTasks,
  channelAccounts,
  conversations,
  leadActivities,
  leads,
  resaleOrders,
  shippingOrders,
  users,
  type User,
} from "@/db/schema";
import {
  cheLichSuMua,
  dieuKienDonXemDuoc,
  dieuKienTaiMuaXemDuoc,
  laNguoiCham,
  chiSdtVoiKhach,
  locNhatKy,
  xemHopThu,
  xemToanBoDon,
} from "@/lib/pham-vi-don";
import { danhTinhKhac, thongKeMuaTheoLead, type ThongKeMua } from "@/lib/ho-so-khach";
import { tinhDiemKhach, type DiemKhach } from "@/lib/hang-khach";
import { dungHanhTrinh, type BuocHanhTrinh } from "@/lib/hanh-trinh-khach";
import { dongSanPhamCuaDon } from "@/lib/dong-san-pham-don";
import { lienKetNgoai, type LienKetNgoai } from "@/lib/lien-ket-hoi-thoai";
import { resolveLeadProvince } from "@/lib/lead-geo";
import { customerTag } from "@/lib/customer-tag";
import { NHAN_MOC, type MocCham } from "@/lib/viec-cham";
import type { ShippingStatusValue } from "@/lib/shipping-meta";

// ════════════════════════════════════════════════════════════════════════════
// TRANG "THÔNG TIN KHÁCH HÀNG" (hồ sơ 360, 18/09/2026) — gom MỌI thứ CRM biết về một
// khách vào một lần đọc. Chỉ dữ liệu THẬT: không email/ngày sinh (CRM không thu), không
// dự báo. Mọi con số đều truy được về bảng gốc.
// ════════════════════════════════════════════════════════════════════════════

export type KenhTuongTac = {
  key: "dien_thoai" | "facebook" | "zalo" | "instagram" | "nhanh";
  label: string;
  so: number;
  donVi: string;
};

export type HoiThoai360 = {
  id: number;
  khachTen: string | null;
  page: string;
  kenh: string;
  tinCuoi: string | null;
  tinCuoiAt: string | null;
  tinCuoiTuKhach: boolean | null;
  soTin: number;
  ngoai: LienKetNgoai[];
};

export type DonHang360 = {
  id: number;
  loai: "nhanh" | "tai_mua";
  ma: string | null;
  luc: string;
  sanPham: string;
  tien: number | null;
  status: ShippingStatusValue | null;
};

export type GhiChu360 = {
  id: string;
  loai: "note" | "cham_soc" | "hop_thu";
  noiDung: string;
  boi: string;
  luc: string;
};

export type DeXuat = { icon: "goi" | "cham" | "giao" | "vip" | "ngu"; tieuDe: string; phu: string | null };

export type SanPham360 = {
  ten: string;
  ma: string | null;
  /** Số đơn giao thành công có mặt sản phẩm. */
  soLan: number;
  /** Tổng số lượng qua các đơn. */
  soLuong: number;
  donGiaGanNhat: number;
};

export type HoSo360 = {
  thongKe: ThongKeMua;
  diem: DiemKhach;
  sanPham: SanPham360[];
  danhTinh: { ten: string[]; diaChi: string[] };
  tinh: string | null;
  nhanKhuVuc: string | null;
  nguon: string;
  kenh: KenhTuongTac[];
  hoiThoai: HoiThoai360[];
  donHang: DonHang360[];
  ghiChu: GhiChu360[];
  hanhTrinh: BuocHanhTrinh[];
  deXuat: DeXuat[];
  /** Tần suất mua: đơn / tháng kể từ đơn đầu (null khi < 2 đơn). */
  donMoiThang: number | null;
};

type LeadDauVao = {
  id: number;
  projectId: number;
  name: string;
  phone: string;
  address: string | null;
  status: string;
  sourceMeta: unknown;
  nhan: string[] | null;
  createdAt: Date;
  assignedAt: Date | null;
  closedAt: Date | null;
  realValue: number | null;
  value: number | null;
  deliveredAt: Date | null;
  resaleAssignedAt: Date | null;
  resaleNextAt: Date | null;
  henLaiAt: Date | null;
  assignee?: { displayName: string } | null;
  resaleUser?: { displayName: string } | null;
  resaleUserId?: number | null;
};

function nguonCua(l: LeadDauVao): string {
  const the = (l.nhan ?? []).find((t) => t.startsWith("Từ page:"));
  if (the) return the;
  const m = (l.sourceMeta as Record<string, unknown> | null) ?? {};
  if (m.tu_hop_thu === true) return "Hộp thư";
  if (m.imported === true && m.import_source === "sheet") return "Landing (Sheet cũ)";
  if (m.imported === true) return "Đơn Nhanh.vn";
  if (m.campaign_name || m.utm_campaign)
    return `Quảng cáo · ${String(m.campaign_name ?? m.utm_campaign)}`;
  if (m.campaign_id || m.fbclid || m.landing_url) return "Landing";
  return "Thêm tay";
}

/**
 * `nguoiXem` (28/09/2026 — phân quyền đơn): không phải admin thì lịch sử mua, tổng tiền,
 * sản phẩm, tái mua chỉ gồm đơn GHI NHẬN CHO NGƯỜI XEM; ghi chú của người khác che số tiền.
 */
export async function docHoSo360(
  l: LeadDauVao,
  nguoiXem: Pick<User, "id" | "role">,
  now = Date.now(),
): Promise<HoSo360> {
  // Đơn XEM ĐƯỢC: của mình + mọi đơn nếu mình là người được giao chăm khách (29/09/2026).
  const donCuaToi = await dieuKienDonXemDuoc(nguoiXem, "shipping_orders");
  const taiMuaCuaToi = dieuKienTaiMuaXemDuoc(nguoiXem, "resale_orders");
  const nguoiCham = laNguoiCham(nguoiXem, l);
  // Telesale: không xem hội thoại page; khách từ page thì chỉ lấy SĐT (lib/pham-vi-don).
  const coHopThu = await xemHopThu(nguoiXem);
  // Hội thoại Zalo OA chỉ người có quyền Zalo OA thấy (02/12/2026, lib/quyen-zalo-oa.ts).
  const coZalo = await xemZaloOA(nguoiXem);
  const chiSdt = await chiSdtVoiKhach(nguoiXem, l);
  // MỌI HỒ SƠ CÙNG KHÁCH (07/10/2026 — chủ: "khách đã mua hàng của tôi rồi nhưng chỉ hiện địa chỉ
  // và sđt, không có lịch sử mua"): cùng 9 số cuối SĐT trong job. Đơn / tái mua / thống kê gộp hết.
  const duoi = (l.phone ?? "").replace(/\D/g, "").slice(-9);
  const idsCungKhach =
    duoi.length === 9
      ? (
          await db.execute<{ id: number }>(sql`
            select id from leads where project_id = ${l.projectId}
              and right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 9) = ${duoi}`)
        ).rows.map((r) => Number(r.id))
      : [l.id];
  if (!idsCungKhach.includes(l.id)) idsCungKhach.push(l.id);
  const [tkMap, danhTinh, tinh, htRows, hdRows, donRows, tmRows, vcRows, noteRows, ghiChuHopThu] =
    await Promise.all([
      thongKeMuaTheoLead([l.id], nguoiXem, now, { theoSdt: true }),
      danhTinhKhac(l),
      resolveLeadProvince(l),
      // Hội thoại + số tin (đếm bảng tin đã đồng bộ).
      db
        .select({
          id: conversations.id,
          khachTen: conversations.khachTen,
          tinCuoi: conversations.tinCuoi,
          tinCuoiAt: conversations.tinCuoiAt,
          tinCuoiTuKhach: conversations.tinCuoiTuKhach,
          khachExternalId: conversations.khachExternalId,
          externalId: conversations.externalId,
          page: channelAccounts.ten,
          kenh: channelAccounts.kenh,
          nhaCungCap: channelAccounts.nhaCungCap,
          pageExternalId: channelAccounts.externalId,
          soTin: sql<number>`(select count(*)::int from conversation_messages m where m.conversation_id = ${conversations.id})`,
        })
        .from(conversations)
        .innerJoin(channelAccounts, eq(channelAccounts.id, conversations.channelAccountId))
        .where(and(eq(conversations.leadId, l.id), coZalo ? undefined : ne(channelAccounts.kenh, "zalo_oa")))
        .orderBy(desc(conversations.tinCuoiAt))
        .limit(10),
      // Đếm hoạt động NGƯỜI làm + mốc đầu tiên của gọi / chăm sóc.
      db.execute<{
        so_goi: number;
        so_note: number;
        so_cham: number;
        goi_dau_at: string | null;
        goi_dau_boi: string | null;
        cham_dau_at: string | null;
        cham_dau_boi: string | null;
      }>(sql`
        select
          (count(*) filter (where a.type = 'goi'))::int as so_goi,
          (count(*) filter (where a.type = 'note'))::int as so_note,
          (count(*) filter (where a.type = 'cham_soc'))::int as so_cham,
          (select a2.created_at from lead_activities a2 where a2.lead_id = ${l.id} and a2.user_id is not null and a2.type = 'goi' order by a2.created_at asc limit 1) as goi_dau_at,
          (select u.display_name from lead_activities a2 join users u on u.id = a2.user_id where a2.lead_id = ${l.id} and a2.type = 'goi' order by a2.created_at asc limit 1) as goi_dau_boi,
          (select a2.created_at from lead_activities a2 where a2.lead_id = ${l.id} and a2.user_id is not null and a2.type = 'cham_soc' order by a2.created_at asc limit 1) as cham_dau_at,
          (select u.display_name from lead_activities a2 join users u on u.id = a2.user_id where a2.lead_id = ${l.id} and a2.type = 'cham_soc' order by a2.created_at asc limit 1) as cham_dau_boi
        from lead_activities a
        where a.lead_id = ${l.id} and a.user_id is not null
      `),
      db
        .select({
          id: shippingOrders.id,
          nhanhOrderId: shippingOrders.nhanhOrderId,
          status: shippingOrders.status,
          codAmount: shippingOrders.codAmount,
          createdAt: shippingOrders.createdAt,
          shippedAt: shippingOrders.shippedAt,
          rawRequest: shippingOrders.rawRequest,
          rawResponse: shippingOrders.rawResponse,
        })
        .from(shippingOrders)
        .where(and(inArray(shippingOrders.leadId, idsCungKhach), eq(shippingOrders.isMock, false), donCuaToi))
        .orderBy(desc(shippingOrders.createdAt))
        .limit(60),
      db
        .select({
          id: resaleOrders.id,
          value: resaleOrders.value,
          product: resaleOrders.product,
          closedAt: resaleOrders.closedAt,
        })
        .from(resaleOrders)
        .where(and(inArray(resaleOrders.leadId, idsCungKhach), taiMuaCuaToi))
        .orderBy(desc(resaleOrders.closedAt))
        .limit(30),
      db
        .select({ moc: careTasks.moc, dueAt: careTasks.dueAt })
        .from(careTasks)
        .where(and(eq(careTasks.leadId, l.id), eq(careTasks.status, "cho")))
        .orderBy(careTasks.dueAt)
        .limit(5),
      db
        .select({
          id: leadActivities.id,
          type: leadActivities.type,
          content: leadActivities.content,
          userId: leadActivities.userId,
          createdAt: leadActivities.createdAt,
          boi: users.displayName,
        })
        .from(leadActivities)
        .leftJoin(users, eq(users.id, leadActivities.userId))
        .where(
          and(
            eq(leadActivities.leadId, l.id),
            sql`${leadActivities.userId} is not null`,
            sql`${leadActivities.type} in ('note','cham_soc')`,
            sql`coalesce(${leadActivities.content}, '') <> ''`,
          ),
        )
        .orderBy(desc(leadActivities.createdAt))
        .limit(20),
      db.execute<{ id: number; noi_dung: string; user_id: number | null; boi: string | null; luc: string }>(sql`
        select n.id, n.noi_dung, n.user_id, u.display_name as boi, n.created_at as luc
        from conversation_notes n
        join conversations c on c.id = n.conversation_id
        left join users u on u.id = n.user_id
        where c.lead_id = ${l.id}
        order by n.created_at desc
        limit 10
      `),
    ]);

  const thongKe = tkMap.get(l.id)!;
  const diem = tinhDiemKhach(
    {
      soDonGiao: thongKe.soDonGiao,
      tongTien: thongKe.tongTien,
      soDonHong: thongKe.soDonHong,
      donCuoiAt: thongKe.donCuoiAt,
    },
    now,
  );
  const hd = hdRows.rows[0];

  // Kênh tương tác — chỉ kênh CÓ dữ liệu + điện thoại (luôn hiện, là kênh chính).
  const soTinTheoKenh = new Map<string, number>();
  for (const h of coHopThu ? htRows : [])
    soTinTheoKenh.set(h.kenh, (soTinTheoKenh.get(h.kenh) ?? 0) + Number(h.soTin));
  const kenh: KenhTuongTac[] = [
    { key: "dien_thoai", label: "Điện thoại", so: Number(hd?.so_goi ?? 0), donVi: "cuộc gọi" },
  ];
  if (soTinTheoKenh.has("facebook"))
    kenh.push({ key: "facebook", label: "Facebook", so: soTinTheoKenh.get("facebook")!, donVi: "tin nhắn" });
  if (soTinTheoKenh.has("zalo_oa"))
    kenh.push({ key: "zalo", label: "Zalo", so: soTinTheoKenh.get("zalo_oa")!, donVi: "tin nhắn" });
  if (soTinTheoKenh.has("instagram"))
    kenh.push({ key: "instagram", label: "Instagram", so: soTinTheoKenh.get("instagram")!, donVi: "tin nhắn" });
  if (donRows.length > 0)
    kenh.push({ key: "nhanh", label: "Nhanh.vn", so: donRows.length, donVi: "đơn giao" });

  const hoiThoai: HoiThoai360[] = (coHopThu ? htRows : []).map((h) => ({
    id: h.id,
    khachTen: h.khachTen,
    page: h.page,
    kenh: h.kenh,
    tinCuoi: h.tinCuoi,
    tinCuoiAt: h.tinCuoiAt?.toISOString() ?? null,
    tinCuoiTuKhach: h.tinCuoiTuKhach,
    soTin: Number(h.soTin),
    ngoai: lienKetNgoai(h),
  }));

  // Sản phẩm mua nhiều: gom theo TÊN qua các đơn giao thành công (donRows đã sắp mới→cũ
  // nên đơn giá gặp đầu tiên là đơn giá gần nhất).
  const spMap = new Map<string, SanPham360>();
  for (const d of donRows) {
    if (d.status !== "da_giao") continue;
    for (const x of dongSanPhamCuaDon(d)) {
      const k = x.ten.trim().toLowerCase();
      const cu = spMap.get(k);
      if (cu) {
        cu.soLan += 1;
        cu.soLuong += x.soLuong;
        if (!cu.ma && x.ma) cu.ma = x.ma;
      } else {
        spMap.set(k, {
          ten: x.ten,
          ma: x.ma,
          soLan: 1,
          soLuong: x.soLuong,
          donGiaGanNhat: x.donGia,
        });
      }
    }
  }
  const sanPham = [...spMap.values()]
    .sort((a, b) => b.soLan - a.soLan || b.soLuong - a.soLuong)
    .slice(0, 6);

  // Lịch sử mua: đơn Nhanh + đơn tái mua ghi tay, gộp theo thời gian.
  const donHang: DonHang360[] = [
    ...donRows.map((d) => {
      const dong = dongSanPhamCuaDon(d);
      return {
        id: d.id,
        loai: "nhanh" as const,
        ma: d.nhanhOrderId,
        luc: (d.shippedAt ?? d.createdAt).toISOString(),
        sanPham: dong.length
          ? dong.map((x) => (x.soLuong > 1 ? `${x.ten} ×${x.soLuong}` : x.ten)).join(" · ")
          : "—",
        tien: d.codAmount,
        status: d.status,
      };
    }),
    ...tmRows.map((t) => ({
      id: t.id,
      loai: "tai_mua" as const,
      ma: null,
      luc: t.closedAt.toISOString(),
      sanPham: t.product ?? "Đơn tái mua",
      tien: t.value,
      status: null,
    })),
  ].sort((a, b) => b.luc.localeCompare(a.luc));

  const cuaNguoiKhac = (uid: number | null) =>
    !xemToanBoDon(nguoiXem) && !nguoiCham && uid !== nguoiXem.id;
  // Lọc nhật ký theo người xem: bỏ dòng nhắc mã đơn không phải của mình (lib/pham-vi-don).
  const noteHien = await locNhatKy(
    nguoiXem,
    noteRows,
    donRows.map((d) => d.nhanhOrderId),
    chiSdt,
    nguoiCham,
  );
  const ghiChu: GhiChu360[] = [
    ...noteHien.map((n) => ({
      id: `a${n.id}`,
      loai: n.type === "cham_soc" ? ("cham_soc" as const) : ("note" as const),
      // Ghi chú của NGƯỜI KHÁC: che số tiền (giá, COD) với người không phải admin.
      noiDung: n.content ?? "",
      boi: n.boi ?? "Hệ thống",
      luc: n.createdAt.toISOString(),
    })),
    ...(coHopThu && !chiSdt ? ghiChuHopThu.rows : []).map((n) => ({
      id: `h${n.id}`,
      loai: "hop_thu" as const,
      noiDung: (cuaNguoiKhac(n.user_id) ? cheLichSuMua(n.noi_dung) : n.noi_dung) ?? "",
      boi: n.boi ?? "?",
      luc: new Date(n.luc).toISOString(),
    })),
  ]
    .sort((a, b) => b.luc.localeCompare(a.luc))
    .slice(0, 20);

  // Tái mua = đơn giao thành công thứ 2 (theo thời gian tăng dần).
  const giaoTang = donRows
    .filter((d) => d.status === "da_giao")
    .map((d) => (d.shippedAt ?? d.createdAt).toISOString())
    .sort();
  const taiMuaAt = giaoTang.length >= 2 ? giaoTang[1] : null;

  const chamAt = l.resaleAssignedAt?.toISOString() ?? hd?.cham_dau_at ?? null;
  const hanhTrinh = dungHanhTrinh({
    createdAt: l.createdAt.toISOString(),
    nguon: nguonCua(l),
    assignedAt: l.assignedAt?.toISOString() ?? null,
    assigneeName: l.assignee?.displayName ?? null,
    goiDauAt: hd?.goi_dau_at ? new Date(hd.goi_dau_at).toISOString() : null,
    goiDauBoi: hd?.goi_dau_boi ?? null,
    closedAt: l.closedAt?.toISOString() ?? null,
    realValue: l.realValue ?? l.value,
    deliveredAt: l.deliveredAt?.toISOString() ?? thongKe.donDauAt,
    chamAt: chamAt ? new Date(chamAt).toISOString() : null,
    chamBoi: l.resaleUser?.displayName ?? hd?.cham_dau_boi ?? null,
    taiMuaAt,
    soDonGiao: thongKe.soDonGiao,
  });

  // Đề xuất = việc THẬT đang chờ + vài gợi ý theo trạng thái (luật rõ, không đoán).
  const deXuat: DeXuat[] = [];
  for (const v of vcRows) {
    deXuat.push({
      icon: "cham",
      tieuDe: `Chăm sóc mốc ${NHAN_MOC[v.moc as MocCham] ?? `${v.moc} ngày`}`,
      phu: `hạn ${v.dueAt.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}`,
    });
  }
  if (l.resaleNextAt)
    deXuat.push({
      icon: "cham",
      tieuDe: "Hẹn chăm sóc",
      phu: l.resaleNextAt.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
    });
  if (l.henLaiAt && (l.status === "hen_lai" || l.status === "dang_goi"))
    deXuat.push({
      icon: "goi",
      tieuDe: "Gọi lại theo hẹn",
      phu: l.henLaiAt.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
    });
  if (thongKe.soDonDangDi > 0)
    deXuat.push({ icon: "giao", tieuDe: `Theo dõi ${thongKe.soDonDangDi} đơn đang giao`, phu: "gọi xác nhận khi khách nhận hàng" });
  if (thongKe.hang.nguDong)
    deXuat.push({
      icon: "ngu",
      tieuDe: "Khách lâu không mua — gọi hỏi thăm",
      phu: `đơn cuối ${thongKe.hang.ngayTuDonCuoi} ngày trước`,
    });
  if (thongKe.hang.hang === "vip" && !l.resaleAssignedAt)
    deXuat.push({ icon: "vip", tieuDe: "VIP chưa có người chăm riêng", phu: "giao CSKH ở màn Chăm sóc" });

  let donMoiThang: number | null = null;
  if (thongKe.soDonGiao >= 2 && thongKe.donDauAt && thongKe.donCuoiAt) {
    const thang = Math.max(
      1,
      (new Date(thongKe.donCuoiAt).getTime() - new Date(thongKe.donDauAt).getTime()) /
        (30 * 86_400_000),
    );
    donMoiThang = Math.round((thongKe.soDonGiao / thang) * 10) / 10;
  }

  return {
    thongKe,
    diem,
    sanPham,
    danhTinh,
    tinh,
    nhanKhuVuc: customerTag(null, tinh),
    nguon: nguonCua(l),
    kenh,
    hoiThoai,
    donHang,
    ghiChu,
    hanhTrinh,
    deXuat,
    donMoiThang,
  };
}

/** Tìm khách trong job để chuyển sang hồ sơ 360 (ô "Tìm khách hàng khác"). */
export async function timKhach(projectId: number, q: string, gioiHan = 8) {
  const t = q.trim();
  if (t.length < 2) return [];
  return db
    .select({ id: leads.id, name: leads.name, phone: leads.phone, hangKhach: leads.hangKhach })
    .from(leads)
    .where(
      and(
        eq(leads.projectId, projectId),
        sql`(${leads.phone} ilike ${"%" + t + "%"} or ${leads.name} ilike ${"%" + t + "%"})`,
      ),
    )
    .orderBy(desc(leads.createdAt))
    .limit(gioiHan);
}
