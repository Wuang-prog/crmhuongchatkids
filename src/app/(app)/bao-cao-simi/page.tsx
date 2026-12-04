import Link from "next/link";
import { AlertTriangle, Bot, CheckCircle2, ClipboardList, Lightbulb, TrendingDown, TrendingUp } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dsBaoCaoSang, dsBaoCaoTuan, taoBaoCaoSang, taoBaoCaoTuan, type BaoCao } from "@/lib/simi-bao-cao";
import type { DuLieuSang, DuLieuTuan } from "@/lib/simi-bao-cao-thuan";
import { tuanCua, tuanTruoc } from "@/lib/bang-diem-tuan-thuan";
import { homNayVn } from "@/lib/ky-loc";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";
import { bamMucTieu } from "@/lib/simi-muc-tieu";
import { keHoachMau } from "@/lib/simi-muc-tieu-thuan";
import { KhoiBamMucTieu } from "./bam-muc-tieu";

export const metadata = { title: "Báo cáo SIMI · Hương Chất Kids - CRM" };

/**
 * BÁO CÁO SIMI (agent giai đoạn 3, 01/12/2026, lib/simi-bao-cao*.ts).
 *  · Admin/QL: báo cáo sáng của job (hôm qua, bất thường, việc nên làm, dữ liệu cần rà) + tổng kết tuần của đội.
 *  · Nhân viên: tổng kết tuần của chính mình.
 * Cron lập sẵn (sáng từ 7h, tuần thứ Hai 9h, kèm thông báo). Mở trang trước giờ đó thì lập ngay (chậm vài giây lần đầu).
 */
