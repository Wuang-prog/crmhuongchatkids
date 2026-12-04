import { cauHinhHoiAi, duocHoiAi } from "@/lib/ai/hoi-ai";
import { SimiTuVanKhach } from "@/components/simi-tu-van-khach";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { xemZaloOA } from "@/lib/quyen-zalo-oa";
import {
  IdCard,
  MapPin,
  MessagesSquare,
  Package,
  TriangleAlert,
  Truck,
} from "lucide-react";
import { db } from "@/db";
import {
  channelAccounts,
  conversations,
  leads,
  leadActivities,
} from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { canViewLead, getProjectStaff, laKhachNhanPage, nguoiXemTraCuu } from "@/lib/scope";
import { docLichSuMua } from "@/lib/lich-su-mua";
import { LichSuMuaView } from "@/components/lich-su-mua-view";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { BangKhoLoai, NutChuyenKhoLoai } from "./kho-loai-nut";
import { stripPhoneFromAddress } from "@/lib/resale-queue";
import { STATUS_META, StatusBadge } from "@/lib/status-meta";
import { ShippingBadge, SHIPPING_META } from "@/lib/shipping-meta";
import { dongThoiGianDon } from "@/lib/dong-thoi-gian-don";
import { getNhanhCarriers, isNhanhMock } from "@/lib/nhanh";
import {
  dongSanPhamCuaDon,
  tongTienDong,
  type DongSanPhamDon,
} from "@/lib/dong-san-pham-don";
import { getNhanhProductPicks } from "@/lib/nhanh-catalog";
import { nhanhSettings, users } from "@/db/schema";
import { docNguonNhanSu } from "@/lib/nhanh-nguon-nhan-su";
import { GhiChuNoiBoDon } from "./ghi-chu-noi-bo";
import { ReturningBadge } from "@/app/(app)/queue/queue-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LeadActions } from "./lead-actions";
import { LeadTags } from "./lead-tags";
import { CallButton } from "@/components/call-button";
import { ResaleForm } from "./resale-form";
import { ResaleOrderPanel, type ResaleOrderRow } from "./resale-order-panel";
import { goiYMaSP } from "@/lib/goi-y-ma-sp";
import { ShipOrderDialog } from "./ship-order-dialog";
import { giaLanTruocCuaKhach } from "@/lib/gia-lan-truoc";
import { batDauSuaDonTuRequest } from "@/lib/bat-dau-sua-don";
import { goiYSanPhamCuaJob } from "@/lib/goi-y-san-pham";
import { CapiStatus } from "./capi-status";
import { DeleteLeadButton } from "./delete-lead-button";
import { MarkDeliveredButton } from "./mark-delivered-button";
import { PhoneChip } from "@/components/phone-chip";
import { LeadAge } from "@/components/lead-age";
import { UserAvatar } from "@/components/user-avatar";
import { anhTheoLead } from "@/lib/anh-dai-dien";
import { getCallNav, getLeadListNav, isCallListKey } from "@/lib/call-queue";
import { docLocCham, qsLocCham, type ThamSoLocCham } from "@/lib/loc-cham-soc";
import type { LeadFilters } from "@/lib/lead-filters";
import { CallNavBar } from "./call-nav";
import { CallHotkeys } from "./call-hotkeys";
import { StarButton } from "@/components/star-button";
import { Timeline } from "./timeline";
import { HangKhachBadge } from "@/components/hang-khach-badge";
import { danhTinhKhac, thongKeMuaTheoLead } from "@/lib/ho-so-khach";
import {
  donLaCuaToi,
  ghiChuChamHien,
  chiSdtVoiKhach,
  laNguoiCham,
  locNhatKy,
  xemHopThu,
  xemTienLead,
  xemToanBoDon,
} from "@/lib/pham-vi-don";
import { lienKetNgoai } from "@/lib/lien-ket-hoi-thoai";
import { HoSoKhachCard } from "./ho-so-khach-card";
import { HangThanhVienBadge } from "@/components/hang-thanh-vien-badge";
import { layCauHinhNhanh } from "@/lib/nhanh-cred";
import { laDoiBan, lamHopThu } from "@/lib/vai-tro";
import { dsDonWebMo } from "@/lib/upsale";

export const metadata = { title: "Chi tiết lead · Hương Chất Kids - CRM" };

