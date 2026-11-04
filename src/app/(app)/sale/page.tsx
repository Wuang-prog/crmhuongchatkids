import {
  CalendarDays,
  HeartHandshake,
  MessagesSquare,
  Percent,
  ShoppingBag,
  UsersRound,
  Wallet,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getProjectTeam, getSelectedProject, requireRolePage } from "@/lib/scope";
import { formatMoney, resolvePeriod } from "@/lib/format";
import { docNhanSuBanHang, soLieuBanHang, MOC_DU_TIN_NHAN } from "@/lib/so-lieu-ban-hang";
import { phanTram } from "@/lib/nhan-su-ban-hang";
import { PageHeader } from "@/components/page-header";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { NoProject } from "@/components/no-project";
import { NhanSuEditor } from "./nhan-su-editor";

export const metadata = { title: "Sale & CSKH · Hương Chất Kids - CRM" };

type SP = { period?: string; from?: string; to?: string };

const tien = (n: number) => (n > 0 ? formatMoney(n) : "—");
const pt = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("vi-VN")}%`);

/**
 * SALE & CSKH (25/09/2026 — chủ: "tag riêng Sale"). Hai đội, hai bảng, một bộ lọc kỳ:
 *   CSKH — nhận bao nhiêu số (khách giao chăm) · mỗi ngày · đã chăm bao nhiêu · doanh thu
 *   Sale — mess nhận (hội thoại mang thẻ tên) · số đơn · doanh thu
 * Cách tính + lý do ở lib/so-lieu-ban-hang.ts. Ai là ai: bảng nhân sự cuối trang.
 */
export default async function SaleCskhPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  // Doanh thu / đơn TOÀN JOB — chỉ admin hệ thống (28/09/2026, lib/pham-vi-don.ts).
  requireRolePage(user, ["admin", "ql"]);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period ?? "month", sp.from, sp.to);
  const [so, dsNhanSu, team] = await Promise.all([
    soLieuBanHang(project.id, from, to, user),
    docNhanSuBanHang(project.id),
    getProjectTeam(project.id),
  ]);

  const tCskh = so.cskh.reduce(
    (t, r) => ({
      nhan: t.nhan + r.nhan,
      daCham: t.daCham + r.daCham,
      soDon: t.soDon + r.soDon,
      doanhThu: t.doanhThu + r.doanhThu,
    }),
    { nhan: 0, daCham: 0, soDon: 0, doanhThu: 0 },
  );
  const tSale = so.sale.reduce(
    (t, r) => ({ mess: t.mess + r.messNhan, soDon: t.soDon + r.soDon, doanhThu: t.doanhThu + r.doanhThu }),
    { mess: 0, soDon: 0, doanhThu: 0 },
  );
  const chuaNoiDon =
    so.tongDon.soDon - tCskh.soDon - tSale.soDon;
  const chuaNoiTien = so.tongDon.doanhThu - tCskh.doanhThu - tSale.doanhThu;
  // Cột "theo ngày": chỉ người CÓ nhận trong kỳ, kẻo bảng rộng toàn số 0.
  const cotNgay = so.cskh.filter((r) => r.nhan > 0);

  return (
    <div className="space-y-3 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={UsersRound}
        title="Sale & CSKH"
        description={`${project.name} · ${label} · ${so.soNgay} ngày`}
        actions={<PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />}
      />

      <div className="hc-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={Wallet}
          tone="green"
          accent
          label="Doanh thu Sale"
          count={tSale.doanhThu}
          countFormat={tSale.doanhThu >= 100_000_000 ? "moneyCompact" : "money"}
          sub={`${tSale.soDon} đơn · ${so.sale.length} người`}
        />
        <StatTile
          icon={HeartHandshake}
          tone="primary"
          label="Doanh thu CSKH"
          count={tCskh.doanhThu}
          countFormat={tCskh.doanhThu >= 100_000_000 ? "moneyCompact" : "money"}
          sub={`${tCskh.soDon} đơn · ${so.cskh.length} người`}
        />
        <StatTile
          icon={MessagesSquare}
          label="Mess nhận (Sale)"
          count={tSale.mess}
          sub={`${pt(phanTram(tSale.soDon, tSale.mess))} ra đơn`}
        />
        <StatTile
          icon={Percent}
          tone={(phanTram(tCskh.daCham, tCskh.nhan) ?? 0) >= 80 ? "green" : "amber"}
          label="Số nhận chăm (CSKH)"
          count={tCskh.nhan}
          sub={`đã chăm ${tCskh.daCham} · ${pt(phanTram(tCskh.daCham, tCskh.nhan))}`}
        />
      </div>

      {/* ── CSKH ───────────────────────────────────────────────────────────────── */}
      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 flex items-center gap-1.5 text-sm">
          <HeartHandshake className="size-4" aria-hidden />
          CSKH — nhận số, chăm, doanh thu
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-border border-b text-left">
                <th className="py-1.5 pr-2 font-medium">Nhân viên</th>
                <th className="py-1.5 pr-2 text-right font-medium">Nhận số</th>
                <th className="py-1.5 pr-2 text-right font-medium">TB / ngày</th>
                <th className="py-1.5 pr-2 text-right font-medium">Đã chăm</th>
                <th className="py-1.5 pr-2 text-right font-medium">Chưa chăm</th>
                <th className="py-1.5 pr-2 text-right font-medium">Số đơn</th>
                <th className="py-1.5 text-right font-medium">Doanh thu</th>
              </tr>
            </thead>
            <tbody>
              {so.cskh.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-muted-foreground py-6 text-center">
                    Chưa có ai trong nhóm CSKH — thêm ở bảng nhân sự cuối trang.
                  </td>
                </tr>
              )}
              {so.cskh.map((r) => (
                <tr key={r.id} className="border-border/60 border-b last:border-b-0">
                  <td className="py-1.5 pr-2 font-medium">
                    {r.ten}
                    {!r.dangLam && <span className="text-muted-foreground ml-1 text-xs">· đã nghỉ</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{r.nhan}</td>
                  <td className="text-muted-foreground py-1.5 pr-2 text-right tabular-nums">
                    {r.nhan > 0 ? r.nhanMoiNgay.toLocaleString("vi-VN") : "—"}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {r.daCham}
                    {r.tiLeCham !== null && (
                      <span className="text-muted-foreground ml-1 text-xs">({pt(r.tiLeCham)})</span>
                    )}
                  </td>
                  <td
                    className={`py-1.5 pr-2 text-right tabular-nums ${r.nhan - r.daCham > 0 ? "text-accent-warm font-semibold" : "text-muted-foreground"}`}
                  >
                    {r.nhan - r.daCham}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{r.soDon}</td>
                  <td className="py-1.5 text-right font-semibold tabular-nums">{tien(r.doanhThu)}</td>
                </tr>
              ))}
            </tbody>
            {so.cskh.length > 0 && (
              <tfoot>
                <tr className="border-border border-t font-semibold">
                  <td className="py-1.5 pr-2">Tổng</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{tCskh.nhan}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {(Math.round((tCskh.nhan / so.soNgay) * 10) / 10).toLocaleString("vi-VN")}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{tCskh.daCham}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{tCskh.nhan - tCskh.daCham}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{tCskh.soDon}</td>
                  <td className="py-1.5 text-right tabular-nums">{tien(tCskh.doanhThu)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {so.theoNgay.length > 0 && (
          <details className="mt-3" open={so.theoNgay.length <= 10}>
            <summary className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
              <CalendarDays className="size-3.5" aria-hidden />
              Nhận số theo từng ngày ({so.theoNgay.length} ngày có giao)
            </summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground">
                  <tr className="border-border border-b text-left">
                    <th className="py-1 pr-2 font-medium">Ngày</th>
                    {cotNgay.map((c) => (
                      <th key={c.id} className="py-1 pr-2 text-right font-medium whitespace-nowrap">
                        {c.ten}
                      </th>
                    ))}
                    <th className="py-1 text-right font-medium">Tổng</th>
                  </tr>
                </thead>
                <tbody>
                  {so.theoNgay.map((d) => (
                    <tr key={d.ngay} className="border-border/50 border-b last:border-b-0">
                      <td className="py-1 pr-2 whitespace-nowrap tabular-nums">
                        {d.ngay.slice(8, 10)}/{d.ngay.slice(5, 7)}
                      </td>
                      {cotNgay.map((c) => (
                        <td key={c.id} className="py-1 pr-2 text-right tabular-nums">
                          {d.theoNguoi[c.id] ?? <span className="text-muted-foreground/50">·</span>}
                        </td>
                      ))}
                      <td className="py-1 text-right font-semibold tabular-nums">{d.tong}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>

      {/* ── SALE ───────────────────────────────────────────────────────────────── */}
      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 flex items-center gap-1.5 text-sm">
          <ShoppingBag className="size-4" aria-hidden />
          Sale — mess nhận, đơn, doanh thu
        </h2>
        {so.thieuTinNhan && (
          <p className="border-accent-warm/35 bg-accent-warm/[0.07] text-accent-warm mb-2 rounded-lg border px-2.5 py-1.5 text-xs">
            Kỳ này bắt đầu trước {MOC_DU_TIN_NHAN.split("-").reverse().join("/")} — ngày hộp thư
            bắt đầu lưu đủ tin nhắn trong CRM — nên <b>số mess nhận trước mốc đó bị thiếu</b>.
            Số đơn và doanh thu vẫn đủ.
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr className="border-border border-b text-left">
                <th className="py-1.5 pr-2 font-medium">Nhân viên</th>
                <th className="py-1.5 pr-2 text-right font-medium">Mess nhận</th>
                <th className="py-1.5 pr-2 text-right font-medium">Số đơn</th>
                <th className="py-1.5 pr-2 text-right font-medium">% đơn / mess</th>
                <th className="py-1.5 text-right font-medium">Doanh thu</th>
              </tr>
            </thead>
            <tbody>
              {so.sale.length === 0 && (
                <tr>
                  <td colSpan={5} className="text-muted-foreground py-6 text-center">
                    Chưa có ai trong nhóm Sale — thêm ở bảng nhân sự cuối trang.
                  </td>
                </tr>
              )}
              {so.sale.map((r) => (
                <tr key={r.id} className="border-border/60 border-b last:border-b-0">
                  <td className="py-1.5 pr-2 font-medium">
                    {r.ten}
                    {!r.dangLam && <span className="text-muted-foreground ml-1 text-xs">· đã nghỉ</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{r.messNhan}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{r.soDon}</td>
                  <td className="text-muted-foreground py-1.5 pr-2 text-right tabular-nums">
                    {pt(r.hieuSuat)}
                  </td>
                  <td className="py-1.5 text-right font-semibold tabular-nums">{tien(r.doanhThu)}</td>
                </tr>
              ))}
            </tbody>
            {so.sale.length > 0 && (
              <tfoot>
                <tr className="border-border border-t font-semibold">
                  <td className="py-1.5 pr-2">Tổng</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{tSale.mess}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{tSale.soDon}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {pt(phanTram(tSale.soDon, tSale.mess))}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{tien(tSale.doanhThu)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* ── Đối chiếu: không để tiền nào biến mất khỏi mắt ─────────────────────── */}
      <section className="hc-panel text-muted-foreground space-y-1.5 p-3 text-xs leading-relaxed">
        <p>
          <b className="text-foreground">Tổng mọi đơn Nhanh trong kỳ:</b> {so.tongDon.soDon} đơn ·{" "}
          {formatMoney(so.tongDon.doanhThu)} — Sale {tSale.soDon} đơn · CSKH {tCskh.soDon} đơn
          {chuaNoiDon > 0 && (
            <>
              {" "}
              · <b className="text-accent-warm">chưa gán cho ai {chuaNoiDon} đơn ({formatMoney(chuaNoiTien)})</b>{" "}
              — xem mục &quot;Chưa nối&quot; ở bảng nhân sự.
            </>
          )}
        </p>
        <p>
          <b>Doanh thu</b> = tiền hàng các đơn Nhanh lên trong kỳ (sau chiết khấu, không gồm phí
          ship), trừ đơn huỷ/hoàn. Đơn lên từ CRM tính cho người bấm; đơn lên thẳng trên Nhanh
          tính theo tên nhân viên Nhanh. <b>Cùng cách tính với &quot;Doanh thu tháng&quot; ở
          Dashboard</b> (tổng mọi đơn, kể cả đơn chưa gán cho ai).
        </p>
        <p>
          <b>Nhận số</b> = khách được giao chăm trong kỳ. <b>Đã chăm</b> = trong số đó, khách đã có
          ít nhất một hoạt động (gọi, ghi chăm sóc, ghi chú, lên đơn) của CHÍNH người được giao —
          tính tới hiện tại. <b>TB/ngày</b> chia cho {so.soNgay} ngày của kỳ (tính tới hôm nay).{" "}
          <b>Mess nhận</b> = hội thoại mang thẻ tên người đó mà khách có nhắn trong kỳ (cả khách cũ
          quay lại).
        </p>
      </section>

      <NhanSuEditor
        projectId={project.id}
        ds={dsNhanSu}
        taiKhoan={team.map((u) => ({ id: u.id, ten: u.displayName }))}
        chuaNoi={so.chuaNoi}
        trung={so.trung}
      />
    </div>
  );
}
