import Link from "next/link";
import { ChevronLeft, ExternalLink, MessageCircleMore, Phone, Search } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { duAnWeb } from "@/lib/web-ket-noi-db";
import { chatWebSanSang, xemPhienWeb } from "@/lib/web-chat";
import { danhDauDaDoc, dsPhienDb, luuTin, phienCuaJob, tinCuaKhoa } from "@/lib/web-chat-db";
import { laPhien, trangGon, type TrangThaiDonChat } from "@/lib/web-chat-thuan";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { AutoRefresh } from "@/components/auto-refresh";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/user-avatar";
import { cn } from "@/lib/utils";
import { KhungChat } from "./khung-chat";
import { LichSuDonChat } from "./lich-su-don";

export const metadata = { title: "Chat Website · Hương Chất Kids - CRM" };

/** Badge trạng thái đơn trong danh sách (30/10/2026) — 2 màu nhấn, còn lại màu phụ cho đỡ rối. */
const MAU_DON: Record<TrangThaiDonChat["loai"], string> = {
  da_dat: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  dang_xu_ly: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  huy_hoan: "bg-muted text-muted-foreground",
  chua_co: "bg-muted text-muted-foreground",
  chua_xac_dinh: "text-muted-foreground border border-dashed",
};

/**
 * CHAT WEBSITE (28/10/2026 — tài liệu shop "Gui nguoi code CRM - chat web"): khung chat trên
 * huongchatkids.vn nối vào CRM. Danh sách cuộc chat (mới nhất lên đầu, số chưa đọc, trang khách đang xem),
 * mở 1 cuộc → toàn bộ tin + trả lời. Tin về bằng webhook (/api/webhook/web-chat) + cron web-chat mỗi phút.
 * lib/web-chat*.ts. Admin / QL / CSKH / Sale page của job web.
 */
