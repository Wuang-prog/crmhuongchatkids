import Link from "next/link";
import { Megaphone, Plus } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dsChienDich, laQuanLyJob } from "@/lib/chien-dich-resale";
import { formatDate, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { VAI_TRO_CD } from "./vai-tro";

export const metadata = { title: "Chiến dịch Resale · Hương Chất Kids - CRM" };

/** CHIẾN DỊCH RESALE (08/10/2026) — danh sách + kết quả từng chiến dịch. Xem lib/chien-dich-resale.ts. */
export default async function ChienDichPage() {
  const user = await requireUser();
  requireRolePage(user, [...VAI_TRO_CD]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const [ds, ql] = await Promise.all([dsChienDich(project.id, user), laQuanLyJob(user, project.id)]);

  return (
    <div className="space-y-3">
      <PageHeader
        icon={Megaphone}
        title="Chiến dịch Resale"
        description={`${project.name} · nhắn / gọi khách cũ để mua lại — CRM tự đo khách mua lại sau chiến dịch`}
        actions={
          ql ? (
            <Button asChild size="sm" className="h-9 pointer-coarse:h-11">
              <Link href="/chien-dich/tao">
                <Plus /> Tạo chiến dịch
              </Link>
            </Button>
          ) : undefined
        }
      />
      {ds.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Chưa có chiến dịch"
          description={ql ? "Bấm “Tạo chiến dịch” để chọn nhóm khách cũ và soạn tin." : "Chưa có khách nào được giao cho bạn trong chiến dịch."}
        />
      ) : (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(320px,1fr))]">
          {ds.map((c) => {
            const t = c.tong;
            const pct = (a: number) => (t.soKhach ? `${Math.round((a / t.soKhach) * 100)}%` : "—");
            return (
              <Link key={c.id} href={`/chien-dich/${c.id}`} className="hc-panel hc-lift block space-y-2 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-heading truncate font-semibold">{c.ten}</p>
                    <p className="text-muted-foreground text-xs">
                      Bắt đầu {formatDate(c.batDau)}
                      {c.taoBoi ? ` · ${c.taoBoi}` : ""}
                    </p>
                  </div>
                  <span
                    className={
                      "shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium " +
                      (c.trangThai === "dang_chay" ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground")
                    }
                  >
                    {c.trangThai === "dang_chay" ? "Đang chạy" : "Đã đóng"}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center text-xs tabular-nums">
                  <div>
                    <p className="font-heading text-base font-bold">{t.soKhach}</p>
                    <p className="text-muted-foreground">khách</p>
                  </div>
                  <div>
                    <p className="font-heading text-base font-bold">{pct(t.daLienHe)}</p>
                    <p className="text-muted-foreground">đã liên hệ</p>
                  </div>
                  <div>
                    <p className="font-heading text-base font-bold text-emerald-600">{t.daMua}</p>
                    <p className="text-muted-foreground">mua lại</p>
                  </div>
                  <div>
                    <p className="font-heading text-base font-bold">{pct(t.daMua)}</p>
                    <p className="text-muted-foreground">tỷ lệ</p>
                  </div>
                </div>
                <p className="text-sm">
                  Doanh thu mua lại: <b className="tabular-nums">{formatMoney(t.doanhThu)}</b>
                  {t.tuChoi > 0 && <span className="text-muted-foreground"> · {t.tuChoi} từ chối</span>}
                </p>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
