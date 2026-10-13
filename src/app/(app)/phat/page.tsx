import { CircleMinus, Coins, ShieldAlert, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { dsNguoiNhan } from "@/lib/thuong-db";
import { homNayVn, tienCuaDiem } from "@/lib/thuong";
import { diemThuongPhat, lichSuPhat, LOAI_LOI } from "@/lib/phat";
import { NHAN_VAI_TRO } from "@/lib/ho-so-sale";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { StatTile } from "@/components/stat-tile";
import { cn } from "@/lib/utils";
import { PhatClient, XoaPhatNut } from "./phat-client";

export const metadata = { title: "Phạt · HC CRM" };

/**
 * PHẠT (14/10/2026 — chủ: "tab Phạt trong phần vận hành để tôi có thể trừ điểm nhân sự nếu làm
 * công việc không tốt. Có phần ghi lý do"). Cùng điểm với Thưởng (100 điểm = 100.000₫). Admin trừ
 * điểm + xoá; QL xem cả đội; nhân viên xem các lần mình bị trừ + điểm còn lại. lib/phat.ts.
 */
export default async function PhatPage() {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale", "resale", "cskh", "sale_page"]);
  const { projects, project } = await getSelectedProject(user);
  if (projects.length === 0 || !project) return <NoProject coTheTao={user.role === "admin"} />;
  const homNay = homNayVn();
  const dauThang = new Date(`${homNay.slice(0, 7)}-01T00:00:00+07:00`);
  const quanLy = user.role === "admin" || user.role === "ql";
  const laAdmin = user.role === "admin";

  const [diem, lichSu, nguoi] = await Promise.all([
    diemThuongPhat(project.id, dauThang),
    lichSuPhat(project.id, quanLy ? { limit: 100 } : { userId: user.id, limit: 100 }),
    quanLy ? dsNguoiNhan(project.id) : Promise.resolve([]),
  ]);

  if (!quanLy) {
    const t = diem.get(user.id) ?? { thuongThang: 0, phatThang: 0, thuongTong: 0, phatTong: 0 };
    const conLai = t.thuongThang - t.phatThang;
    return (
      <div className="space-y-3">
        <PageHeader icon={ShieldAlert} title="Phạt" description={`${project.name} · các lần bị trừ điểm và lý do · 100 điểm = 100.000₫`} />
        <div className="hc-stagger grid grid-cols-3 gap-3">
          <StatTile icon={Coins} tone="green" label="Thưởng tháng này" count={t.thuongThang} sub={`= ${formatMoney(tienCuaDiem(t.thuongThang))}`} />
          <StatTile icon={CircleMinus} tone="red" label="Bị trừ tháng này" count={t.phatThang} sub={`= ${formatMoney(tienCuaDiem(t.phatThang))}`} />
          <StatTile icon={Wallet} tone="primary" accent label="Điểm còn lại tháng này" count={conLai} sub={`= ${formatMoney(tienCuaDiem(conLai))}`} />
        </div>
        <BangPhat ds={lichSu} hienTen={false} xoaDuoc={false} projectId={project.id} />
      </div>
    );
  }

  const tongPhatThang = [...diem.values()].reduce((s, d) => s + d.phatThang, 0);
  const dong = nguoi
    .map((u) => ({ u, d: diem.get(u.id) ?? { thuongThang: 0, phatThang: 0, thuongTong: 0, phatTong: 0 } }))
    .sort((a, b) => b.d.phatThang - a.d.phatThang || a.u.ten.localeCompare(b.u.ten));

  return (
    <div className="space-y-3">
      <PageHeader
        icon={ShieldAlert}
        title="Phạt"
        description={`${project.name} · trừ điểm khi làm việc chưa tốt, có ghi lý do · 100 điểm = 100.000₫${laAdmin ? "" : " · chỉ admin trừ điểm"}`}
      />
      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile icon={CircleMinus} tone="red" accent label="Điểm đã trừ tháng này" count={tongPhatThang} sub={`= ${formatMoney(tienCuaDiem(tongPhatThang))}`} />
        <StatTile icon={ShieldAlert} label="Số lần trừ (gần đây)" count={lichSu.length} sub="100 lần gần nhất" />
      </div>

      {laAdmin && (
        <PhatClient
          projectId={project.id}
          nguoi={nguoi.filter((u) => u.active).map((u) => ({ id: u.id, ten: u.ten, vaiTro: NHAN_VAI_TRO[u.role] ?? u.role }))}
          loaiLoi={[...LOAI_LOI]}
        />
      )}

      <section className="hc-panel overflow-x-auto">
        <h2 className="font-heading border-b px-3 py-2 text-sm">Điểm từng người · tháng này</h2>
        <table className="w-full text-sm">
          <thead className="text-muted-foreground text-xs">
            <tr className="border-b text-left">
              <th className="px-3 py-1.5 font-medium">Nhân sự</th>
              <th className="px-3 py-1.5 text-right font-medium">Thưởng</th>
              <th className="px-3 py-1.5 text-right font-medium">Bị trừ</th>
              <th className="px-3 py-1.5 text-right font-medium">Còn lại</th>
              <th className="px-3 py-1.5 text-right font-medium">≈ tiền</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {dong.map(({ u, d }) => {
              const con = d.thuongThang - d.phatThang;
              return (
                <tr key={u.id} className={cn("border-b last:border-0", !u.active && "opacity-50")}>
                  <td className="px-3 py-1.5">
                    {u.ten} <span className="text-muted-foreground text-xs">· {NHAN_VAI_TRO[u.role] ?? u.role}</span>
                  </td>
                  <td className="px-3 py-1.5 text-right text-emerald-600">{d.thuongThang ? `+${d.thuongThang.toLocaleString("vi-VN")}` : "—"}</td>
                  <td className="px-3 py-1.5 text-right text-rose-600">{d.phatThang ? `−${d.phatThang.toLocaleString("vi-VN")}` : "—"}</td>
                  <td className={cn("px-3 py-1.5 text-right font-semibold", con < 0 && "text-rose-600")}>{con.toLocaleString("vi-VN")}</td>
                  <td className="px-3 py-1.5 text-right">{formatMoney(tienCuaDiem(con))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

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
        <CircleMinus className="size-4" aria-hidden /> Các lần trừ điểm
      </h2>
      {ds.length === 0 ? (
        <p className="text-muted-foreground p-3 text-sm">Chưa có lần trừ điểm nào.</p>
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