export default async function ChatWebPage({ searchParams }: { searchParams: Promise<{ p?: string; q?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "cskh", "sale_page"]);
  const [{ project }, duAn] = await Promise.all([getSelectedProject(user), duAnWeb()]);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim();

  if (!duAn || !chatWebSanSang()) {
    return <EmptyState icon={MessageCircleMore} title="Chat website chưa kết nối" description="Thiếu cấu hình job web hoặc khoá CHAT_API_KEY trên máy chủ." />;
  }
  if (project?.id !== duAn.id) {
    return (
      <EmptyState
        icon={MessageCircleMore}
        title={`Chat website thuộc job ${duAn.name}`}
        description={`Đổi sang job ${duAn.name} (ô chọn job góc trên bên trái) để xem chat từ huongchatkids.vn.`}
      />
    );
  }

  const ds = await dsPhienDb(duAn.id, q);
  const phien = laPhien(sp.p) ? sp.p : null;
  const chon = phien ? await phienCuaJob(duAn.id, phien) : null;
  let tin: Awaited<ReturnType<typeof tinCuaKhoa>> = [];
  let loi: string | null = null;
  if (chon) {
    try {
      // Gom theo SĐT (28/10/2026): web trả TOÀN BỘ tin mọi phiên cùng SĐT.
      await luuTin(chon.phienMoiNhat, await xemPhienWeb(chon.phienMoiNhat));
      await danhDauDaDoc(duAn.id, chon.khoa);
    } catch (e) {
      loi = (e as Error).message.slice(0, 160);
    }
    tin = await tinCuaKhoa(duAn.id, chon.khoa);
  }
  const href = (p?: string) => `/chat-web?${new URLSearchParams({ ...(p ? { p } : {}), ...(q ? { q } : {}) })}`;
  const dongChon = ds.find((d) => d.khoa === chon?.khoa);

  return (
    // ĐIỆN THOẠI (29/10/2026 — chủ gửi ảnh: danh sách tràn mép phải): lưới 1 cột minmax(0,1fr) để dòng
    // dài không đẩy rộng khung; mở 1 cuộc chat → ẩn thanh trên + tiêu đề trang, khung chat cao đúng
    // màn (trừ thanh tab dưới) để tin cuộn bên trong và ô trả lời luôn trong tầm mắt — như Hộp thư.
    <div className="space-y-3" data-chat-web-gon={chon ? "" : undefined}>
      <AutoRefresh seconds={20} />
      <PageHeader
        icon={MessageCircleMore}
        title="Chat Website"
        description={`${duAn.name} · khung chat trên huongchatkids.vn · ${ds.length} cuộc chat`}
        className={cn(chon && "max-md:hidden")}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:h-[calc(100dvh-12rem)] md:grid-cols-[20rem_minmax(0,1fr)]">
        <section className={cn("hc-panel flex min-h-0 min-w-0 flex-col overflow-hidden", chon && "max-md:hidden")}>
          <form action="/chat-web" className="border-b p-2">
            <div className="relative">
              <Search className="text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden />
              <Input name="q" type="search" defaultValue={q} placeholder="Tên, SĐT, nội dung…" className="h-9 pl-8 max-md:text-base pointer-coarse:h-11" />
            </div>
          </form>
          <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
            {ds.length === 0 && <li className="text-muted-foreground p-3 text-sm">Chưa có cuộc chat nào.</li>}
            {ds.map((d) => (
              <li key={d.khoa}>
                <Link
                  href={href(d.phien)}
                  className={cn("hover:bg-muted/50 flex items-start gap-2.5 px-3 py-2.5 max-md:py-3", d.khoa === chon?.khoa && "bg-primary/8")}
                >
                  <UserAvatar name={d.ten || d.tenKhach || "Khách"} seed={d.khoa} className="mt-0.5 size-10 text-xs md:size-8 md:text-[11px]" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className={cn("min-w-0 flex-1 truncate text-sm max-md:text-[15px]", d.chuaDoc > 0 ? "font-bold" : "font-medium")}>
                        {d.ten || d.tenKhach || "Khách chưa để tên"}
                      </span>
                      {d.tinCuoiLuc && <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">{formatDateTime(d.tinCuoiLuc)}</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <p className={cn("min-w-0 flex-1 truncate text-xs max-md:text-[13px]", d.chuaDoc > 0 ? "text-foreground font-medium" : "text-muted-foreground")}>
                        {d.tinCuoiTu === "nv" ? "Bạn: " : d.tinCuoiTu === "tu-dong" ? "Tự động: " : ""}
                        {d.tinCuoi || "—"}
                      </p>
                      {d.chuaDoc > 0 && <span className="bg-primary text-primary-foreground shrink-0 rounded-full px-1.5 text-[11px] font-semibold tabular-nums">{d.chuaDoc}</span>}
                    </div>
                    <p className="text-muted-foreground mt-0.5 flex min-w-0 items-center gap-x-1.5 text-[11px]">
                      <span className={cn("shrink-0 rounded-full px-1.5 py-px text-[10.5px] leading-4 font-semibold", MAU_DON[d.don.loai])}>
                        {d.don.nhan}
                        {d.don.soDon > 0 ? ` · ${d.don.soDon}` : ""}
                      </span>
                      {d.sdt && <span className="shrink-0 tabular-nums">{d.sdt}</span>}
                      {d.soPhien > 1 && <span className="shrink-0" title="Cùng SĐT chat từ nhiều máy — đã gom 1 ô">· {d.soPhien} máy</span>}
                      {d.trang && <span className="min-w-0 truncate">· {trangGon(d.trang)}</span>}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section
          className={cn(
            "hc-panel flex min-w-0 flex-col overflow-hidden max-md:h-[calc(100dvh-4.125rem-env(safe-area-inset-bottom))] md:min-h-0",
            !chon && "max-md:hidden",
          )}
        >
          {!chon ? (
            <div className="text-muted-foreground flex flex-1 items-center justify-center p-6 text-sm">Chọn một cuộc chat bên trái.</div>
          ) : (
            <>
              <div className="flex items-center gap-2 border-b px-2.5 py-1.5 md:px-3 md:py-2">
                <Link href={href()} aria-label="Quay lại danh sách chat" className="text-muted-foreground hover:text-foreground -ml-1 shrink-0 p-1 md:hidden">
                  <ChevronLeft className="size-6" aria-hidden />
                </Link>
                <UserAvatar name={chon.ten || dongChon?.tenKhach || "Khách"} seed={chon.khoa} className="size-9 text-[11px] md:hidden" />
                <div className="min-w-0 flex-1">
                  <p className="truncate leading-tight font-semibold max-md:text-[16px]">{chon.ten || dongChon?.tenKhach || "Khách chưa để tên"}</p>
                  <p className="text-muted-foreground truncate text-xs">
                    {chon.sdt ? <span className="tabular-nums">{chon.sdt}</span> : "Chưa có SĐT"}
                    {dongChon?.trang ? ` · đang xem: ${trangGon(dongChon.trang)}` : ""}
                  </p>
                </div>
                {chon.khoa.startsWith("sdt:") && (
                  <LichSuDonChat
                    phien={chon.phienMoiNhat}
                    ten={chon.ten || dongChon?.tenKhach || "Khách"}
                    sdt={chon.sdt}
                    soDon={dongChon?.don.soDon ?? 0}
                  />
                )}
                {chon.sdt && (
                  <a
                    href={`tel:${chon.sdt}`}
                    aria-label={`Gọi ${chon.sdt}`}
                    className="text-primary hover:bg-primary/10 inline-flex size-10 shrink-0 items-center justify-center rounded-full md:hidden"
                  >
                    <Phone className="size-5" aria-hidden />
                  </a>
                )}
                {chon.leadId ? (
                  <Link
                    href={`/lead/${chon.leadId}`}
                    aria-label="Hồ sơ khách"
                    className="text-primary max-md:hover:bg-primary/10 inline-flex shrink-0 items-center gap-1 text-xs font-medium hover:underline max-md:size-10 max-md:justify-center max-md:rounded-full"
                  >
                    <ExternalLink className="size-3.5 max-md:size-5" aria-hidden /> <span className="max-md:hidden">Hồ sơ khách</span>
                  </Link>
                ) : chon.sdt ? (
                  <span className="text-muted-foreground text-xs max-md:hidden">SĐT chưa có hồ sơ trong CRM</span>
                ) : null}
              </div>
              <KhungChat key={chon.khoa} phien={chon.phienMoiNhat} tinBanDau={tin} loiBanDau={loi} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
