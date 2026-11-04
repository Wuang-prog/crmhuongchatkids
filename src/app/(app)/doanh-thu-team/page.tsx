import { and, asc, eq } from "drizzle-orm";
import { BadgeDollarSign, Boxes, Gauge, MessagesSquare, PackageCheck, Percent, Target, UsersRound } from "lucide-react";
import { db } from "@/db";
import { mucTieuCaNhan, projectMembers, users } from "@/db/schema";
import { ROLE_LABEL } from "@/lib/format";
import { VAI_TRO_VAN_PHONG } from "@/lib/vai-tro";
import { requireUser } from "@/lib/auth";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { docKy, homNayVn } from "@/lib/ky-loc";
import { baoCaoTeam, type SoTeam } from "@/lib/doanh-thu-team";
import { formatMoney, formatMoneyCompact } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { NoProject } from "@/components/no-project";
import { EmptyState } from "@/components/empty-state";
import { KyLocForm } from "@/components/ky-loc-form";
import { pct, TheSo, ThanhDat } from "@/components/sale-page-ui";
import { cn } from "@/lib/utils";
import { QuanLyTeam } from "./quan-ly-team";

export const metadata = { title: "Doanh thu team · Hương Chất Kids - CRM" };

/**
 * DOANH THU TEAM (01/10/2026). Sale page: tổng doanh thu team MÌNH + từng người trong
 * team. Admin / QL: mọi team — doanh số tổng từng team, doanh số + hiệu suất từng người,
 * so sánh các team (doanh số, số lượng sản phẩm bán). Admin có công cụ chia team + đặt
 * mục tiêu. Số cùng nguồn tab Sale & CSKH (lib/doanh-thu-team.ts).
 */
