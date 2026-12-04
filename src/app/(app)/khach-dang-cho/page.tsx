import Link from "next/link";
import { Clock, Hourglass, MessageCircleWarning, UserRoundX } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dsKhachDangCho, dsKhachSpam, type HoiThoaiCho } from "@/lib/khach-dang-cho";
import { formatDateTime } from "@/lib/format";
import { NutSpam } from "./nut-spam";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { StatTile } from "@/components/stat-tile";
import { AutoRefresh } from "@/components/auto-refresh";
import { cn } from "@/lib/utils";

export const metadata = { title: "Khách đang chờ · Hương Chất Kids - CRM" };

/**
 * KHÁCH ĐANG CHỜ TRẢ LỜI (01/12/2026, lib/khach-dang-cho.ts). Hội thoại tin cuối là của khách, từ 5
 * phút tới 24 giờ — chờ lâu nhất lên đầu. Đội page làm chung hộp thư nên ai vào hộp thư cũng thấy cả
 * danh sách (lọc "Của tôi" / "Chưa ai nhận"). Thông báo đẩy: thong-bao/quet.ts quetKhachCho.
 */
const LOC = [
  { k: "", ten: "Tất cả" },
  { k: "chua", ten: "Chưa ai nhận" },
  { k: "toi", ten: "Của tôi" },
] as const;

export default async function KhachDangChoPage({ searchParams }: { searchParams: Promise<{ loc?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale_page", "cskh", "resale"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const loc = (await searchParams).loc ?? "";
  const [tatCa, spam] = await Promise.all([dsKhachDangCho(project.id, { tuPhut: 5, toiDaGio: 24 }), dsKhachSpam(project.id)]);
  const ds = tatCa.filter((h) => (loc === "chua" ? h.chuaAiNhan : loc === "toi" ? h.chuUid === user.id : true));
  const dem = {
    chua: tatCa.filter((h) => h.chuaAiNhan).length,
    qua15: tatCa.filter((h) => h.phutCho >= 15).length,
    qua60: tatCa.filter((h) => h.phutCho >= 60).length,
    toi: tatCa.filter((h) => h.chuUid === user.id).length,
  };

  return (
    <div className="space-y-3">
      <AutoRefresh seconds={60} />
      <PageHeader
        icon={MessageCircleWarning}
        title="Khách đang chờ trả lời"
        description={`${project.name} · tin cuối là của khách, chờ từ 5 phút (24 giờ gần nhất) · tự làm mới mỗi phút`}
      />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatTile icon={UserRoundX} tone="red" label="Chưa ai nhận" value={dem.chua.toLocaleString("vi-VN")} />
        <StatTile icon={Clock} tone="amber" label="Chờ quá 15 phút" value={dem.qua15.toLocaleString("vi-VN")} />
        <StatTile icon={Hourglass} tone="red" label="Chờ quá 1 giờ" value={dem.qua60.toLocaleString("vi-VN")} />
        <StatTile icon={MessageCircleWarning} label="Của tôi đang chờ" value={dem.toi.toLocaleString("vi-VN")} />
      </div>
      <div className="flex flex-wrap gap-1.5 text-xs">
        {LOC.map((l) => (
          <Link
            key={l.k}
            href={l.k ? `/khach-dang-cho?loc=${l.k}` : "/khach-dang-cho"}
            className={cn(
              "rounded-md border px-2.5 py-1.5 font-medium pointer-coarse:min-h-11",
              loc === l.k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted/50",
            )}
          >
            {l.ten}
          </Link>
        ))}
      </div>
      {ds.length === 0 ? (
        <EmptyState icon={MessageCircleWarning} title="Không có khách nào đang chờ" description="Mọi khách nhắn trong 24 giờ qua đều đã được trả lời." />
      ) : (
        <ul className="grid gap-2">
          {ds.map((h) => (
            <Dong key={h.id} h={h} />
          ))}
        </ul>
      )}
      {spam.length > 0 && (
        <details className="hc-panel border p-3">
          <summary className="text-muted-foreground cursor-pointer text-sm font-medium">
            Khách đã loại (spam) — {spam.length} · không hiện ở trên, không báo tin nhắn
          </summary>
          <ul className="mt-2 grid gap-1.5">
            {spam.map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-sm">
                <Link href={`/hop-thu?c=${s.id}`} className="min-w-0 flex-1 truncate hover:underline">
                  <span className="font-medium">{s.khach}</span>
                  {s.page && <span className="text-muted-foreground ml-2 text-xs">{s.page}</span>}
                  <span className="text-muted-foreground ml-2 text-xs">
                    loại {formatDateTime(s.spamLuc)}
                    {s.boiTen ? ` · ${s.boiTen}` : ""}
                  </span>
                </Link>
                <NutSpam id={s.id} spam={false} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function choBaoLau(phut: number): string {
  if (phut < 60) return `${phut} phút`;
  const g = Math.floor(phut / 60);
  return `${g} giờ${phut % 60 ? ` ${phut % 60} phút` : ""}`;
}

function Dong({ h }: { h: HoiThoaiCho }) {
  return (
    <li className="flex items-start gap-2">
      <Link
        href={`/hop-thu?c=${h.id}`}
        className="hc-panel hover:border-primary/40 flex min-w-0 flex-1 flex-wrap items-start gap-x-3 gap-y-1 border p-3 transition-colors"
      >
        <span
          className={cn(
            "rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums",
            h.phutCho >= 60
              ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
              : h.phutCho >= 15
                ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                : "bg-muted text-muted-foreground",
          )}
        >
          chờ {choBaoLau(h.phutCho)}
        </span>
        <span className="font-medium">{h.khach}</span>
        {h.page && <span className="text-muted-foreground text-xs">{h.page}</span>}
        <span className={cn("ml-auto text-xs", h.chuaAiNhan ? "font-semibold text-rose-600 dark:text-rose-300" : "text-muted-foreground")}>
          {h.chuaAiNhan ? "Chưa ai nhận" : h.chuTen}
        </span>
        {h.tinCuoi && <p className="text-muted-foreground w-full truncate text-sm">{h.tinCuoi}</p>}
      </Link>
      <div className="pt-3">
        <NutSpam id={h.id} spam />
      </div>
    </li>
  );
}