export default async function BaoCaoSimiPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale", "resale", "cskh", "sale_page"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const quanLy = user.role === "admin" || user.role === "ql";
  const homNay = homNayVn();
  const homQua = new Date(Date.parse(`${homNay}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const tuanQua = tuanTruoc(tuanCua(homNay).tu);

  if (quanLy) {
    await taoBaoCaoSang(project.id, homQua);
    const [sang, tuan] = await Promise.all([dsBaoCaoSang(project.id, 7), dsBaoCaoTuan(project.id, null, 40)]);
    const tuanMoi = tuan.filter((t) => t.ky === tuan[0]?.ky);
    // Bám mục tiêu (04/12/2026): báo cáo sáng hôm nay có sẵn thì dùng; chưa có (báo cáo lập trước khi có tính năng) → tính ngay.
    const dSang = sang[0]?.ky === homQua ? (sang[0].duLieu as DuLieuSang) : null;
    const mtLuu = dSang?.mucTieu ?? null;
    const mt = mtLuu ?? (await bamMucTieu(project.id, homNay).catch(() => null));
    return (
      <div className="space-y-3">
        <PageHeader icon={Bot} title="Báo cáo SIMI" description={`${project.name} · SIMI đọc số mỗi sáng và tổng kết tuần cho từng nhân viên`} />
        {mt && (
          <KhoiBamMucTieu
            b={mt}
            loi={mtLuu ? sang[0].nhanXet.mucTieu : undefined}
            keHoach={mtLuu && sang[0].nhanXet.keHoach?.length ? sang[0].nhanXet.keHoach : keHoachMau(mt)}
            tamTinh={!mtLuu}
          />
        )}
        {sang[0] && <BaoCaoSang bc={sang[0]} />}
        {sang.length > 1 && (
          <details className="hc-panel border p-3 text-sm">
            <summary className="cursor-pointer font-medium">Các ngày trước</summary>
            <div className="mt-3 space-y-3">
              {sang.slice(1).map((b) => (
                <BaoCaoSang key={b.id} bc={b} gon />
              ))}
            </div>
          </details>
        )}
        <section className="hc-panel space-y-2 border p-3">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <ClipboardList className="size-4" aria-hidden /> Tổng kết tuần của đội {tuanMoi[0] ? `· ${(tuanMoi[0].duLieu as DuLieuTuan).tuan}` : ""}
          </h2>
          {tuanMoi.length === 0 ? (
            <p className="text-muted-foreground text-sm">Chưa có. SIMI gửi tổng kết cho từng nhân viên sáng thứ Hai (9h–12h).</p>
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {tuanMoi.map((b) => (
                <BaoCaoTuan key={b.id} bc={b} ten={b.tenNguoi} />
              ))}
            </div>
          )}
          <p className="text-muted-foreground text-xs">
            Số chi tiết ở <Link href="/bang-diem-tuan" className="text-primary hover:underline">Bảng điểm tuần</Link>.
          </p>
        </section>
      </div>
    );
  }

  await taoBaoCaoTuan(user, project.id, tuanQua);
  const cua = await dsBaoCaoTuan(project.id, user.id, 8);
  return (
    <div className="space-y-3">
      <PageHeader icon={Bot} title="Báo cáo SIMI" description="Tổng kết tuần của bạn — SIMI gửi mỗi sáng thứ Hai" />
      {cua.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="Chưa có tổng kết tuần"
          description="Tài khoản chưa có trong bảng điểm tuần (Sale page hoặc CSKH & Resale). Nhờ quản lý nối tài khoản ở trang Sale & CSKH."
        />
      ) : (
        <div className="space-y-3">
          <BaoCaoTuan bc={cua[0]} />
          {cua.length > 1 && (
            <details className="hc-panel border p-3 text-sm">
              <summary className="cursor-pointer font-medium">Các tuần trước</summary>
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {cua.slice(1).map((b) => (
                  <BaoCaoTuan key={b.id} bc={b} />
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

function SoSanh({ nay, tb, tien }: { nay: number; tb: number; tien?: boolean }) {
  const p = tb > 0 ? Math.round((100 * (nay - tb)) / tb) : null;
  return (
    <div>
      <p className="text-lg font-semibold tabular-nums">{tien ? formatMoney(nay) : nay.toLocaleString("vi-VN")}</p>
      <p className="text-muted-foreground flex items-center gap-1 text-xs tabular-nums">
        TB 7 ngày {tien ? formatMoney(tb) : tb.toLocaleString("vi-VN")}
        {p != null && p !== 0 && (
          <span className={cn("inline-flex items-center", p > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
            {p > 0 ? <TrendingUp className="size-3" aria-hidden /> : <TrendingDown className="size-3" aria-hidden />}
            {p > 0 ? "+" : ""}
            {p}%
          </span>
        )}
      </p>
    </div>
  );
}

function BaoCaoSang({ bc, gon }: { bc: BaoCao; gon?: boolean }) {
  const d = bc.duLieu as DuLieuSang & { canRa?: string[] };
  const ngay = `${d.ngay.slice(8)}/${d.ngay.slice(5, 7)}`;
  return (
    <section className={cn("space-y-3", !gon && "hc-panel border p-3")}>
      <h2 className="flex items-center gap-1.5 text-sm font-semibold">
        <Bot className="text-primary size-4" aria-hidden /> Báo cáo sáng · ngày {ngay}
        {!bc.coAi && <span className="text-muted-foreground text-[10px] font-normal">(AI tắt — lời mẫu)</span>}
      </h2>
      <p className="leading-relaxed whitespace-pre-wrap">{bc.loiNhan}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <p className="text-muted-foreground text-xs">Doanh thu</p>
          <SoSanh nay={d.homQua.doanhThu} tb={d.tb7.doanhThu} tien />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Đơn</p>
          <SoSanh nay={d.homQua.soDon} tb={d.tb7.soDon} />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Huỷ / hoàn</p>
          <SoSanh nay={d.homQua.huyHoan} tb={d.tb7.huyHoan} />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Khách mới · hàng chờ</p>
          <p className="text-lg font-semibold tabular-nums">
            {d.leadMoi} · {d.hangCho}
          </p>
        </div>
      </div>
      {bc.batThuong.length > 0 && (
        <ul className="space-y-1 text-sm">
          {bc.batThuong.map((b, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <AlertTriangle className={cn("mt-0.5 size-4 shrink-0", b.muc === "do" ? "text-rose-500" : "text-amber-500")} aria-hidden />
              {b.noiDung}
            </li>
          ))}
        </ul>
      )}
      {!gon && (bc.nhanXet.nhanXet?.length ?? 0) > 0 && (
        <div>
          <p className="text-muted-foreground mb-1 text-xs font-medium">SIMI nhận xét</p>
          <ul className="list-disc space-y-0.5 pl-5 text-sm">
            {bc.nhanXet.nhanXet!.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      {(bc.nhanXet.viecNenLam?.length ?? 0) > 0 && (
        <div>
          <p className="text-muted-foreground mb-1 flex items-center gap-1 text-xs font-medium">
            <Lightbulb className="size-3.5" aria-hidden /> Việc nên làm hôm nay
          </p>
          <ol className="list-decimal space-y-0.5 pl-5 text-sm">
            {bc.nhanXet.viecNenLam!.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ol>
        </div>
      )}
      {!gon && (d.canRa?.length ?? 0) > 0 && (
        <div className="rounded-lg border border-dashed p-2">
          <p className="text-muted-foreground mb-1 text-xs font-medium">Dữ liệu cần rà (SIMI chỉ báo, không tự sửa)</p>
          <ul className="list-disc space-y-0.5 pl-5 text-xs">
            {d.canRa!.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function BaoCaoTuan({ bc, ten }: { bc: BaoCao; ten?: string }) {
  const d = bc.duLieu as DuLieuTuan;
  const doi = d.diemTuanTruoc == null ? null : d.diem - d.diemTuanTruoc;
  return (
    <section className="hc-panel space-y-2 border p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">
          {ten ?? "Tuần"} · {d.tuan}
        </p>
        <p className="tabular-nums">
          <b className="text-base">{d.diem}</b> điểm · hạng {d.hang}/{d.tong}
          {doi != null && doi !== 0 && (
            <span className={cn("ml-1 text-xs", doi > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
              ({doi > 0 ? "+" : ""}
              {doi})
            </span>
          )}
        </p>
      </div>
      <p className="leading-relaxed whitespace-pre-wrap">{bc.loiNhan}</p>
      {(bc.nhanXet.lamTot?.length ?? 0) > 0 && (
        <ul className="space-y-0.5">
          {bc.nhanXet.lamTot!.map((x, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" aria-hidden /> {x}
            </li>
          ))}
        </ul>
      )}
      {(bc.nhanXet.canCaiThien?.length ?? 0) > 0 && (
        <ul className="space-y-0.5">
          {bc.nhanXet.canCaiThien!.map((x, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-amber-500" aria-hidden /> {x}
            </li>
          ))}
        </ul>
      )}
      <details>
        <summary className="text-muted-foreground cursor-pointer text-xs">Chỉ số tuần</summary>
        <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
          {Object.entries(d.chiSo).map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </details>
      {d.khachBoQuen.length > 0 && (
        <div>
          <p className="text-muted-foreground mb-1 text-xs font-medium">Khách lâu chưa được chăm</p>
          <ul className="space-y-0.5 text-xs">
            {d.khachBoQuen.map((k) => (
              <li key={k.maKhach} className="flex justify-between gap-2">
                <Link href={`/khach-hang/${k.maKhach}`} className="text-primary truncate hover:underline">
                  {k.ten}
                </Link>
                <span className="text-muted-foreground shrink-0">
                  {k.hang ?? ""} · {k.soNgayCham == null ? "chưa chăm lần nào" : `${k.soNgayCham} ngày chưa chăm`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