export default async function LeadDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<
    LeadFilters & { from?: string; lenDon?: string } & ThamSoLocCham
  >;
}) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const { from, lenDon, ...listFilters } = sp;
  const leadId = Number(id);
  if (!Number.isInteger(leadId)) notFound();

  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, leadId),
    with: {
      project: true,
      assignee: { columns: { id: true, displayName: true } },
      resaleUser: { columns: { id: true, displayName: true } },
      // `activities` KHÔNG tải ở đây nữa — xem hai truy vấn tách bên dưới.
      shippingOrders: {
        orderBy: (s, { desc: d }) => d(s.createdAt),
        with: { creator: { columns: { displayName: true } } },
      },
      resaleOrders: {
        orderBy: (o, { desc: d }) => d(o.createdAt),
        with: { creator: { columns: { displayName: true } } },
      },
    },
  });
  if (!lead) notFound();
  // Hồ sơ phụ (một SĐT một hồ sơ — lib/mot-sdt.ts) → mở hồ sơ chính.
  if (lead.gopVao) redirect(`/lead/${lead.gopVao}`);

  /**
   * NHẬT KÝ: HAI TRUY VẤN TÁCH (14/09/2026 — mục còn treo từ rà soát 03/09).
   *
   * Trước đây `lead.activities` tải TOÀN BỘ nhật ký không giới hạn. Khách quen vài trăm
   * dòng, sau này thêm nhật ký chat, là mở một khách nặng cả trang. Nhưng không thể chỉ
   * thêm `limit`: dòng thời gian đơn (`dongThoiGianDon`) đọc các dòng "Nhanh cập nhật
   * đơn …" — cắt bớt là mất mốc trạng thái của đơn cũ. Nên:
   *   • `nhatKy`  — 60 dòng mới nhất để hiện.
   *   • `mocDon`  — RIÊNG các dòng hệ thống về trạng thái đơn, không giới hạn (ít).
   */
  const SO_NHAT_KY_HIEN = 60;
  const [nhatKyGoc, mocDon] = await Promise.all([
    db.query.leadActivities.findMany({
      where: eq(leadActivities.leadId, lead.id),
      orderBy: (a, { desc: d }) => d(a.createdAt),
      limit: SO_NHAT_KY_HIEN,
      with: { user: { columns: { displayName: true } } },
    }),
    db
      .select({
        content: leadActivities.content,
        createdAt: leadActivities.createdAt,
      })
      .from(leadActivities)
      .where(
        and(
          eq(leadActivities.leadId, lead.id),
          sql`${leadActivities.content} like 'Nhanh cập nhật đơn %'`,
        ),
      ),
  ]);

  const memberIds =
    user.role === "admin" ? [] : await getMemberProjectIds(user.id);
  // CSKH page (25/09/2026) chỉ vào được khách ĐÃ NHẮN PAGE của job — tra một lần ở đây.
  // Đội page = CSKH page + Sale page (01/10/2026). Cùng quyền; chỉ khác nguồn đơn.
  const laCskhPage = lamHopThu(user.role);
  const khachNhanPage = laCskhPage && (await laKhachNhanPage(lead.id, lead.projectId));
  // Telesale nhận khách TỪ PAGE: chỉ lấy SĐT để gọi (28/09/2026, lib/pham-vi-don.ts).
  const chiSdt = await chiSdtVoiKhach(user, lead);
  if (!canViewLead(user, { ...lead, khachNhanPage }, memberIds)) redirect("/");

  // ── PHẠM VI ĐƠN (28/09/2026, lib/pham-vi-don.ts) ──────────────────────────────────
  // Xem được KHÁCH không có nghĩa xem được MỌI ĐƠN của khách: không phải admin thì chỉ
  // thấy đơn ghi nhận cho chính mình — khách chuyển từ người khác sang, đơn cũ của người
  // trước vẫn khoá. Lọc NGAY đây (trước mọi chỗ dùng) để không nhánh hiển thị nào sót.
  // 29/09/2026 (QL Thanh Mai): NGƯỜI ĐƯỢC GIAO CHĂM khách này thấy TOÀN BỘ lịch sử mua —
  // cần biết khách đã mua gì, bao nhiêu để gọi chăm. Doanh số vẫn tính theo người bán.
  const nguoiCham = laNguoiCham(user, lead);
  // 04/12/2026 (chủ: "hiển thị cả lịch sử mua hàng cho các bạn sale nắm được"): ĐỘI BÁN (sale, resale, CSKH page,
  // Sale page) mở được khách là thấy TRỌN lịch sử mua như người được giao chăm — cùng luật tra cứu ở /khach-hang.
  // Doanh số vẫn tính theo người bán (dieuKienDonCuaToi), không đổi.
  const xemMua = nguoiCham || laDoiBan(user.role);
  if (!xemToanBoDon(user) && !xemMua) {
    const giu = await Promise.all(lead.shippingOrders.map((d) => donLaCuaToi(user, d)));
    lead.shippingOrders = lead.shippingOrders.filter((_, i) => giu[i]);
    lead.resaleOrders = lead.resaleOrders.filter((o) => o.resaleUserId === user.id);
    if (!xemTienLead(user, lead)) {
      lead.value = null;
      lead.realValue = null;
    }
    lead.resaleNote = chiSdt ? null : ghiChuChamHien(user, lead.resaleNote);
  }
  // Nhật ký: dòng lên đơn / tái mua của người khác = lịch sử mua → ẩn; ghi chú người khác
  // che số tiền. Admin thấy nguyên.
  const nhatKy = await locNhatKy(
    user,
    nhatKyGoc,
    lead.shippingOrders.map((d) => d.nhanhOrderId),
    chiSdt,
    xemMua,
  );

  const isManager = user.role === "admin" || user.role === "ql";
  // sale: xử lý lead mình gọi (assigned_to); chăm lead mình chăm (resale_user_id)
  const canWork =
    // 29/11/2026: CSKH + Sale page nhận số chia ở hàng chờ (assigned_to) → xử lý như sale.
    isManager || (laDoiBan(user.role) && lead.assignedTo === user.id);
  // SIMI tư vấn khách (agent giai đoạn 2, 01/12/2026): người đang gọi / chăm khách này.
  const coSimi =
    (canWork || lead.resaleUserId === user.id) && duocHoiAi(user, (await cauHinhHoiAi()).nguoi);
  // 04/12/2026: người ĐƯỢC GIAO CHĂM (resale_user_id) thấy khối chăm ở MỌI trạng thái — 341 khách giao chăm
  // đang "mới / chờ chia / bỏ" (khách page có đơn Nhanh nhưng lead chưa qua bước chốt), trước đây mở ra trống trơn
  // (chủ báo: Bùi Thương Huyền mở khách Le May không có phần xử lý). Quản lý giữ luật cũ (chỉ chốt / lên đơn).
  const daChot = lead.status === "chot" || lead.status === "len_don";
  const canCare =
    (daChot && isManager) ||
    // + CSKH page / Sale page: 1.198 khách đang giao chăm cho tài khoản `cskh` mà trước đây không ghi chăm được.
    ((laDoiBan(user.role) || isManager) && lead.resaleUserId === user.id);
  // Ghi/sửa đơn tái mua: admin, hoặc chính người chăm (đơn ghi nhận cho người đó).
  // Admin + QL (xem full, 28/09/2026) ghi được cho mọi khách trong job.
  const canWriteResaleOrder =
    xemToanBoDon(user) ||
    ((user.role === "resale" || user.role === "ql") && lead.resaleUserId === user.id);
  const resaleOrderRows: ResaleOrderRow[] = (lead.resaleOrders ?? []).map(
    (o) => ({
      id: o.id,
      value: o.value,
      product: o.product,
      note: o.note,
      closedAt: o.closedAt.toISOString(),
      capiSent: o.capiSent,
      createdByName: o.creator?.displayName ?? null,
    }),
  );
  // VỪA GHI ĐƠN TÁI MUA XONG (?lenDon=<id>) → mở sẵn màn lên đơn Nhanh, điền theo
  // đúng đơn vừa ghi. Ghi đơn tái mua CHỈ ghi nhận doanh thu, không tạo đơn giao; nối
  // hai bước lại để người bán không phải nhớ thêm thao tác nào (11/08/2026 — sếp báo
  // "đơn chưa thấy về Nhanh" chính vì thiếu bước này, đơn 420.000đ nằm im không ai giao).
  const donTaiMuaVuaGhi =
    lenDon && /^\d+$/.test(lenDon)
      ? ((lead.resaleOrders ?? []).find((o) => o.id === Number(lenDon)) ?? null)
      : null;

  // Gợi ý sản phẩm cho form đơn tái mua = sản phẩm đã có trong job (datalist; cache 2').
  const productOptions = canCare ? await goiYSanPhamCuaJob(lead.projectId) : [];

  // Khách cũ đặt qua đối tác: đơn web là dòng phụ trỏ về hồ sơ này, mã đối tác nằm ở dòng phụ.
  const doiTacHoSo =
    lead.maDoiTac ??
    (
      await db
        .select({ ma: leads.maDoiTac })
        .from(leads)
        .where(and(eq(leads.gopVao, lead.id), sql`${leads.maDoiTac} is not null`))
        .orderBy(desc(leads.id))
        .limit(1)
    )[0]?.ma ??
    null;
  const meta = (lead.sourceMeta as Record<string, unknown> | null) ?? {};
  const returning = Boolean(meta.returning);
  /**
   * HỆ SINH THÁI KHÁCH (sếp 15/09/2026): "số này của Facebook nào" — mọi hội thoại
   * Facebook/Zalo đã ghép với khách này (theo SĐT Pancake bắt được, hoặc sale nối tay ở
   * hộp thư). Một khách = một SĐT = các nick chat của họ; mở trang khách là thấy hết,
   * bấm là sang đúng cuộc trò chuyện.
   */
  const hoiThoaiKhach = !(await xemHopThu(user)) ? [] : await db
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
    })
    .from(conversations)
    .innerJoin(
      channelAccounts,
      eq(channelAccounts.id, conversations.channelAccountId),
    )
    .where(
      and(
        eq(conversations.leadId, lead.id),
        // Hội thoại Zalo OA chỉ người có quyền Zalo OA thấy (02/12/2026, lib/quyen-zalo-oa.ts).
        (await xemZaloOA(user)) ? undefined : ne(channelAccounts.kenh, "zalo_oa"),
      ),
    )
    .orderBy(desc(conversations.tinCuoiAt))
    .limit(10);

  /**
   * HỒ SƠ KHÁCH (18/09/2026): hạng + số đơn + tổng tiền + sản phẩm hay mua + tên/địa chỉ
   * khác đã dùng trên đơn — gom về một khối trên cùng. Lead cũ cùng SĐT trong job: trước
   * chỉ tra khi có cờ `returning` (landing đặt); khách nạp từ Nhanh/page không có cờ mà
   * vẫn có thể có lead cũ → giờ LUÔN tra (index leads_phone_idx, rẻ).
   */
  const [thongKeMap, lichSuMua, danhTinh, priorLeads] = await Promise.all([
    thongKeMuaTheoLead([lead.id], xemMua ? nguoiXemTraCuu(user) : user),
    user.role === "kho" || (!xemToanBoDon(user) && !xemMua) ? Promise.resolve(null) : docLichSuMua(lead.id),
    danhTinhKhac(lead),
    db.query.leads.findMany({
      where: and(
        eq(leads.projectId, lead.projectId),
        eq(leads.phone, lead.phone),
        ne(leads.id, lead.id),
      ),
      orderBy: desc(leads.createdAt),
      limit: 5,
    }),
  ]);
  const thongKe = thongKeMap.get(lead.id) ?? null;

  /**
   * Dropdown "Gán cho sale". `getProjectStaff` chỉ trả role `sale` — nhưng lead có thể
   * đang nằm trong tay QL (nút "Nhận về tôi" ở hàng chờ) hoặc một sale vừa bị khóa/gỡ
   * khỏi project. Khi đó combobox không có item nào khớp `value` → Radix hiển thị RỖNG,
   * QL đọc thành "chưa gán ai" rồi gán chồng lên người đang gọi dở. Ghép người đang giữ
   * vào đầu danh sách để ô luôn nói đúng sự thật.
   */
  const staff = isManager ? await getProjectStaff(lead.projectId) : [];
  const giu = lead.assignee;
  const telesales =
    isManager && giu && !staff.some((t) => t.id === giu.id)
      ? [{ id: giu.id, displayName: giu.displayName }, ...staff]
      : staff;

  const adInfo = ["utm_source", "utm_campaign", "campaign_name", "ad_name"]
    .map((k) => meta[k])
    .filter((v): v is string => typeof v === "string" && v.length > 0)
    .join(" · ");

  // Lên đơn giao: lead đã chốt/đã lên đơn, sale lead của mình hoặc QL/admin.
  // 11/08/2026 — THÊM role `resale`. Người chăm sau bán chính là người ghi đơn tái mua
  // (canWriteResaleOrder ở trên cho họ quyền đó), mà ghi xong lại KHÔNG thấy nút "Lên
  // đơn Nhanh.vn" nên hàng không bao giờ đi — đúng cái lỗi "đơn chưa thấy về Nhanh".
  // Vẫn giới hạn ở lead họ ĐANG CHĂM, không mở cho mọi lead.
  const canShip =
    ((lead.status === "chot" || lead.status === "len_don") &&
      (isManager ||
        ((user.role === "sale" || user.role === "resale") &&
          (lead.assignedTo === user.id || lead.resaleUserId === user.id)))) ||
    // CSKH page: mọi khách đã nhắn page, KHÔNG đòi trạng thái "Chốt" (khách nhắn page
    // không qua bước chốt của telesale — chốt trong chat là lên đơn luôn; server kiểm lại).
    (laCskhPage && khachNhanPage) ||
    // Khách đang giao cho chính người đội page (gọi / chăm) dù chưa nhắn page (23/11/2026) — server kiểm lại.
    (laCskhPage && (lead.assignedTo === user.id || lead.resaleUserId === user.id)) ||
    // Khách đội page tự tạo ở "Tạo đơn hàng" (06/10/2026) — ship-actions.ts kiểm lại.
    (laCskhPage &&
      (lead.sourceMeta as Record<string, unknown> | null)?.tao_don_moi === true &&
      Number((lead.sourceMeta as Record<string, unknown>).nguoi_tao_don) === user.id);
  // 13/10/2026 — dòng LÊN ĐƠN LỖI (không có mã Nhanh, không phải đơn thử) chỉ là nhật ký lỗi: trước
  // đây hiện thành thẻ "Chờ xác nhận · COD —" như đơn thật → sale tưởng đơn treo, bấm lại → trùng.
  const shipOrders = (lead.shippingOrders ?? []).filter((o) => o.nhanhOrderId != null || o.isMock);
  // UPSALE (16/11/2026): khách còn đơn web hiệu lực → form lên đơn có nút "Hàng web / Upsale" từng dòng (lib/upsale.ts).
  const dsWebMo = user.role === "kho" ? [] : await dsDonWebMo(lead.id);
  const donWebUp = dsWebMo.length ? { ds: dsWebMo } : null;
  // Đơn Nhanh thật mới nhất chưa huỷ — nơi ô "Ghi chú nội bộ" ghi vào (02/11/2026).
  const donGhiChu = user.role === "kho" ? undefined : shipOrders.find((o) => o.nhanhOrderId && !o.isMock && o.status !== "huy");
  // Ẩn nút "Lên đơn Nhanh.vn" khi CHƯA cấu hình Nhanh thật (chế độ mock) để
  // không gây rối lúc cutover — chỉ hiện khi đã cắm key thật hoặc đã có đơn.
  // Ẩn nút "Lên đơn" khi CHƯA cắm Nhanh thật (chế độ mock) để sale không tạo đơn thử
  // nhầm lúc cutover — nhưng admin/ql VẪN thấy (để test/duyệt form). Có đơn rồi thì luôn hiện.
  const hasShipping =
    shipOrders.length > 0 || (canShip && (!isNhanhMock() || isManager));
  // Danh mục + nguồn đơn cho form lên đơn (chỉ khi có nút lên đơn).
  // Danh mục SP + cây địa giới (đọc DB, đã sync) — chọn mã thật + tồn kho + ID địa chỉ v3.
  // Cửa hàng Nhanh CỦA JOB này (30/09/2026 — HC COS có cửa hàng riêng): hãng VC + danh mục
  // SP lấy đúng cửa hàng; cửa hàng chung (HCMAB/HC3DO) = như cũ.
  const cuaHangJob = hasShipping ? await layCauHinhNhanh(lead.projectId) : null;
  const [shipCarriers, shipProducts, shipGiaLanTruoc] = hasShipping
    ? await Promise.all([
        getNhanhCarriers(cuaHangJob && !cuaHangJob.dungChung ? cuaHangJob : undefined),
        getNhanhProductPicks(cuaHangJob && !cuaHangJob.dungChung ? cuaHangJob.businessId : ""),
        // Giá khách này mua lần trước theo mã (17/11/2026) — gợi ý 1 chạm dưới ô đơn giá.
        giaLanTruocCuaKhach(lead.projectId, lead.id, lead.phone),
      ])
    : [[], [], {}];
  // CÂY ĐỊA GIỚI KHÔNG CÒN NHÚNG VÀO TRANG NỮA (03/09/2026).
  // Đo thật trước khi sửa: trang này nặng 707 KB, tải 1.204 ms, `wardId` xuất hiện đúng
  // 10.554 lần — trong khi /my chỉ 79 KB / 110 ms. CSKH mở trang khách hàng trăm lượt mỗi
  // ngày bằng 4G, mà cây địa giới chỉ dùng khi MỞ hộp thoại lên đơn.
  // Nay hộp thoại tự gọi /api/nhanh/locations lúc mở (có cache cấp module + Cache-Control
  // 1 giờ), nên mở khách thứ hai trở đi là tức thì.
  const [nSet, nguonRieng] = hasShipping
    ? await Promise.all([
        db.query.nhanhSettings.findFirst({
          where: eq(nhanhSettings.projectId, lead.projectId),
        }),
        docNguonNhanSu(lead.projectId, user.id),
      ])
    : [null, null];
  // Nguồn HIỆN trên màn lên đơn phải là nguồn SẼ GỬI (cùng thứ tự với ship-actions):
  // ghi đè theo người trước, rồi nguồn job. Trước 25/09 chỉ hiện nguồn job nên người
  // được khai CSKH (Thuỷ Tiên) vẫn thấy chữ "TLsale" — màn hình nói sai với đơn thật.
  const shipDefaultSource =
    // Khách từ đơn web (29/09/2026) → nguồn Nhanh "Web" — cùng thứ tự ship-actions.
    ((lead.sourceMeta as Record<string, unknown> | null)?.tu_web === true ? "Web" : null) ||
    nguonRieng?.trafficSource?.trim() ||
    (user.role === "sale_page" || user.role === "marketing" ? "Theo page (KT/KM ads/mess)" : null) ||
    (user.role === "cskh" ? nSet?.sourceCskh?.trim() || "CSKH" : null) ||
    nSet?.sourceDefault?.trim() ||
    "TLsale";
  // CAPI: chỉ hiện cho đơn chốt KHÔNG phải import cũ (import đã bắn từ hệ kia).
  // 14/09/2026 — CHỈ QL/ADMIN. Sale/CSKH đọc "Purchase CAPI chưa gửi" không hiểu và
  // cũng không làm gì được với nó (nút gửi lại vốn chỉ admin). Với họ là chữ lạ gây lo.
  const showCapi =
    isManager &&
    (lead.status === "chot" || lead.status === "len_don") &&
    meta.imported !== true;
  const shipCod = lead.realValue ?? lead.value ?? null;
  const shipProductLabel = `${lead.product ?? "Sản phẩm"}${lead.qty ? ` × ${lead.qty}` : ""}`;
  // GỢI Ý MÃ SP: tên trên Nhanh khác hẳn tên trên landing ("Váng sữa canxi KJM" ↔
  // "Canxi Hàn"/TPCN00025) nên sale không tự dò ra trong 284 mã. Tính ở SERVER, chỉ
  // chọn sẵn khi chắc chắn — mơ hồ thì chỉ điền sẵn ô tìm. Xem lib/goi-y-ma-sp.ts.
  // Dò bằng GIÁ GÓI GỐC trên landing (lead.value) chứ không phải giá sale chốt được
  // (real_value): sale hay sửa giá khi upsell nên giá chốt lệch khỏi mọi mã. Đo trên
  // 224 lead của 10 ngày: giá gốc chọn đúng 88%, giá chốt chỉ 80%. Truyền cả `qty` vì
  // landing gửi value = đơn giá × số lượng (xem lib/goi-y-ma-sp.ts).
  const shipGoiY = goiYMaSP(
    lead.product,
    lead.value ?? lead.realValue,
    lead.qty,
    shipProducts,
  );

  // Dòng sản phẩm điền sẵn cho màn lên đơn, lấy từ đơn tái mua vừa ghi. Mã SP dò bằng
  // CHÍNH bộ dò đã kiểm chứng (goiYMaSP) — tên trên Nhanh khác tên người bán gõ.
  const dongTuTaiMua =
    donTaiMuaVuaGhi?.products?.map((d) => ({
      nhanhId: goiYMaSP(d.ten, d.gia, 1, shipProducts).nhanhId,
      ten: d.ten,
      sl: d.sl,
      gia: d.gia,
    })) ?? null;

  const hasActionPanel = canWork || canCare || hasShipping;
  // KHO LOẠI (08/11/2026): người đang giữ khách (gọi / chăm) + QL, admin.
  const quyenKhoLoai = isManager || lead.assignedTo === user.id || lead.resaleUserId === user.id;
  const nguoiChoKho = lead.khoLoaiBoi
    ? (await db.query.users.findFirst({ where: eq(users.id, lead.khoLoaiBoi), columns: { displayName: true } }))?.displayName ?? null
    : null;

  // BƯỚC KẾ TIẾP SAU CHỐT: CTA lên đơn — nổi bật, chèn NGAY SAU lưới trạng thái
  // (afterStatus của LeadActions) để sale thấy ngay, không phải cuộn qua form sửa.
  const shipCta = canShip ? (
    <div className="border-primary/25 bg-primary/[0.06] rounded-xl border p-3">
      <p className="text-primary mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.03em] uppercase">
        <Truck className="size-3.5" aria-hidden />
        {shipOrders.length > 0 ? "Giao hàng" : "Đã chốt — lên đơn giao"}
        {isNhanhMock() && (
          <span className="text-accent-warm font-normal normal-case">
            {" "}
            · chế độ thử
          </span>
        )}
      </p>
      {/* key ĐỔI khi số/tên/địa chỉ chốt đổi → React remount dialog → useState đọc lại
          prop MỚI. Không có key: sale sửa "Giá trị thật khi chốt" rồi bấm Lên đơn ngay
          (không F5) thì dialog vẫn giữ số CŨ → COD đẩy sang Nhanh SAI TIỀN. */}
      <ShipOrderDialog
        key={`${shipCod ?? 0}|${lead.qty ?? 0}|${lead.name}|${lead.phone}|${lead.address ?? ""}`}
        leadId={lead.id}
        tongMua={lead.tongMua}
        hangTvGhiDe={lead.hangTvGhiDe}
        defaultName={lead.name}
        defaultMobile={lead.phone}
        defaultAddress={lead.address ?? ""}
        defaultCod={shipCod}
        defaultQty={lead.qty}
        productLabel={shipProductLabel}
        isMock={isNhanhMock()}
        reship={shipOrders.length > 0}
        carriers={shipCarriers}
        defaultSource={shipDefaultSource}
        products={shipProducts}
        giaLanTruoc={shipGiaLanTruoc}
        goiY={shipGoiY}
        moSan={Boolean(donTaiMuaVuaGhi) || lenDon === "tm" || lenDon === "1"}
        /* ?lenDon=tm = bấm "Ghi đơn" ở khối tái mua → lên đơn NÀY là đơn tái mua. */
        taiMua={lenDon === "tm" || Boolean(donTaiMuaVuaGhi)}
        dongTaiMua={dongTuTaiMua}
        donWeb={donWebUp}
      />
      {shipOrders.length > 0 && (
        <div className="mt-2.5 space-y-1.5">
          {shipOrders.map((o) => (
            <div
              key={o.id}
              className="border-border/70 bg-card/80 rounded-lg border px-2.5 py-1.5 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.68)]"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <ShippingBadge status={o.status} mock={o.isMock} />
                <span className="font-mono text-xs">
                  {o.nhanhOrderId ?? "—"}
                </span>
                {/* NGÀY ĐƠN — thiếu thì khách 87 đơn thành một khối không đọc nổi,
                    không biết cái nào mới cái nào cũ. */}
                <span className="text-muted-foreground text-xs tabular-nums">
                  {formatDate(o.createdAt)}
                </span>
                <span className="text-muted-foreground ml-auto text-xs tabular-nums">
                  {o.discountPercent ? `CK ${o.discountPercent}% · ` : ""}
                  COD {formatMoney(o.codAmount)}
                </span>
                {/* SỬA ĐƠN (chị QL 15/09/2026): chỉ đơn còn "Mới" (chưa kho xác nhận), lên
                    từ CRM, của chính người tạo hoặc QL/admin. Không có nút xoá — chị Mai
                    chốt "chỉ tạo mới và sửa đơn mới, không có quyền xoá". Server kiểm lại
                    trạng thái thật trên Nhanh trước khi cho sửa. */}
                {(() => {
                  if (
                    o.status !== "cho_xac_nhan" ||
                    !o.nhanhOrderId ||
                    o.isMock
                  )
                    return null;
                  if (o.createdBy == null) return null;
                  if (!isManager && o.createdBy !== user.id) return null;
                  const batDau = batDauSuaDonTuRequest(
                    o.rawRequest,
                    o.discountPercent,
                    o.rawResponse,
                  );
                  if (!batDau || batDau.lines.length === 0) return null;
                  return (
                    <ShipOrderDialog
                      key={`sua-${o.id}-${o.updatedAt?.toISOString() ?? ""}`}
                      leadId={lead.id}
                      defaultName={lead.name}
                      defaultMobile={lead.phone}
                      defaultAddress={lead.address ?? ""}
                      defaultCod={o.codAmount}
                      productLabel={shipProductLabel}
                      isMock={false}
                      carriers={shipCarriers}
                      defaultSource={shipDefaultSource}
                      products={shipProducts}
                      giaLanTruoc={shipGiaLanTruoc}
                      suaDon={{
                        orderId: o.id,
                        nhanhOrderId: o.nhanhOrderId,
                        batDau,
                      }}
                      // Đơn đã có upsale vẫn hiện nút dù đơn web quá 30 ngày (sửa vẫn giữ được phần upsale).
                      donWeb={donWebUp ?? ((o.tienUpsale ?? 0) > 0 ? { ds: [] } : null)}
                    />
                  );
                })()}
              </div>
              {/* CHI TIẾT SẢN PHẨM (23/08/2026).
                  CSKH nhận khách từ sale nhưng trước đây chỉ thấy một dòng chữ tóm tắt
                  và tổng tiền — gọi chăm mà không biết khách đang dùng thứ gì thì
                  không tư vấn nổi. Dữ liệu vốn đã có sẵn trong đơn (7.010/7.026 đơn),
                  chỉ là chưa hiện ra. Xem lib/dong-san-pham-don.ts. */}
              {(() => {
                const dong = dongSanPhamCuaDon(o);
                if (dong.length === 0) return null;
                const tong = tongTienDong(dong);
                return (
                  <div className="border-border/60 mt-1.5 space-y-1 border-t pt-1.5">
                    {/* 18/09/2026: tên SP hiện ĐỦ, không truncate. Cột phải hẹp nên
                        4 thứ trên 1 dòng ép tên còn "Gói Nước…" / "C…" / "s…" — CSKH
                        không đọc nổi khách mua gì. Tách 2 hàng: tên (xuống dòng nếu
                        dài) / mã + SL × giá + thành tiền. */}
                    {dong.map((d: DongSanPhamDon, i: number) => (
                      <div key={`${d.ma ?? d.ten}-${i}`} className="text-xs">
                        <div className="break-words">{d.ten}</div>
                        <div className="flex items-baseline gap-x-2">
                          {d.ma && (
                            <span className="text-muted-foreground font-mono text-[10px]">
                              {d.ma}
                            </span>
                          )}
                          <span className="text-muted-foreground ml-auto tabular-nums">
                            {d.soLuong} × {formatMoney(d.donGia)}
                          </span>
                          <span className="w-[92px] text-right font-medium tabular-nums">
                            {formatMoney(d.thanhTien)}
                          </span>
                        </div>
                      </div>
                    ))}
                    {/* Lệch với COD là dấu hiệu có phí ship hoặc cọc — nói ra để kế
                        toán và CSKH không phải tự đoán. */}
                    {tong !== o.codAmount && (
                      <p className="text-muted-foreground pt-0.5 text-[11px]">
                        Tiền hàng {formatMoney(tong)} · chênh COD{" "}
                        {formatMoney((o.codAmount ?? 0) - tong)} (phí ship /
                        cọc)
                      </p>
                    )}
                  </div>
                );
              })()}
              {/* DÒNG THỜI GIAN TRẠNG THÁI (mục 14): tạo → xác nhận → đang giao → giao
                  xong, dựng từ nhật ký nên không cần cột mốc riêng. Chỉ hiện khi đã có
                  ít nhất 1 lần đổi trạng thái (nếu không thì badge trên đủ rồi). */}
              {(() => {
                const moc = dongThoiGianDon(
                  o.nhanhOrderId,
                  o.createdAt,
                  mocDon,
                );
                if (moc.length <= 1) return null;
                return (
                  <ol className="border-border/60 mt-1.5 space-y-1 border-t pt-1.5">
                    {moc.map((m, i) => {
                      const meta = SHIPPING_META[m.status];
                      const cuoi = i === moc.length - 1;
                      return (
                        <li key={i} className="flex items-center gap-2 text-xs">
                          <meta.Icon
                            className="size-3 shrink-0"
                            style={{ color: `var(${meta.cssVar})` }}
                            aria-hidden
                          />
                          <span
                            className={
                              cuoi ? "font-medium" : "text-muted-foreground"
                            }
                          >
                            {meta.label}
                          </span>
                          <span className="text-muted-foreground/70 ml-auto tabular-nums">
                            {formatDateTime(m.luc)}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                );
              })()}
            </div>
          ))}
        </div>
      )}
    </div>
  ) : null;

  // MỤC 18+20 — đến từ 1 hàng gọi (?from=) → hiện thanh "← Trước · 7/80 · Tiếp →".
  // from=leads: dựng lại danh sách theo đúng bộ lọc admin/QL đang xem (mang theo trong URL).
  const callNav =
    from === "leads"
      ? await getLeadListNav(user, lead.projectId, listFilters, lead.id)
      : isCallListKey(from)
        ? await getCallNav(user, from, lead.id, {
            loc: docLocCham(sp),
            qs: qsLocCham(sp),
          })
        : null;

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      {callNav && (
        <>
          <CallNavBar nav={callNav} />
          <CallHotkeys nav={callNav} phone={lead.phone} leadId={lead.id} />
        </>
      )}
      {doiTacHoSo && <p className="hc-panel text-primary p-2 text-sm font-medium">Nguồn: Đối tác – {doiTacHoSo}</p>}
      {lead.khoLoaiLuc && (
        <BangKhoLoai
          leadId={lead.id}
          lyDo={lead.khoLoaiLyDo}
          luc={formatDateTime(lead.khoLoaiLuc)}
          nguoi={nguoiChoKho}
          coQuyen={quyenKhoLoai}
        />
      )}
      <div className="hc-panel flex items-start justify-between gap-3 p-3">
        <div className="flex min-w-0 items-start gap-3">
          <UserAvatar
            name={lead.name}
            src={(await anhTheoLead([lead.id])).get(lead.id)}
            className="mt-0.5 size-11 text-sm ring-1 ring-inset ring-current/15"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {/* Sao ưu tiên — người xử lý được lead (sale lead mình / ql / admin) bật/tắt. */}
              {canWork && (
                <StarButton leadId={lead.id} starred={lead.starred} />
              )}
              <h1 className="font-heading text-xl font-semibold tracking-tight">
                {lead.name}
              </h1>
              <StatusBadge status={lead.status} />
              {returning && <ReturningBadge />}
              <HangThanhVienBadge tongMua={lead.tongMua} ghiDe={lead.hangTvGhiDe} />
              {/* Hạng khách ngay cạnh tên — chưa mua (tiềm năng) thì không hiện. */}
              {thongKe && (
                <HangKhachBadge
                  hang={thongKe.hang.hang}
                  nguDong={thongKe.hang.nguDong}
                  coDonHong={thongKe.hang.coDonHong}
                />
              )}
            </div>
            {/* Đồng hồ SLA: lead về tay người xử lý bao lâu rồi (xanh <5' → đỏ đậm
                >24h). Cùng một đồng hồ với thẻ lead ở /my · /queue · /leads. */}
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <LeadAge
                at={(lead.assignedAt ?? lead.createdAt).toISOString()}
                status={lead.status}
                prefix={lead.assignedAt ? "nhận" : "về"}
              />
              <p className="text-muted-foreground text-sm">
                {lead.project.name} · tạo {formatDateTime(lead.createdAt)}
                {lead.assignee && ` · gán cho ${lead.assignee.displayName}`}
              </p>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Hồ sơ 360 (18/09/2026) — toàn cảnh khách: hạng, điểm, kênh, hành trình. */}
          <Link
            href={`/khach-hang/${lead.id}`}
            className="border-border bg-card text-muted-foreground hover:text-foreground inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors pointer-coarse:h-11"
          >
            <IdCard className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">Hồ sơ 360</span>
          </Link>
          {user.role === "admin" && (
            <DeleteLeadButton
              leadId={lead.id}
              name={lead.name}
              phone={lead.phone}
              statusLabel={STATUS_META[lead.status].label}
              capiSent={lead.capiPurchaseSent}
              hasShipping={shipOrders.length > 0}
            />
          )}
        </div>
      </div>

      {coSimi && <SimiTuVanKhach leadId={lead.id} />}

      {/* Mobile: 1 cột theo thứ tự thao tác. Desktop: thông tin/nhật ký bên trái,
          panel xử lý dính (sticky) bên phải — tận dụng bề ngang. */}
      <div
        className={
          hasActionPanel
            ? "grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start"
            : "space-y-3"
        }
      >
        {/* CỘT TRÁI: thông tin + khách cũ + nhật ký. Desktop: chiều cao trần = màn hình,
            NHẬT KÝ dài cuộn NỘI BỘ (trang không cuộn — kiểu app Linear/Attio).
            Mobile + lead ĐÃ CHỐT: đẩy cột này XUỐNG dưới panel để nút "Lên đơn" nổi ngay
            (sale không phải cuộn qua thông tin/nhật ký). Lead chưa chốt giữ thông tin trên
            cùng (ngữ cảnh để gọi). Desktop luôn về bố cục 2 cột. */}
        <div
          className={`min-w-0 space-y-3 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto lg:pr-1${canShip ? " order-2 lg:order-none" : ""}`}
        >
          <HoSoKhachCard
            leadId={lead.id}
            thongKe={thongKe}
            danhTinh={danhTinh}
          />
          {/* LỊCH SỬ MUA ĐẦY ĐỦ (04/12/2026): từng đơn, SP, tiền, NV bán, vận đơn — mọi hồ sơ cùng SĐT trong job. */}
          {lichSuMua && (lichSuMua.tong.soDon > 0 || lichSuMua.taiMua.length > 0) && (
            <Card className="hc-panel" id="lich-su-mua">
              <CardContent className="pt-0">
                <details open className="group">
                  <summary className="font-heading mb-3 cursor-pointer list-none text-sm font-semibold">
                    Lịch sử mua hàng ({lichSuMua.tong.soDon} đơn)
                    <span className="text-muted-foreground ml-2 text-xs font-normal group-open:hidden">bấm để mở</span>
                  </summary>
                  <LichSuMuaView ls={lichSuMua} now={Date.now()} />
                </details>
              </CardContent>
            </Card>
          )}
          <Card className="hc-panel">
            <CardContent className="space-y-2.5 pt-0">
              <PhoneChip
                phone={lead.phone}
                variant="plain"
                className="block text-lg font-semibold"
              />
              {lead.address && (
                <p className="text-muted-foreground flex items-start gap-1.5 text-sm">
                  <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {/* Data import cũ hay dán SĐT vào cuối địa chỉ ("… Nghệ An - 0971577268").
                  SĐT đã hiện ngay trên, lặp lại chỉ làm địa chỉ khó đọc. CHỈ bỏ cụm số
                  TRÙNG SĐT của lead — số nhà không bị đụng tới. */}
                  {stripPhoneFromAddress(lead.address, lead.phone) ||
                    lead.address}
                </p>
              )}
              <p className="flex items-start gap-1.5 text-sm">
                <Package
                  className="text-muted-foreground mt-0.5 size-3.5 shrink-0"
                  aria-hidden
                />
                <span>
                  {/* Khách lên tay/CSKH thêm thường chưa có SP lẫn giá → trước hiện
                  "— · —" (hai gạch, một chấm) như lỗi. Nói thẳng "chưa có sản phẩm". */}
                  {lead.product
                    ? `${lead.product}${lead.qty ? ` × ${lead.qty}` : ""}`
                    : "Chưa ghi sản phẩm"}
                  {lead.value != null && (
                    <>
                      {" "}
                      ·{" "}
                      <span className="font-semibold">
                        {formatMoney(lead.value)}
                      </span>
                    </>
                  )}
                  {lead.realValue !== null && (
                    <>
                      {" "}
                      · thực chốt{" "}
                      <span className="text-status-chot font-semibold">
                        {formatMoney(lead.realValue)}
                      </span>
                    </>
                  )}
                </span>
              </p>
              {(user.role === "admin" || user.role === "ql") &&
                (lead.status === "chot" || lead.status === "len_don") && (
                  <div className="pt-0.5">
                    <MarkDeliveredButton
                      leadId={lead.id}
                      deliveredAt={lead.deliveredAt?.toISOString() ?? null}
                    />
                  </div>
                )}
              {isManager && lead.capiValueChanged && (
                <p className="text-accent-warm bg-accent-warm/10 flex items-start gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium">
                  <TriangleAlert
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden
                  />
                  Giá trị đơn đã sửa sau khi báo lên Facebook Ads — bên Ads vẫn
                  giữ số cũ, báo cáo CRM mới là số đúng.
                </p>
              )}
              {isManager && adInfo && (
                <p className="text-muted-foreground text-xs">
                  <span className="font-medium">Quảng cáo:</span> {adInfo}
                </p>
              )}
              {lead.note && (
                <p className="bg-muted rounded-md px-2.5 py-1.5 text-sm">
                  {lead.note}
                </p>
              )}
              {showCapi && (
                <CapiStatus
                  leadId={lead.id}
                  sent={lead.capiPurchaseSent}
                  eventId={lead.capiPurchaseEventId}
                  at={lead.capiPurchaseAt?.toISOString() ?? null}
                  closedAt={lead.closedAt?.toISOString() ?? null}
                  isAdmin={user.role === "admin"}
                />
              )}
            </CardContent>
          </Card>

          {hoiThoaiKhach.length > 0 && (
            <Card className="hc-panel">
              <CardHeader className="pb-2">
                <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
                  <MessagesSquare className="size-4" aria-hidden />
                  Facebook / Zalo của khách ({hoiThoaiKhach.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 pt-0">
                {hoiThoaiKhach.map((h) => {
                  const ngoai = lienKetNgoai(h);
                  return (
                    <div
                      key={h.id}
                      className="hover:bg-muted rounded-md px-2 py-1.5 text-sm"
                    >
                      <Link
                        href={`/hop-thu?c=${h.id}`}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="min-w-0">
                          <span className="bg-muted text-foreground mr-1.5 rounded px-1 py-px text-[9px] font-semibold">
                            {h.kenh === "zalo_oa"
                              ? "Zalo"
                              : h.kenh === "instagram"
                                ? "IG"
                                : "FB"}
                          </span>
                          <span className="font-medium">
                            {h.khachTen ?? "Khách"}
                          </span>
                          <span className="text-muted-foreground">
                            {" "}
                            · {h.page}
                          </span>
                          {h.tinCuoi && (
                            <span className="text-muted-foreground block truncate text-xs">
                              {h.tinCuoiTuKhach ? "Khách: " : "Shop: "}
                              {h.tinCuoi}
                            </span>
                          )}
                        </span>
                        <span className="text-muted-foreground shrink-0 text-xs">
                          {h.tinCuoiAt ? formatDateTime(h.tinCuoiAt) : ""} →
                        </span>
                      </Link>
                      {/* Mở đúng cuộc trò chuyện ở nền tảng gốc (18/09/2026 — "link
                          Facebook của khách"). Meta không cho ra trang cá nhân từ PSID. */}
                      {ngoai.length > 0 && (
                        <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11px]">
                          {ngoai.map((l) => (
                            <a
                              key={l.href}
                              href={l.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline"
                            >
                              Mở trên {l.label} ↗
                            </a>
                          ))}
                        </span>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {priorLeads.length > 0 && (
            <Card className="hc-panel">
              <CardHeader className="pb-2">
                <CardTitle className="font-heading text-sm">
                  Lịch sử khách cũ (cùng SĐT)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 pt-0">
                {priorLeads.map((p) => (
                  <Link
                    key={p.id}
                    href={`/lead/${p.id}`}
                    className="hover:bg-muted flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm"
                  >
                    <span>
                      #{p.id} · {formatDateTime(p.createdAt)}
                    </span>
                    <StatusBadge status={p.status} />
                  </Link>
                ))}
              </CardContent>
            </Card>
          )}

          <Timeline
            items={nhatKy.map((a) => ({
              id: a.id,
              type: a.type,
              content: a.content,
              userName: a.user?.displayName ?? "Hệ thống",
              createdAt: a.createdAt.toISOString(),
            }))}
          />
        </div>

        {hasActionPanel && (
          <div
            className={`space-y-3 lg:max-h-[calc(100dvh-11rem)] lg:overflow-y-auto lg:pr-1${canShip ? " order-1 lg:order-none" : ""}`}
          >
            {canWork && (
              <LeadActions
                leadId={lead.id}
                phone={lead.phone}
                status={lead.status}
                henLaiAt={lead.henLaiAt?.toISOString() ?? null}
                realValue={lead.realValue}
                leadValue={lead.value}
                isManager={isManager}
                assignedTo={lead.assignee?.id ?? null}
                telesales={telesales}
                leadName={lead.name}
                leadAddress={lead.address ?? ""}
                afterStatus={shipCta}
                cuoi={
                  donGhiChu ? (
                    <GhiChuNoiBoDon
                      leadId={lead.id}
                      orderId={donGhiChu.id}
                      maNhanh={donGhiChu.nhanhOrderId!}
                      hienTai={String(((donGhiChu.rawResponse as { info?: { privateDescription?: unknown } } | null)?.info?.privateDescription as string | undefined) ?? "")}
                    />
                  ) : null
                }
              />
            )}

            {/* Ca biên: sale chăm (resale) nhưng KHÔNG phải người gọi → không có
                LeadActions; vẫn cho lên đơn nên hiện CTA đứng riêng. */}
            {/* NÚT GỌI CHO NGƯỜI CHĂM SÓC (14/09/2026 — soi tận mắt bằng tài khoản CSKH).
                Sale có nút "Gọi 09xx" to trong LeadActions; CSKH không phải người gọi nên
                không có LeadActions → mở khách của mình mà KHÔNG CÓ NÚT GỌI NÀO, trong khi
                gọi là việc chính của họ. Đặt lên đầu cột phải, to bằng nút của sale. */}
            {!canWork && canCare && (
              <CallButton
                leadId={lead.id}
                phone={lead.phone}
                size="lg"
                className="w-full pointer-coarse:min-h-12"
              />
            )}
            {/* THẺ KHÁCH — cùng bộ nhãn với hộp thư (14/09/2026). Ai trong job cũng
                dán được; khối này nằm dưới xử lý, trên chăm sóc, để cả sale lẫn CSKH
                đều với tới. */}
            <LeadTags
              leadId={lead.id}
              nhan={lead.nhan ?? []}
              coQuyen={Boolean(canWork || canCare || isManager)}
            />
            {quyenKhoLoai && !lead.khoLoaiLuc && <NutChuyenKhoLoai leadId={lead.id} />}

            {/* CSKH: việc chính là GHI CHĂM SÓC và ĐƠN TÁI MUA — hai khối đó lên trước.
                "Lên đơn" là bước cuối (khách mua lại rồi mới giao) nên nằm dưới cùng;
                bấm "Ghi đơn" ở khối tái mua thì dialog tự mở, không phải tìm.
                (14/09/2026 — soi bằng tài khoản CSKH: trước đây nút Lên đơn to đứng
                trên cả Chăm sóc, mở khách ra là thấy "Đã chốt — lên đơn giao" trong khi
                họ chỉ muốn ghi một dòng chăm sóc.) */}
            {!canWork && !canCare && shipCta}

            {canCare && (
              <ResaleForm
                leadId={lead.id}
                deliveredAt={lead.deliveredAt?.toISOString() ?? null}
                resaleNote={lead.resaleNote}
                resaleNextAt={lead.resaleNextAt?.toISOString() ?? null}
                resaleUserName={lead.resaleUser?.displayName ?? null}
              />
            )}

            {canCare && daChot && (
              <ResaleOrderPanel
                leadId={lead.id}
                orders={resaleOrderRows}
                canWrite={canWriteResaleOrder}
                isAdmin={user.role === "admin"}
                coQuyenXoa={isManager}
                productOptions={productOptions}
                defaultProduct={lead.product}
              />
            )}

            {!canWork && canCare && shipCta}
          </div>
        )}
      </div>
    </div>
  );
}
