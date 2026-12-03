import Link from "next/link";
import { BellRing, CalendarClock, Crown, HeartHandshake, PhoneCall, Sparkles, UserPlus, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { bangDoi, laQuanLySimi, taoBanTin, VAI_TRO_SIMI } from "@/lib/simi-goi-y";
import { NHAN_LY_DO, type GoiYKhach, type ViecHomNay } from "@/lib/simi-goi-y-thuan";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { HangThanhVienBadge } from "@/components/hang-thanh-vien-badge";
import { CallButton } from "@/components/call-button";
import { NutZalo } from "@/components/nut-zalo";
import { CopyMoLoi } from "./copy-mo-loi";
import { KhachInbox } from "./khach-inbox";
import { cn } from "@/lib/utils";

export const metadata = { title: "Tăng doanh thu cùng SIMI · Hương Chất Kids - CRM" };

/**
 * TĂNG DOANH THU CÙNG SIMI (01/12/2026, lib/simi-goi-y*.ts). Chủ: "simi sẽ như là 1 người trợ lý cho
 * tất cả mọi người… gợi ý nên chăm khách nào hôm nay để tăng doanh thu… tự thông báo về máy".
 * Bản tin sinh 8h sáng (kèm báo đẩy) hoặc lần đầu mở trang trong ngày. Máy chọn khách, SIMI viết lời.
 * Quản lý: tình hình cả đội + khách giá trị chưa ai phụ trách nên giao.
 */
export default async function TangDoanhThuPage({ searchParams }: { searchParams: Promise<{ inbox?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const locInbox = sp.inbox === "chua" ? ("chua" as const) : Number.isInteger(Number(sp.inbox)) && sp.inbox ? Number(sp.inbox) : undefined;
  requireRolePage(user, [...VAI_TRO_SIMI]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const quanLy = laQuanLySimi(user.role);
  const [{ banTin }, doi] = await Promise.all([taoBanTin(user, project.id), quanLy ? bangDoi(project.id) : Promise.resolve([])]);
  const v = banTin.viec;
  const gio = new Date(banTin.taoLuc).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="space-y-4">
      <PageHeader
        icon={Sparkles}
        title="Tăng doanh thu cùng SIMI"
        description={`${project.name} · bản tin hôm nay (lập lúc ${gio})${quanLy ? " · tình hình cả đội" : ""}`}
      />

      <section className="hc-panel border-primary/30 flex gap-3 border p-4">
        <span className="bg-primary/12 text-primary flex size-10 shrink-0 items-center justify-center rounded-xl">
          <Sparkles className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="text-primary text-xs font-semibold">SIMI nhắn {quanLy ? "anh/chị" : user.displayName}</p>
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{banTin.loiNhan}</p>
          {!banTin.coAi && <p className="text-muted-foreground text-xs">AI đang tạm nghỉ, đây là bản tin tự động.</p>}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="font-heading text-sm font-semibold">{quanLy ? "Việc của cả đội hôm nay" : "Việc cần làm hôm nay"}</h2>
        <ViecTiles v={v} />
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-heading text-sm font-semibold">
            {quanLy ? "Khách giá trị chưa ai phụ trách — nên giao để chăm" : "Khách nên chăm hôm nay để tăng doanh thu"}
          </h2>
          {quanLy && (
            <Link href="/resale" className="text-primary text-xs hover:underline">
              Giao khách ở Chia chăm sóc →
            </Link>
          )}
        </div>
        {banTin.goiY.length === 0 ? (
          <EmptyState icon={HeartHandshake} title="Chưa có khách gợi ý" description="Khách của bạn đều vừa được chăm hoặc chưa tới lúc mua lại." />
        ) : (
          <ol className="grid gap-2 lg:grid-cols-2">
            {banTin.goiY.map((k, i) => (
              <TheKhach key={k.leadId} k={k} stt={i + 1} moLoi={banTin.moLoi[String(k.leadId)]} />
            ))}
          </ol>
        )}
      </section>

      {/* 03/12/2026 — chủ: khách inbox có khả năng ra đơn, nhắc sale chăm lại. */}
      <KhachInbox projectId={project.id} user={user} nguoi={locInbox} />

      {quanLy && doi.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-heading flex items-center gap-1.5 text-sm font-semibold">
            <Users className="size-4" aria-hidden /> Từng người hôm nay
          </h2>
          <div className="hc-panel overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th className="p-2 font-medium">Nhân viên</th>
                  <th className="p-2 text-right font-medium">Việc chăm hôm nay</th>
                  <th className="p-2 text-right font-medium">Quá hạn</th>
                  <th className="p-2 text-right font-medium">Hẹn gọi tới giờ</th>
                  <th className="p-2 text-right font-medium">Số mới chưa gọi</th>
                  <th className="p-2 text-right font-medium">Hẹn chăm</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {doi
                  .sort((a, b) => b.viec.chamQuaHan - a.viec.chamQuaHan || b.viec.chamDenHan - a.viec.chamDenHan)
                  .map((n) => (
                    <tr key={n.id} className="border-border/60 border-t">
                      <td className="p-2">
                        <Link href={`/ho-so-sale/${n.id}`} className="text-primary hover:underline">
                          {n.ten}
                        </Link>
                      </td>
                      <td className="p-2 text-right">{n.viec.chamDenHan}</td>
                      <td className={cn("p-2 text-right", n.viec.chamQuaHan > 0 && "font-semibold text-rose-600 dark:text-rose-300")}>
                        {n.viec.chamQuaHan}
                      </td>
                      <td className="p-2 text-right">{n.viec.henGoi}</td>
                      <td className="p-2 text-right">{n.viec.soMoiChuaGoi}</td>
                      <td className="p-2 text-right">{n.viec.henCham}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

function ViecTiles({ v }: { v: ViecHomNay }) {
  const o = [
    { href: "/viec-hom-nay", Icon: HeartHandshake, nhan: "Việc chăm đến hạn", so: v.chamDenHan, phu: null },
    { href: "/viec-hom-nay", Icon: BellRing, nhan: "Việc chăm quá hạn", so: v.chamQuaHan, phu: "làm trước", do: true },
    { href: "/my", Icon: PhoneCall, nhan: "Hẹn gọi tới giờ", so: v.henGoi, phu: null },
    { href: "/my", Icon: UserPlus, nhan: "Số mới chưa gọi", so: v.soMoiChuaGoi, phu: null },
    { href: "/my?tab=care", Icon: CalendarClock, nhan: "Hẹn chăm hôm nay", so: v.henCham, phu: null },
  ];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {o.map((x) => (
        <Link
          key={x.nhan}
          href={x.href}
          className="hc-panel hover:border-primary/40 flex flex-col gap-1 border p-3 transition-colors pointer-coarse:min-h-11"
        >
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <x.Icon className="size-3.5" aria-hidden /> {x.nhan}
          </span>
          <span className={cn("font-heading text-2xl font-semibold tabular-nums", x.do && x.so > 0 && "text-rose-600 dark:text-rose-300")}>
            {x.so.toLocaleString("vi-VN")}
          </span>
        </Link>
      ))}
    </div>
  );
}

function TheKhach({ k, stt, moLoi }: { k: GoiYKhach; stt: number; moLoi: string | undefined }) {
  return (
    <li className="hc-panel flex flex-col gap-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/khach-hang/${k.leadId}`} className="text-primary font-medium hover:underline">
            {stt}. {k.ten}
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {k.hang && <HangThanhVienBadge tongMua={k.tongMua} ghiDe={k.ghiDe} />}
            {k.lyDo.map((l) => (
              <span key={l} className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-[11px] font-medium">
                {NHAN_LY_DO[l]}
              </span>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <CallButton leadId={k.leadId} phone={k.sdt} size="sm" variant="outline" />
          <NutZalo phone={k.sdt} />
        </div>
      </div>
      <p className="text-muted-foreground text-xs">
        {k.soDon} đơn · tổng {formatMoney(k.tongMua)}
        {k.soNgayMua != null && ` · mua gần nhất ${k.soNgayMua} ngày trước`}
        {k.chuKy != null && ` · thường mua ~${k.chuKy} ngày/lần`}
        {` · ${k.soNgayCham == null ? "chưa chăm lần nào" : `chăm gần nhất ${k.soNgayCham} ngày trước`}`}
      </p>
      {k.spGanNhat && <p className="text-xs">Lần trước mua: {k.spGanNhat}</p>}
      {k.lenHang && k.lyDo.includes("len_hang") && (
        <p className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-300">
          <Crown className="size-3.5" aria-hidden /> Còn thiếu {formatMoney(k.lenHang.thieu)} để lên {k.lenHang.hang}
        </p>
      )}
      {moLoi && (
        <div className="bg-muted/40 space-y-2 rounded-lg p-2.5">
          <p className="text-sm italic">“{moLoi}”</p>
          <CopyMoLoi text={moLoi} />
        </div>
      )}
    </li>
  );
}
