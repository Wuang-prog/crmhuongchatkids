import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import {
  ArrowLeft,
  CalendarDays,
  ClipboardList,
  Crown,
  ExternalLink,
  Gauge,
  HeartHandshake,
  IdCard,
  MapPin,
  MessageSquareText,
  MessagesSquare,
  Moon,
  Package,
  PhoneCall,
  Repeat2,
  Route,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
  UserRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getMemberProjectIds } from "@/lib/api";
import { canViewLead, laKhachNhanPage, nguoiXemTraCuu, traCuuDuocKhach } from "@/lib/scope";
import { docHoSo360, type DeXuat } from "@/lib/ho-so-360";
import { xemTienLead } from "@/lib/pham-vi-don";
import { HANG_META } from "@/lib/hang-khach";
import { formatDate, formatDateTime, formatMoney, timeAgo } from "@/lib/format";
import { STATUS_META, StatusBadge } from "@/lib/status-meta";
import { ShippingBadge } from "@/lib/shipping-meta";
import { stripPhoneFromAddress } from "@/lib/resale-queue";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/page-header";
import { StatTile } from "@/components/stat-tile";
import { PhoneChip } from "@/components/phone-chip";
import { CallButton } from "@/components/call-button";
import { UserAvatar } from "@/components/user-avatar";
import { anhTheoLead } from "@/lib/anh-dai-dien";
import { HangKhachBadge } from "@/components/hang-khach-badge";
import { EmptyState } from "@/components/empty-state";
import { LeadTags } from "@/app/(app)/lead/[id]/lead-tags";
import { ScoreRing } from "./score-ring";
import { Journey } from "./journey";
import { HangThanhVienBadge } from "@/components/hang-thanh-vien-badge";
import { NangHangButton } from "./nang-hang-button";
import { KhachDangAn, SuaXoaKhach } from "./sua-xoa-khach";
import { coDauVetTien } from "@/lib/khach-an-db";
import { lamHopThu } from "@/lib/vai-tro";
import { cauHinhHoiAi, duocHoiAi } from "@/lib/ai/hoi-ai";
import { SimiTuVanKhach } from "@/components/simi-tu-van-khach";

export const metadata = { title: "Thông tin khách hàng · Hương Chất Kids - CRM" };

/**
 * TRANG THÔNG TIN KHÁCH HÀNG — hồ sơ 360 (chủ đưa mẫu 18/09/2026).
 *
 * Khác trang /lead/[id] (nơi LÀM VIỆC: gọi, đổi trạng thái, lên đơn): trang này để
 * NHÌN TOÀN CẢNH một khách — hạng, điểm, tiền, kênh, hành trình, đơn, ghi chú — trước
 * khi gọi hoặc khi QL xem ai đáng chăm. Không có nút đổi trạng thái ở đây; muốn làm việc
 * thì bấm "Mở trang lead".
 *
 * Mẫu chủ đưa có email / ngày sinh / Shopee / dự báo — CRM không thu những thứ đó nên
 * KHÔNG hiện ô trống giả. Chỉ dữ liệu thật.
 */
