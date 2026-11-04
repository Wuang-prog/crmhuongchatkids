import { CircleMinus, Coins, ShieldAlert, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dsNguoiNhan } from "@/lib/thuong-db";
import { homNayVn, tienCuaDiem } from "@/lib/thuong";
import { lichSuPhat, LOAI_LOI, thangHopLe, tongKetThang } from "@/lib/phat";
import { TongKetThuongPhat } from "@/components/tong-ket-thuong-phat";
import { NHAN_VAI_TRO } from "@/lib/ho-so-sale";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { StatTile } from "@/components/stat-tile";
import { PhatClient, XoaPhatNut } from "./phat-client";

export const metadata = { title: "Phạt · Hương Chất Kids - CRM" };

/**
 * PHẠT (14/10/2026 — chủ: "tab Phạt trong phần vận hành để tôi có thể trừ điểm nhân sự nếu làm
 * công việc không tốt. Có phần ghi lý do"). Cùng điểm với Thưởng (100 điểm = 100.000₫). Admin trừ
 * điểm + xoá; QL xem cả đội; nhân viên xem các lần mình bị trừ + điểm còn lại. lib/phat.ts.
 */
export default async function PhatPage({ searchParams }: { searchParams: Promise<{ thang?: string }> }) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale", "resale", "cskh", "sale_page"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const homNay = homNayVn();
  const thangNay = homNay.slice(0, 7);
  const thang = thangHopLe((await searchParams).thang, thangNay);
  const nhanThang = thang === thangNay ? "tháng này" : `tháng ${thang.slice(5)}/${thang.slice(0, 4)}`;
  const quanLy = user.role === "admin" || user.role === "ql";
  const laAdmin = user.role === "admin";

  const [tk, lichSu, nguoi] = await Promise.all([
    tongKetThang(project.id, thang, quanLy ? undefined : user.id),
    lichSuPhat(project.id, quanLy ? { limit: 500, thang } : { userId: user.id, limit: 500, thang }),
    quanLy ? dsNguoiNhan(project.id) : Promise.resolve([]),
  ]);

  if (!quanLy) {
    const t = tk.theoNguoi.get(user.id) ?? { thuong: 0, phat: 0, soThuong: 0, soPhat: 0 };
    const conLai = t.thuong - t.phat;
    return (
      <div className="space-y-3">
        <PageHeader icon={ShieldAlert} title="Phạt" description={`${project.name} · các lần bị trừ điểm và lý do · 100 điểm = 100.000₫`} />
        <div className="hc-stagger grid grid-cols-3 gap-3">
          <StatTile icon={Coins} tone="green" label={`Thưởng ${nhanThang}`} count={t.thuong} sub={`= ${formatMoney(tienCuaDiem(t.thuong))}`} />
          <StatTile icon={CircleMinus} tone="red" label={`Bị trừ ${nhanThang}`} count={t.phat} sub={`= ${formatMoney(tienCuaDiem(t.phat))}`} />
          <StatTile icon={Wallet} tone="primary" accent label={`Điểm còn lại ${nhanThang}`} count={conLai} sub={`= ${formatMoney(tienCuaDiem(conLai))}`} />
        </div>
        <TongKetThuongPhat
          thang={thang}
          thangNay={thangNay}
          duongDan="/phat"
          nguoi={[{ id: user.id, ten: "Của tôi", vaiTro: "", active: true }]}
          theoNguoi={tk.theoNguoi}
          khoan={tk.khoan}
          hienTen={false}
        />
      </div>
    );
  }

  const tongPhatThang = [...tk.theoNguoi.values()].reduce((s, d) => s + d.phat, 0);
  const soLanPhat = [...tk.theoNguoi.values()].reduce((s, d) => s + d.soPhat, 0);

  return (
    <div className="space-y-3">
      <PageHeader
        icon={ShieldAlert}
        title="Phạt"
        description={`${project.name} · trừ điểm khi làm việc chưa tốt, có ghi lý do · 100 điểm = 100.000₫${laAdmin ? "" : " · chỉ admin trừ điểm"}`}
      />
      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile icon={CircleMinus} tone="red" accent label={`Điểm đã trừ ${nhanThang}`} count={tongPhatThang} sub={`= ${formatMoney(tienCuaDiem(tongPhatThang))}`} />
        <StatTile icon={ShieldAlert} label={`Số lần trừ ${nhanThang}`} count={soLanPhat} sub={`${[...tk.theoNguoi.values()].filter((d) => d.soPhat > 0).length} người bị trừ`} />
      </div>

      {laAdmin && (
        <PhatClient
          projectId={project.id}
          nguoi={nguoi.filter((u) => u.active).map((u) => ({ id: u.id, ten: u.ten, vaiTro: NHAN_VAI_TRO[u.role] ?? u.role }))}
          loaiLoi={[...LOAI_LOI]}
        />
      )}

      <TongKetThuongPhat
        thang={thang}
        thangNay={thangNay}
        duongDan="/phat"
        nguoi={nguoi.map((u) => ({ id: u.id, ten: u.ten, vaiTro: NHAN_VAI_TRO[u.role] ?? u.role, active: u.active }))}
        theoNguoi={tk.theoNguoi}
        khoan={tk.khoan}
      />

      <BangPhat ds={lichSu} hienTen xoaDuoc={laAdmin} projectId={project.id} />
    </div>
  );
}

function BangPhat({
  ds,
  hienTen,
  xoaDuoc,
  projectId,
}: {
  ds: Awaited<ReturnType<typeof lichSuPhat>>;
  hienTen: boolean;
  xoaDuoc: boolean;
  projectId: number;
}) {
  return (
    <section className="hc-panel overflow-hidden">
      <h2 className="font-heading flex items-center gap-1.5 border-b px-3 py-2 text-sm">
        <CircleMinus className="size-4" aria-hidden /> Các lần trừ điểm trong tháng
      </h2>
      {ds.length === 0 ? (
        <p className="text-muted-foreground p-3 text-sm">Tháng này chưa có lần trừ điểm nào.</p>
      ) : (
        <ul className="divide-y">
          {ds.map((x) => (
            <li key={x.id} className="flex items-start gap-3 px-3 py-2 text-sm">
              <span className="w-20 shrink-0 font-semibold text-rose-600 tabular-nums">−{x.diem.toLocaleString("vi-VN")}</span>
              <div className="min-w-0 flex-1">
                <p>
                  {hienTen && <b>{x.ten} · </b>}
                  {x.loai && <span className="mr-1 rounded bg-rose-500/10 px-1.5 py-0.5 text-xs text-rose-700 dark:text-rose-300">{x.loai}</span>}
                  {x.lyDo}
                </p>
                <p className="text-muted-foreground text-xs">
                  {formatDateTime(x.luc)} · {x.nguoiPhat} · = {formatMoney(tienCuaDiem(x.diem))}
                </p>
              </div>
              {xoaDuoc && <XoaPhatNut projectId={projectId} id={x.id} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