export default async function DoanhThuTeamPage({
  searchParams,
}: {
  searchParams: Promise<{ ky?: string; v?: string }>;
}) {
  const user = await requireUser();
  requireRolePage(user, ["admin", "ql", "sale_page"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;
  const sp = await searchParams;
  const ky = docKy(sp.ky, sp.v);
  const quanLy = user.role === "admin" || user.role === "ql";

  const bc = await baoCaoTeam(project.id, ky, user);

  if (!quanLy) {
    // Sale page chỉ thấy TEAM CỦA MÌNH.
    const toi = bc.nguoi.find((n) => n.userId === user.id);
    const team = toi?.teamId != null ? bc.teams.find((t) => t.id === toi.teamId) : null;
    return (
      <div className="space-y-3">
        <PageHeader icon={UsersRound} title="Doanh thu team" description={`${project.name} · ${team?.ten ?? "chưa có team"} · ${ky.nhan}`} />
        <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />
        {team ? (
          <KhoiTeam t={team} noiBat={toi?.id} />
        ) : (
          <EmptyState
            icon={UsersRound}
            title="Bạn chưa thuộc team nào"
            description={toi ? "Nhờ admin xếp bạn vào team ở trang Doanh thu team." : "Tài khoản chưa được nối vào bảng nhân sự (Sale & CSKH) — nhờ quản lý nối rồi xếp team."}
          />
        )}
      </div>
    );
  }

  const thangQl = ky.kieu === "nam" ? homNayVn().slice(0, 7) : ky.giaTri.slice(0, 7);
  const mtThang =
    user.role === "admin"
      ? await db
          .select({ nhanSuId: mucTieuCaNhan.nhanSuId, doanhThu: mucTieuCaNhan.doanhThu })
          .from(mucTieuCaNhan)
          .where(and(eq(mucTieuCaNhan.projectId, project.id), eq(mucTieuCaNhan.thang, thangQl)))
      : [];
  const mtMap = new Map(mtThang.map((x) => [x.nhanSuId, x.doanhThu]));
  // DANH SÁCH CHIA TEAM = TÀI KHOẢN NGƯỜI DÙNG của job (01/10/2026 — chủ). Trừ văn phòng
  // (kế toán/kho/marketing). Dòng nhân sự nối tài khoản (nếu có) cho team + mục tiêu hiện tại.
  const taiKhoan =
    user.role === "admin"
      ? await db
          .select({ id: users.id, ten: users.displayName, role: projectMembers.role })
          .from(projectMembers)
          .innerJoin(users, eq(users.id, projectMembers.userId))
          .where(and(eq(projectMembers.projectId, project.id), eq(users.active, true)))
          .orderBy(asc(users.displayName))
      : [];
  const vp = new Set<string>(VAI_TRO_VAN_PHONG);
  const dongTheoUser = new Map(bc.nguoi.filter((n) => n.userId != null).map((n) => [n.userId!, n]));
  const tatCa = [...bc.teams, ...(bc.chuaVaoNhom ? [bc.chuaVaoNhom] : [])];
  const tongDaGan = bc.teams.reduce((t, x) => t + x.doanhThu, 0);

  return (
    <div className="space-y-3">
      <PageHeader icon={UsersRound} title="Doanh thu team" description={`${project.name} · ${bc.teams.length} team · ${ky.nhan}`} />
      <KyLocForm kieu={ky.kieu} giaTri={ky.giaTri} />

      {user.role === "admin" && (
        <QuanLyTeam
          projectId={project.id}
          teams={bc.teams.map((t) => ({ id: t.id!, ten: t.ten }))}
          thang={thangQl}
          nguoi={taiKhoan
            .filter((u) => !vp.has(u.role))
            .map((u) => {
              const d = dongTheoUser.get(u.id);
              return {
                id: u.id,
                ten: u.ten,
                vaiTro: ROLE_LABEL[u.role] ?? u.role,
                teamId: d?.teamId ?? null,
                mucTieu: d ? (mtMap.get(d.id) ?? null) : null,
                daNoi: !!d,
              };
            })}
        />
      )}

      <div className="grid gap-2 sm:grid-cols-3">
        <TheSo nhan="Doanh thu cả job" Icon={BadgeDollarSign} giaTri={formatMoney(bc.tongJob.doanhThu)} phu={`${bc.tongJob.soDon.toLocaleString("vi-VN")} đơn lên, trừ huỷ / hoàn / thất bại`} />
        <TheSo nhan="Của các team" Icon={UsersRound} giaTri={formatMoney(tongDaGan)} phu={pct(bc.tongJob.doanhThu ? (tongDaGan / bc.tongJob.doanhThu) * 100 : null) + " doanh thu job"} />
        <TheSo
          nhan="Chưa vào nhóm / chưa gán người"
          Icon={Gauge}
          giaTri={formatMoney(bc.tongJob.doanhThu - tongDaGan)}
          phu="người chưa xếp team + đơn chưa biết của ai"
        />
      </div>

      {bc.teams.length > 0 && <SoSanh teams={tatCa} />}

      {tatCa.length === 0 ? (
        <EmptyState icon={UsersRound} title="Chưa có ai trong bảng nhân sự" description="Khai nhân sự ở trang Sale & CSKH trước." />
      ) : (
        tatCa.map((t) => <KhoiTeam key={t.id ?? "le"} t={t} />)
      )}
    </div>
  );
}

/** So sánh các team: doanh số + số lượng sản phẩm, thanh ngang theo team lớn nhất. */
function SoSanh({ teams }: { teams: SoTeam[] }) {
  const maxDt = Math.max(1, ...teams.map((t) => t.doanhThu));
  const maxSl = Math.max(1, ...teams.map((t) => t.soLuongSp));
  const MAU = ["bg-sky-500", "bg-violet-500", "bg-emerald-500", "bg-amber-500", "bg-rose-500", "bg-cyan-500", "bg-fuchsia-500", "bg-lime-500"];
  const mau = (i: number, t: SoTeam) => (t.id == null ? "bg-slate-400" : MAU[i % MAU.length]);
  return (
    <section className="hc-panel grid gap-4 p-3 md:grid-cols-2">
      {(
        [
          ["Doanh số", (t: SoTeam) => t.doanhThu, maxDt, (t: SoTeam) => formatMoneyCompact(t.doanhThu)],
          ["Số lượng sản phẩm bán", (t: SoTeam) => t.soLuongSp, maxSl, (t: SoTeam) => t.soLuongSp.toLocaleString("vi-VN")],
        ] as const
      ).map(([tieuDe, lay, max, hien]) => (
        <div key={tieuDe} className="space-y-2">
          <h2 className="font-heading text-sm">So sánh team · {tieuDe}</h2>
          <ul className="space-y-1.5">
            {[...teams]
              .sort((a, b) => lay(b) - lay(a))
              .map((t) => (
                <li key={t.id ?? "le"} className="grid grid-cols-[7rem_minmax(0,1fr)_5.5rem] items-center gap-2 text-sm">
                  <span className="truncate font-medium">{t.ten}</span>
                  <span className="bg-muted h-3 overflow-hidden rounded-full">
                    <span className={cn("block h-full rounded-full", mau(teams.indexOf(t), t))} style={{ width: `${(lay(t) / max) * 100}%` }} />
                  </span>
                  <span className="text-right tabular-nums">{hien(t)}</span>
                </li>
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function KhoiTeam({ t, noiBat }: { t: SoTeam; noiBat?: number }) {
  return (
    <section className="hc-panel overflow-hidden">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2 border-b p-3">
        <h2 className="font-heading text-lg">{t.ten}</h2>
        <Chi Icon={BadgeDollarSign} nhan="Doanh số" v={formatMoney(t.doanhThu)} dam />
        <Chi Icon={Target} nhan="Mục tiêu" v={t.mucTieu != null ? formatMoney(t.mucTieu) : "—"} />
        <div className="min-w-28">
          <Chi Icon={Gauge} nhan="Đạt" v={pct(t.dat)} />
          <ThanhDat dat={t.dat} className="mt-1" />
        </div>
        <Chi Icon={PackageCheck} nhan="Đơn" v={t.soDon.toLocaleString("vi-VN")} />
        <Chi Icon={MessagesSquare} nhan="Tin nhắn" v={t.tinNhan.toLocaleString("vi-VN")} />
        <Chi Icon={Percent} nhan="Hiệu suất" v={pct(t.hieuSuat)} />
        <Chi Icon={Boxes} nhan="SL sản phẩm" v={t.soLuongSp.toLocaleString("vi-VN")} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-muted-foreground border-b text-left text-xs">
            <tr>
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">Người</th>
              <th className="px-3 py-2 text-right font-medium">Doanh số</th>
              <th className="px-3 py-2 text-right font-medium">Mục tiêu</th>
              <th className="px-3 py-2 font-medium">Đạt</th>
              <th className="px-3 py-2 text-right font-medium">Đơn</th>
              <th className="px-3 py-2 text-right font-medium">Tin nhắn</th>
              <th className="px-3 py-2 text-right font-medium">Hiệu suất</th>
              <th className="px-3 py-2 text-right font-medium">SL SP</th>
            </tr>
          </thead>
          <tbody>
            {t.thanhVien.map((n, i) => (
              <tr key={n.id} className={cn("border-border/60 border-b last:border-0", n.id === noiBat && "bg-primary/5 font-semibold")}>
                <td className="text-muted-foreground px-3 py-1.5 tabular-nums">{i + 1}</td>
                <td className="px-3 py-1.5">
                  {n.ten}
                  {n.id === noiBat && <span className="text-primary ml-1 text-xs">(bạn)</span>}
                  {!n.dangLam && <span className="text-muted-foreground ml-1 text-xs">(đã nghỉ)</span>}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">{formatMoney(n.doanhThu)}</td>
                <td className="text-muted-foreground px-3 py-1.5 text-right tabular-nums">{n.mucTieu != null ? formatMoneyCompact(n.mucTieu) : "—"}</td>
                <td className="w-28 px-3 py-1.5">
                  <span className="text-xs tabular-nums">{pct(n.dat)}</span>
                  <ThanhDat dat={n.dat} />
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">{n.soDon}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{n.tinNhan}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{pct(n.hieuSuat)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{n.soLuongSp}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Chi({ Icon, nhan, v, dam }: { Icon: React.ComponentType<{ className?: string }>; nhan: string; v: string; dam?: boolean }) {
  return (
    <div>
      <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
        <Icon className="size-3.5" /> {nhan}
      </span>
      <span className={cn("tabular-nums", dam ? "text-lg font-bold text-emerald-600 dark:text-emerald-400" : "font-semibold")}>{v}</span>
    </div>
  );
}