export default async function KhachHang360Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const leadId = Number(id);
  if (!Number.isInteger(leadId)) notFound();

  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, leadId),
    with: {
      project: true,
      assignee: { columns: { id: true, displayName: true } },
      resaleUser: { columns: { id: true, displayName: true } },
    },
  });
  if (!lead) notFound();
  if (lead.gopVao) redirect(`/khach-hang/${lead.gopVao}`);
  const memberIds = user.role === "admin" ? [] : await getMemberProjectIds(user.id);
  const khachNhanPage =
    lamHopThu(user.role) && (await laKhachNhanPage(lead.id, lead.projectId));
  const cuaMinh = canViewLead(user, { ...lead, khachNhanPage }, memberIds);
  // TRA CỨU (01/10/2026): sale/resale mở được mọi khách trong job, CHỈ ĐỌC.
  const chiDoc = !cuaMinh && (await traCuuDuocKhach(user, lead));
  if (!cuaMinh && !chiDoc) redirect("/");
  // Sale/resale tra cứu thấy TRỌN hồ sơ (lịch sử mua, tiền, hội thoại, ghi chú) — chủ yêu cầu
  // "thông tin chi tiết". Người khác giữ luật cũ (lib/pham-vi-don.ts).
  const nguoiXem = nguoiXemTraCuu(user);

  if (!xemTienLead(nguoiXem, lead)) {
    lead.value = null;
    lead.realValue = null;
  }
  const hs = await docHoSo360(lead, nguoiXem);
  const tk = hs.thongKe;
  // SIMI tư vấn khách (agent giai đoạn 2, 01/12/2026): chỉ khách của mình (không ở chế độ tra cứu chỉ đọc).
  const coSimi = !chiDoc && duocHoiAi(user, (await cauHinhHoiAi()).nguoi);
  const isManager = user.role === "admin" || user.role === "ql";
  const coQuyenThe =
    !chiDoc &&
    (isManager ||
    lead.assignedTo === user.id ||
    lead.resaleUserId === user.id ||
    khachNhanPage);
  const tbDon = tk.soDonGiao > 0 ? Math.round(tk.tongTien / tk.soDonGiao) : null;
  // Công cụ admin: sửa / xóa (ẩn nếu đã có đơn) — 01/10/2026.
  const laAdmin = user.role === "admin";
  const coDon = laAdmin ? await coDauVetTien(lead.id) : false;

  return (
    <div className="mx-auto max-w-7xl space-y-3">
      <PageHeader
        icon={IdCard}
        title={
          <span className="flex items-center gap-2">
            <Link
              href="/khach-hang"
              className="text-muted-foreground hover:text-foreground"
              aria-label="Về danh sách khách hàng"
            >
              <ArrowLeft className="size-4" />
            </Link>
            Thông tin khách hàng
          </span>
        }
        description="Toàn cảnh một khách: hạng, giá trị, kênh tương tác, hành trình, đơn và ghi chú"
        actions={
          <>
            {/* Tìm khách khác — form GET thuần về trang danh sách. */}
            <form action="/khach-hang" method="GET" className="flex items-center gap-1.5">
              <Input
                name="q"
                placeholder="Tìm khách hàng khác…"
                className="h-9 w-44 md:w-56"
                aria-label="Tìm khách hàng khác"
              />
              <Button type="submit" size="sm" variant="outline" className="h-9">
                <Search className="size-4" />
              </Button>
            </form>
            {!chiDoc && (
              <Button asChild size="sm" className="h-9">
                <Link href={`/lead/${lead.id}`}>Mở trang lead</Link>
              </Button>
            )}
          </>
        }
      />
      {laAdmin && lead.anLuc && (
        <KhachDangAn leadId={lead.id} lyDo={lead.anLyDo} luc={formatDateTime(lead.anLuc)} />
      )}
      {laAdmin && (
        <SuaXoaKhach
          k={{ id: lead.id, name: lead.name, phone: lead.phone, address: lead.address, note: lead.note }}
          coDon={coDon}
          daAn={!!lead.anLuc}
        />
      )}
      {coSimi && <SimiTuVanKhach leadId={lead.id} />}

      {/* HÀNG 1 — hai cột KÉO BẰNG NHAU, không hở.
          Trái: hồ sơ + giá trị & tiềm năng + phân loại. Phải: 4 KPI 2×2 + tương tác | sản
          phẩm. Mỗi cột là flex-col, khối CUỐI `flex-1` giãn ra lấp phần chênh — chênh nằm
          TRONG một thẻ (viền liền) thay vì thành khoảng trống giữa các thẻ.
          KPI xếp 2×2 chứ không 4 ngang: cột phải chỉ ~7/12 màn, 4 thẻ ngang còn ~170px
          mỗi thẻ → "15/09/2026" và "15.405.000 đ" bị bẻ dòng. */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex flex-col gap-3">
        <Card className="hc-panel">
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
              <UserRound className="size-4" aria-hidden />
              Hồ sơ khách hàng
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="flex items-start gap-3">
              <UserAvatar
                name={lead.name}
                src={(await anhTheoLead([lead.id])).get(lead.id)}
                className="size-16 shrink-0 text-lg ring-1 ring-inset ring-current/15"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h2 className="font-heading text-lg font-semibold tracking-tight">
                    {lead.name}
                  </h2>
                  <HangThanhVienBadge tongMua={lead.tongMua} ghiDe={lead.hangTvGhiDe} />
                  {user.role === "admin" && (
                    <NangHangButton
                      leadId={lead.id}
                      ten={lead.name}
                      tongMua={lead.tongMua}
                      ghiDe={lead.hangTvGhiDe}
                      lyDo={lead.hangTvGhiDeLyDo}
                    />
                  )}
                  <HangKhachBadge
                    hang={tk.hang.hang}
                    nguDong={tk.hang.nguDong}
                    coDonHong={tk.hang.coDonHong}
                    hienTiemNang
                  />
                </div>
                <p className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                  <span className="font-mono">#{lead.id}</span>
                  <StatusBadge status={lead.status} />
                  <span>{lead.project.name}</span>
                </p>
                <dl className="mt-2.5 space-y-1.5 text-sm">
                  <Dong icon={PhoneCall} nhan="SĐT">
                    <span className="flex items-center gap-2">
                      <PhoneChip phone={lead.phone} variant="plain" className="font-semibold" />
                      {!chiDoc && (
                        <CallButton
                          leadId={lead.id}
                          phone={lead.phone}
                          size="icon"
                          variant="outline"
                          className="size-7 rounded-full pointer-coarse:size-10"
                        />
                      )}
                    </span>
                  </Dong>
                  {lead.address && (
                    <Dong icon={MapPin} nhan="Địa chỉ">
                      {stripPhoneFromAddress(lead.address, lead.phone) || lead.address}
                      {hs.tinh && (
                        <span className="text-muted-foreground"> · {hs.tinh}</span>
                      )}
                    </Dong>
                  )}
                  <Dong icon={Sparkles} nhan="Nguồn">
                    {hs.nguon}
                  </Dong>
                  <Dong icon={CalendarDays} nhan="Ngày tạo">
                    {formatDateTime(lead.createdAt)}
                  </Dong>
                  {lead.assignee && (
                    <Dong icon={PhoneCall} nhan="Sale">
                      {lead.assignee.displayName}
                    </Dong>
                  )}
                  {lead.resaleUser && (
                    <Dong icon={HeartHandshake} nhan="CSKH">
                      {lead.resaleUser.displayName}
                    </Dong>
                  )}
                  {hs.danhTinh.ten.length > 0 && (
                    <Dong icon={IdCard} nhan="Tên khác">
                      {hs.danhTinh.ten.join(" · ")}
                    </Dong>
                  )}
                  {hs.danhTinh.diaChi.length > 0 && (
                    <Dong icon={MapPin} nhan="Địa chỉ giao khác">
                      {hs.danhTinh.diaChi.join(" · ")}
                    </Dong>
                  )}
                </dl>
              </div>
            </div>
            {/* Thẻ khách — cùng bộ với hộp thư; bấm dán/gỡ nếu có quyền. */}
            <div className="border-border/60 mt-3 border-t pt-2.5">
              <LeadTags leadId={lead.id} nhan={lead.nhan ?? []} coQuyen={coQuyenThe} />
            </div>
          </CardContent>
        </Card>

        <Card className="hc-panel">
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
              <Gauge className="size-4" aria-hidden />
              Giá trị & tiềm năng
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="flex items-center gap-3">
              <ScoreRing diem={hs.diem.diem} label={hs.diem.nhan} />
              <dl className="min-w-0 flex-1 space-y-1 text-xs">
                <DongGia nhan="Giá trị hiện tại" gia={formatMoney(tk.tongTien)} dam />
                <DongGia nhan="TB mỗi đơn" gia={tbDon !== null ? formatMoney(tbDon) : "—"} />
                <DongGia
                  nhan="Tần suất"
                  gia={hs.donMoiThang !== null ? `${hs.donMoiThang.toLocaleString("vi-VN")} đơn/tháng` : "—"}
                />
                <DongGia
                  nhan="Điểm thành phần"
                  gia={`${hs.diem.tanSuat} + ${hs.diem.giaTri} + ${hs.diem.ganDay}${hs.diem.phat ? ` − ${hs.diem.phat}` : ""}`}
                />
              </dl>
            </div>
            <p className="text-muted-foreground mt-2 text-[11px]">
              Điểm = tần suất (35) + giá trị (35) + mua gần đây (30) − trả/hủy.
            </p>
          </CardContent>
        </Card>

        <Card className="hc-panel flex-1">
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
              <Tag className="size-4" aria-hidden />
              Phân loại
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 pt-0 text-sm">
            <p className="font-medium">
              {HANG_META[tk.hang.hang].label}
              <span className="text-muted-foreground font-normal"> · {HANG_META[tk.hang.hang].moTa}</span>
            </p>
            <div className="flex flex-wrap gap-1">
              {hs.nhanKhuVuc && <Chip>{hs.nhanKhuVuc}{hs.tinh ? ` · ${hs.tinh}` : ""}</Chip>}
              <Chip>{hs.nguon}</Chip>
              <Chip>{STATUS_META[lead.status].label}</Chip>
              {tk.hang.nguDong && (
                <Chip>
                  <Moon className="size-3" aria-hidden /> Ngủ đông
                </Chip>
              )}
              {(lead.nhan ?? []).map((t) => (
                <Chip key={t}>{t}</Chip>
              ))}
            </div>
          </CardContent>
        </Card>
        </div>

        <div className="flex flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <StatTile
            icon={Wallet}
            label="Tổng giá trị đơn hàng"
            count={tk.tongTien}
            countFormat={tk.tongTien >= 100_000_000 ? "moneyCompact" : "money"}
            sub={`${tk.soDonGiao} đơn giao thành công${tk.taiMua.soDon ? ` · ${tk.taiMua.soDon} tái mua ghi tay` : ""}`}
            tone="green"
            accent
          />
          <StatTile
            icon={ShoppingBag}
            label="Số lần mua hàng"
            count={tk.soDonGiao}
            sub={
              hs.donMoiThang !== null
                ? `Trung bình ${hs.donMoiThang.toLocaleString("vi-VN")} lần/tháng`
                : tk.soDonDangDi > 0
                  ? `${tk.soDonDangDi} đơn đang giao`
                  : "Chưa đủ dữ liệu tần suất"
            }
          />
          <StatTile
            icon={CalendarDays}
            label="Lần mua gần nhất"
            value={tk.donCuoiAt ? formatDate(tk.donCuoiAt) : "—"}
            sub={
              tk.hang.ngayTuDonCuoi !== null
                ? `${tk.hang.ngayTuDonCuoi} ngày trước${tk.hang.nguDong ? " · ngủ đông" : ""}`
                : "Chưa mua"
            }
            tone={tk.hang.nguDong ? "amber" : "primary"}
          />
          <StatTile
            icon={Gauge}
            label="Điểm khách hàng"
            value={`${hs.diem.diem}/100`}
            sub={hs.diem.nhan}
            tone={hs.diem.diem >= 80 ? "green" : hs.diem.diem >= 50 ? "primary" : hs.diem.diem >= 20 ? "amber" : "red"}
          />
        </div>

        {/* Kênh tương tác + sản phẩm — cùng cột phải, dưới KPI (như mẫu); `flex-1` để
            lấp phần chênh với cột trái. */}
        <div className="grid flex-1 gap-3 md:grid-cols-2">
        <Card className="hc-panel">
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
              <MessagesSquare className="size-4" aria-hidden />
              Tổng quan tương tác đa kênh
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="grid grid-cols-3 gap-2">
              {hs.kenh.map((k) => (
                <div
                  key={k.key}
                  className="border-border/70 bg-card flex flex-col items-center gap-1 rounded-xl border p-2 text-center"
                >
                  <KenhIcon k={k.key} />
                  <span className="text-[11px] font-medium">{k.label}</span>
                  <span className="font-heading text-xl leading-none font-bold tabular-nums">
                    {k.so}
                  </span>
                  <span className="text-muted-foreground text-[10px]">{k.donVi}</span>
                </div>
              ))}
            </div>
            {hs.hoiThoai.length > 0 && (
              <ul className="mt-3 space-y-1">
                {hs.hoiThoai.map((h) => (
                  <li key={h.id} className="hover:bg-muted rounded-md px-2 py-1.5 text-sm">
                    <Link href={`/hop-thu?c=${h.id}`} className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="bg-muted mr-1.5 rounded px-1 py-px text-[9px] font-semibold">
                          {h.kenh === "zalo_oa" ? "Zalo" : h.kenh === "instagram" ? "IG" : "FB"}
                        </span>
                        <span className="font-medium">{h.khachTen ?? "Khách"}</span>
                        <span className="text-muted-foreground"> · {h.page} · {h.soTin} tin</span>
                        {h.tinCuoi && (
                          <span className="text-muted-foreground block truncate text-xs">
                            {h.tinCuoiTuKhach ? "Khách: " : "Shop: "}
                            {h.tinCuoi}
                          </span>
                        )}
                      </span>
                      <span className="text-muted-foreground shrink-0 text-xs">
                        {h.tinCuoiAt ? timeAgo(h.tinCuoiAt) : ""} →
                      </span>
                    </Link>
                    {h.ngoai.length > 0 && (
                      <span className="flex flex-wrap gap-x-2 text-[11px]">
                        {h.ngoai.map((l) => (
                          <a
                            key={l.href}
                            href={l.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-primary inline-flex items-center gap-0.5 hover:underline"
                          >
                            {l.label} <ExternalLink className="size-3" aria-hidden />
                          </a>
                        ))}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="hc-panel">
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
              <Package className="size-4" aria-hidden />
              Sản phẩm đã mua nhiều
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {hs.sanPham.length === 0 ? (
              <p className="text-muted-foreground text-sm">Chưa có đơn giao thành công nào.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {hs.sanPham.map((s) => (
                  <div
                    key={`${s.ma ?? s.ten}`}
                    className="border-border/70 bg-card flex flex-col gap-1.5 rounded-xl border p-2"
                  >
                    {/* Nhanh không trả ảnh SP → ô chữ cái đầu, không ảnh giả. */}
                    <div className="bg-primary/10 text-primary font-heading flex aspect-square items-center justify-center rounded-lg text-2xl font-bold">
                      {s.ten.trim().charAt(0).toUpperCase()}
                    </div>
                    <p className="line-clamp-2 text-xs leading-tight font-medium" title={s.ten}>
                      {s.ten}
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                      Đã mua {s.soLan} lần
                      {s.soLuong > s.soLan ? ` · ${s.soLuong} sp` : ""}
                    </p>
                    {s.donGiaGanNhat > 0 && (
                      <p className="text-[11px] font-medium tabular-nums">
                        {formatMoney(s.donGiaGanNhat)}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        </div>
        </div>
      </div>

      {/* HÀNG 2: hành trình — trải full ngang, 7 mốc đủ chỗ. */}
      <Card className="hc-panel">
        <CardHeader className="pb-2">
          <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
            <Route className="size-4" aria-hidden />
            Hành trình khách hàng
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <Journey buoc={hs.hanhTrinh} />
        </CardContent>
      </Card>

      {/* HÀNG 4: lịch sử mua + đề xuất + ghi chú */}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,3.5fr)_minmax(0,3.5fr)]">
        <Card className="hc-panel">
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center justify-between gap-1.5 text-sm">
              <span className="flex items-center gap-1.5">
                <ClipboardList className="size-4" aria-hidden />
                Lịch sử mua hàng ({hs.donHang.length})
              </span>
              {!chiDoc && (
                <Link href={`/lead/${lead.id}`} className="text-primary text-xs font-normal hover:underline">
                  Chi tiết ở trang lead →
                </Link>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {hs.donHang.length === 0 ? (
              <p className="text-muted-foreground text-sm">Chưa có đơn nào.</p>
            ) : (
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="text-muted-foreground sticky top-0 bg-card">
                    <tr className="text-left">
                      <th className="py-1 pr-2 font-medium">Ngày</th>
                      <th className="py-1 pr-2 font-medium">Sản phẩm</th>
                      <th className="py-1 pr-2 text-right font-medium">Giá trị</th>
                      <th className="py-1 font-medium">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border/60 divide-y">
                    {hs.donHang.map((d) => (
                      <tr key={`${d.loai}-${d.id}`} className="align-top">
                        <td className="py-1.5 pr-2 whitespace-nowrap tabular-nums">
                          {formatDate(d.luc)}
                          {d.ma && (
                            <span className="text-muted-foreground block font-mono text-[10px]">{d.ma}</span>
                          )}
                        </td>
                        <td className="py-1.5 pr-2 break-words">{d.sanPham}</td>
                        <td className="py-1.5 pr-2 text-right font-medium whitespace-nowrap tabular-nums">
                          {formatMoney(d.tien)}
                        </td>
                        <td className="py-1.5">
                          {d.status ? (
                            <ShippingBadge status={d.status} />
                          ) : (
                            <span className="text-muted-foreground inline-flex items-center gap-1">
                              <Repeat2 className="size-3" aria-hidden /> tái mua
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="hc-panel">
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center gap-1.5 text-sm">
              <Sparkles className="size-4" aria-hidden />
              Đề xuất & hành động tiếp theo
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {hs.deXuat.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Không có việc nào đang chờ với khách này.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {hs.deXuat.map((d, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <span className="bg-primary/10 text-primary mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg">
                      <DeXuatIcon icon={d.icon} />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium">{d.tieuDe}</span>
                      {d.phu && <span className="text-muted-foreground block text-xs">{d.phu}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="hc-panel">
          <CardHeader className="pb-2">
            <CardTitle className="font-heading flex items-center justify-between gap-1.5 text-sm">
              <span className="flex items-center gap-1.5">
                <MessageSquareText className="size-4" aria-hidden />
                Ghi chú & tư vấn
              </span>
              {!chiDoc && (
                <Link href={`/lead/${lead.id}`} className="text-primary text-xs font-normal hover:underline">
                  Thêm ở trang lead →
                </Link>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {hs.ghiChu.length === 0 ? (
              <EmptyState
                icon={MessageSquareText}
                title="Chưa có ghi chú"
                description="Ghi chú tay, chăm sóc và ghi chú hộp thư sẽ gom về đây."
              />
            ) : (
              <ul className="max-h-96 space-y-2 overflow-y-auto">
                {hs.ghiChu.map((g) => (
                  <li key={g.id} className="flex gap-2">
                    <UserAvatar name={g.boi} className="size-7 shrink-0 text-[10px]" />
                    <div className="min-w-0 flex-1">
                      <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 text-[11px]">
                        <span className="text-foreground font-medium">{g.boi}</span>
                        {g.loai === "cham_soc" && <span className="text-accent-warm">chăm sóc</span>}
                        {g.loai === "hop_thu" && <span>hộp thư</span>}
                        <span className="tabular-nums">{formatDateTime(g.luc)}</span>
                      </p>
                      <p className="text-sm break-words whitespace-pre-wrap">{g.noiDung}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Dong({
  icon: Icon,
  nhan,
  children,
}: {
  icon: LucideIcon;
  nhan: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="text-muted-foreground mt-0.5 size-3.5 shrink-0" aria-hidden />
      <dt className="text-muted-foreground w-24 shrink-0 text-xs leading-5">{nhan}</dt>
      <dd className="min-w-0 flex-1 leading-5 break-words">{children}</dd>
    </div>
  );
}

function DongGia({ nhan, gia, dam }: { nhan: string; gia: string; dam?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-muted-foreground">{nhan}</dt>
      <dd className={dam ? "text-status-chot font-semibold tabular-nums" : "tabular-nums"}>{gia}</dd>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return (
    <span className="bg-muted text-foreground inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium">
      {children}
    </span>
  );
}

function KenhIcon({ k }: { k: "dien_thoai" | "facebook" | "zalo" | "instagram" | "nhanh" }) {
  const cls = "flex size-8 items-center justify-center rounded-full text-xs font-bold";
  if (k === "dien_thoai")
    return (
      <span className={`${cls} bg-status-chot/15 text-status-chot`}>
        <PhoneCall className="size-4" aria-hidden />
      </span>
    );
  if (k === "nhanh")
    return (
      <span className={`${cls} bg-status-len-don/15 text-status-len-don`}>
        <Truck className="size-4" aria-hidden />
      </span>
    );
  const chu = k === "facebook" ? "f" : k === "zalo" ? "Z" : "IG";
  return <span className={`${cls} bg-primary/12 text-primary`}>{chu}</span>;
}

function DeXuatIcon({ icon }: { icon: DeXuat["icon"] }) {
  const I: Record<DeXuat["icon"], LucideIcon> = {
    goi: PhoneCall,
    cham: HeartHandshake,
    giao: Truck,
    vip: Crown,
    ngu: Moon,
  };
  const Icon = I[icon];
  return <Icon className="size-4" aria-hidden />;
}
