import Link from "next/link";
import { CheckCircle2, Clock, PackageX, Timer } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { bangChoLenDon, dsChoLenDon, type DongChoLenDon } from "@/lib/cho-len-don";
import { chuPhut, NHAN_NGUON, PHUT_BAO_NGUOI } from "@/lib/cho-len-don-thuan";
import { vnDayStart } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { StatTile } from "@/components/stat-tile";
import { AutoRefresh } from "@/components/auto-refresh";
import { NutKhongMua } from "./nut-khong-mua";
import { cn } from "@/lib/utils";

export const metadata = { title: "Chốt chưa lên đơn · Hương Chất Kids - CRM" };

/**
 * KHÁCH ĐÃ CHỐT MÀ CHƯA LÊN ĐƠN (04/12/2026, lib/cho-len-don.ts). Chủ: "agent check bạn sale nào sau khi khách
 * cho thông tin gửi hàng mà sau 5 phút chưa lên CRM". Quản lý: cả job + bảng theo người; nhân viên: của mình.
 */
const KY = [
  { k: "1", ten: "Hôm nay" },
  { k: "7", ten: "7 ngày" },
  { k: "30", ten: "30 ngày" },
] as const;

export default async function ChoLenDonPage({ searchParams }: { searchParams: Promise<{ ngay?: string; nguoi?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale_page", "cskh", "resale"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ngay = KY.some((k) => k.k === sp.ngay) ? Number(sp.ngay) : 7;
  const tuNgay = new Date(vnDayStart().getTime() - (ngay - 1) * 86_400_000);
  const quanLy = user.role === "admin" || user.role === "ql";
  const chiCua = quanLy ? null : user.id;
  const nguoi = quanLy ? (sp.nguoi === "chua" ? "chua" : sp.nguoi && /^\d+$/.test(sp.nguoi) ? Number(sp.nguoi) : null) : null;

  const [dangCho, tre, bang] = await Promise.all([
    dsChoLenDon(project.id, { trangThai: "cho", chiCua, nguoi }),
    dsChoLenDon(project.id, { trangThai: "tre", tuNgay, chiCua, nguoi, gioiHan: 100 }),
    bangChoLenDon(project.id, tuNgay, chiCua),
  ]);
  const tong = bang.reduce(
    (a, b) => ({ tong: a.tong + b.tong, le5: a.le5 + b.le5, tre: a.tre + b.tu5_30 + b.tren30, chua: a.chua + b.chua, boQua: a.boQua + b.boQua }),
    { tong: 0, le5: 0, tre: 0, chua: 0, boQua: 0 },
  );
  const coTinh = tong.tong - tong.boQua;
  const tiLe = coTinh > 0 ? Math.round((tong.le5 / coTinh) * 100) : null;
  const href = (p: { ngay?: string; nguoi?: string | null }) => {
    const q = new URLSearchParams();
    const n = p.ngay ?? String(ngay);
    if (n !== "7") q.set("ngay", n);
    const ng = p.nguoi === undefined ? sp.nguoi : p.nguoi;
    if (ng && quanLy) q.set("nguoi", ng);
    return `/cho-len-don${q.size ? `?${q}` : ""}`;
  };

  return (
    <div className="space-y-3">
      <AutoRefresh seconds={60} />
      <PageHeader
        icon={PackageX}
        title="Khách đã chốt — chưa lên đơn"
        description={`${project.name} · máy đọc tin chốt đơn trong hộp thư (sale gửi tin tóm tắt đơn, khách gửi SĐT / địa chỉ); quá ${PHUT_BAO_NGUOI} phút chưa có đơn là báo · tự làm mới mỗi phút`}
      />
      <div className="flex flex-wrap gap-1.5 text-xs">
        {KY.map((k) => (
          <Link
            key={k.k}
            href={href({ ngay: k.k })}
            className={cn(
              "rounded-md border px-2.5 py-1.5 font-medium pointer-coarse:min-h-11",
              String(ngay) === k.k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted/50",
            )}
          >
            {k.ten}
          </Link>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <StatTile icon={Clock} tone="red" label="Đang chờ lên đơn" value={dangCho.length.toLocaleString("vi-VN")} />
        <StatTile icon={CheckCircle2} label={`Lên đơn ≤ ${PHUT_BAO_NGUOI} phút`} value={tiLe == null ? "—" : `${tiLe}%`} sub={`${tong.le5}/${coTinh} lượt chốt`} />
        <StatTile icon={Timer} tone="amber" label={`Lên đơn chậm > ${PHUT_BAO_NGUOI} phút`} value={tong.tre.toLocaleString("vi-VN")} />
        <StatTile icon={PackageX} tone="red" label="Chốt mà chưa có đơn" value={tong.chua.toLocaleString("vi-VN")} sub="gồm cả đang chờ" />
      </div>

      <section className="space-y-2">
        <h2 className="font-heading text-sm font-semibold">Đang chờ lên đơn ({dangCho.length})</h2>
        {dangCho.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="Không có khách nào đang chờ lên đơn" description="Khách chốt trong chat sẽ hiện ở đây cho tới khi có đơn trên CRM." />
        ) : (
          <ul className="grid gap-2">
            {dangCho.map((h) => (
              <Dong key={h.id} h={h} cho />
            ))}
          </ul>
        )}
      </section>

      {bang.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-heading text-sm font-semibold">Theo người phụ trách · {KY.find((k) => k.k === String(ngay))?.ten}</h2>
          <div className="hc-panel overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-muted-foreground text-left text-xs">
                <tr>
                  <th className="p-2 font-medium">Người</th>
                  <th className="p-2 text-right font-medium">Lượt chốt</th>
                  <th className="p-2 text-right font-medium">≤ 5 phút</th>
                  <th className="p-2 text-right font-medium">5–30 phút</th>
                  <th className="p-2 text-right font-medium">&gt; 30 phút</th>
                  <th className="p-2 text-right font-medium">Chưa có đơn</th>
                  <th className="p-2 text-right font-medium">Không mua</th>
                  <th className="p-2 text-right font-medium">Trung vị</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {bang.map((b) => {
                  const khoa = b.uid != null ? String(b.uid) : b.ten === "Chưa rõ ai phụ trách" ? "chua" : null;
                  return (
                    <tr key={`${b.uid}-${b.ten}`} className="border-border/60 border-t">
                      <td className="p-2">
                        {quanLy && khoa ? (
                          <Link href={href({ nguoi: sp.nguoi === khoa ? null : khoa })} className={cn("text-primary hover:underline", sp.nguoi === khoa && "font-semibold")}>
                            {b.ten}
                          </Link>
                        ) : (
                          b.ten
                        )}
                      </td>
                      <td className="p-2 text-right">{b.tong}</td>
                      <td className="p-2 text-right text-emerald-600 dark:text-emerald-300">{b.le5}</td>
                      <td className={cn("p-2 text-right", b.tu5_30 > 0 && "text-amber-600 dark:text-amber-300")}>{b.tu5_30}</td>
                      <td className={cn("p-2 text-right", b.tren30 > 0 && "font-semibold text-rose-600 dark:text-rose-300")}>{b.tren30}</td>
                      <td className={cn("p-2 text-right", b.chua > 0 && "font-semibold text-rose-600 dark:text-rose-300")}>{b.chua}</td>
                      <td className="text-muted-foreground p-2 text-right">{b.boQua}</td>
                      <td className="p-2 text-right">{b.trungVi == null ? "—" : chuPhut(b.trungVi)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground text-xs">
            Người phụ trách = người gửi tin chốt từ CRM, không có thì người được giao hội thoại, rồi thẻ tên trên Pancake. Tên không có tài khoản CRM
            thì báo cho QL.
          </p>
        </section>
      )}

      {tre.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-heading text-sm font-semibold">Lượt lên đơn chậm / không có đơn ({tre.length})</h2>
          <ul className="grid gap-2">
            {tre.map((h) => (
              <Dong key={h.id} h={h} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Dong({ h, cho = false }: { h: DongChoLenDon; cho?: boolean }) {
  const link = `${h.kenh === "zalo_oa" ? "/zalo-oa" : "/hop-thu"}?c=${h.conversationId}`;
  const gio = new Date(h.tinLuc).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
  return (
    <li className="hc-panel flex flex-wrap items-start gap-x-3 gap-y-1 border p-3">
      <span
        className={cn(
          "rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums",
          cho
            ? h.phutCho >= 30
              ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
              : h.phutCho >= PHUT_BAO_NGUOI
                ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                : "bg-muted text-muted-foreground"
            : h.trangThai === "khong_len"
              ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
              : "bg-amber-500/15 text-amber-600 dark:text-amber-300",
        )}
      >
        {cho ? `chờ ${chuPhut(h.phutCho)}` : h.trangThai === "khong_len" ? "không có đơn" : `lên sau ${chuPhut(h.phutLen ?? 0)}`}
      </span>
      <Link href={link} className="text-primary font-medium hover:underline">
        {h.khach}
      </Link>
      {h.page && <span className="text-muted-foreground text-xs">{h.page}</span>}
      <span className="text-muted-foreground text-xs">
        {gio} · {NHAN_NGUON[h.nguon]}
      </span>
      <span className={cn("ml-auto text-xs", h.nguoiTen ? "text-muted-foreground" : "font-semibold text-rose-600 dark:text-rose-300")}>
        {h.nguoiTen ?? "Chưa rõ ai phụ trách"}
      </span>
      {h.tin && <p className="text-muted-foreground w-full truncate text-sm">“{h.tin}”</p>}
      {cho && (
        <div className="flex w-full flex-wrap gap-1.5">
          <Link href={link} className="bg-primary text-primary-foreground rounded-md px-2.5 py-1 text-xs font-semibold pointer-coarse:min-h-11">
            Mở hội thoại để lên đơn
          </Link>
          <NutKhongMua id={h.id} />
        </div>
      )}
    </li>
  );
}
