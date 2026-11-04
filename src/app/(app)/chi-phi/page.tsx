import { Building2, Megaphone, Receipt, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { suaGiaVon, xemGiaVon } from "@/lib/quyen-tai-chinh";
import { laChiPhiPr } from "@/lib/tai-chinh";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { formatMoney, resolvePeriod, vnDateString } from "@/lib/format";
import {
  docGiaVonPhanTram,
  docSoChiPhi,
  kyThanhNgay,
  tongChiPhiKy,
} from "@/lib/chi-phi";
import { LOAI_CHI_PHI, PAGE_CHI_PHI, tinhTaiChinh } from "@/lib/tai-chinh";
import { PageHeader } from "@/components/page-header";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { NoProject } from "@/components/no-project";
import { ChiPhiForm, GiaVonForm, NutXoaChiPhi } from "./chi-phi-client";
import { laVanPhong } from "@/lib/vai-tro";
import { cn } from "@/lib/utils";

export const metadata = { title: "Marketing · chi phí · Hương Chất Kids - CRM" };

type SP = { period?: string; from?: string; to?: string };

const ngayVn = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

/**
 * MARKETING · CHI PHÍ (25/09/2026 — chủ: "lọc được theo ngày tháng năm, nhập chi phí ads,
 * KOL, mua đồ văn phòng phẩm, tiền nhà, tiền điện nước"). Sổ theo JOB; ads Meta tự lấy
 * từ tài khoản quảng cáo đã nối (chủ chọn), nhập tay chỉ để cộng thêm. % giá vốn khai ở
 * đây để Dashboard ra "lợi nhuận tạm tính" không cao ảo.
 */
export default async function ChiPhiPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  // + Kế toán, Marketing (01/10/2026) — CHỈ XEM, ẩn ô nhập/xoá.
  requireRolePage(user, ["admin", "ql", "ke_toan", "marketing"]);
  const laMarketing = user.role === "marketing";
  // Marketing (16/10/2026): nhập chi phí PR (ads/KOL), xoá khoản mình nhập. Kế toán vẫn chỉ xem.
  const chiXem = laVanPhong(user.role) && !laMarketing;
  // QL / marketing (30/10/2026): chỉ thấy + nhập chi phí PR; vận hành, tổng chi phí, % giá vốn chỉ admin (kế toán xem).
  const day = xemGiaVon(user.role);
  const chiNhapPr = !suaGiaVon(user.role);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;

  const sp = await searchParams;
  const { from, to, label } = resolvePeriod(sp.period ?? "month", sp.from, sp.to);
  const { tu, den } = kyThanhNgay(from, to);
  const [so, { tong, meta }, giaVon] = await Promise.all([
    docSoChiPhi(project.id, tu, den),
    tongChiPhiKy(project.id, tu, den),
    docGiaVonPhanTram(project.id),
  ]);
  // Doanh thu 0: trang này chỉ cần phần chi phí của hàm tính (PR / vận hành / tổng).
  const kq = tinhTaiChinh({ doanhThu: 0, giaVonPhanTram: giaVon, chiPhi: tong });
  const soXem = day ? so : so.filter((r) => laChiPhiPr(r.loai));
  const tongXem = day ? kq.tongChiPhi : kq.chiPhiPr;

  // Chi theo nguồn page (sổ nhập tay; ads Meta tự lấy không chia được theo page).
  const theoPage = [...PAGE_CHI_PHI, null].map((p) => ({
    page: p,
    so: soXem.filter((r) => (r.nguonPage ?? null) === p).reduce((t, r) => t + r.soTien, 0),
  }));
  const dongLoai = [
    // Đã nhập tay "Quảng cáo Meta / Facebook" trong kỳ → số tự lấy chỉ để đối chiếu, KHÔNG cộng.
    {
      khoa: "meta",
      nhan: (tong.theoLoai.ads_meta ?? 0) > 0 ? "Quảng cáo Meta (tự lấy — chỉ đối chiếu, không cộng)" : "Quảng cáo Meta (tự lấy)",
      nhom: "pr",
      so: tong.adsMeta,
    },
    ...LOAI_CHI_PHI.filter((l) => day || l.nhom === "pr").map((l) => ({ khoa: l.loai, nhan: l.nhan, nhom: l.nhom, so: tong.theoLoai[l.loai] ?? 0 })),
  ];

  return (
    <div className="space-y-3 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Receipt}
        title="Marketing · chi phí"
        description={`${project.name} · ${label} · ${ngayVn(tu)} – ${ngayVn(den)}`}
        actions={<PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} />}
      />

      <div className={cn("hc-stagger grid grid-cols-2 gap-3", day ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
        {day && (
        <StatTile
          icon={Wallet}
          tone="red"
          accent
          label="Tổng chi phí"
          count={kq.tongChiPhi}
          countFormat={kq.tongChiPhi >= 100_000_000 ? "moneyCompact" : "money"}
          sub={(tong.theoLoai.ads_meta ?? 0) > 0 ? "gồm ads Meta nhập tay" : meta.ok ? "gồm ads Meta tự lấy" : "CHƯA gồm ads Meta (không lấy được)"}
        />
        )}
        <StatTile
          icon={Megaphone}
          tone="amber"
          label="Ads Meta"
          value={tong.adsMeta == null ? "—" : formatMoney(tong.adsMeta)}
          sub={meta.ok ? `${meta.soCamp} campaign có chi · từ khoá ${meta.tuKhoa.join(", ")}` : meta.loi}
        />
        <StatTile
          icon={Megaphone}
          label="Chi phí PR"
          count={kq.chiPhiPr}
          countFormat="money"
          sub="ads Meta, Shopee, TikTok, Web, khác + KOL"
        />
        {day && (
        <StatTile
          icon={Building2}
          label="Vận hành"
          count={kq.chiPhiVanHanh}
          countFormat="money"
          sub="VPP, tiền nhà, điện nước, khác"
        />
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="hc-panel p-3">
          <h2 className="font-heading mb-2 text-sm">Chi phí theo loại</h2>
          <table className="w-full text-sm">
            <tbody>
              {dongLoai.map((d) => (
                <tr key={d.khoa} className="border-border/60 border-b last:border-b-0">
                  <td className="py-1.5 pr-2">
                    {d.nhan}
                    <span className="text-muted-foreground ml-1.5 text-[11px]">
                      {d.nhom === "pr" ? "PR" : "vận hành"}
                    </span>
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {d.so == null ? <span className="text-muted-foreground">không lấy được</span> : d.so > 0 ? formatMoney(d.so) : "—"}
                  </td>
                  <td className="text-muted-foreground w-16 py-1.5 text-right text-xs tabular-nums">
                    {d.so && tongXem > 0 ? `${Math.round((d.so / tongXem) * 100)}%` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-border border-t font-semibold">
                <td className="py-1.5 pr-2">{day ? "Tổng" : "Tổng chi phí PR"}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{formatMoney(tongXem)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
          <h3 className="font-heading mt-3 mb-1 text-sm">Theo nguồn page</h3>
          <div className="flex flex-wrap gap-2 text-sm">
            {theoPage.map((x) => (
              <span key={x.page ?? "chung"} className="bg-muted/60 rounded-md px-2.5 py-1">
                {x.page ?? "Chung / chưa chọn page"}: <b className="tabular-nums">{x.so > 0 ? formatMoney(x.so) : "—"}</b>
              </span>
            ))}
          </div>
          {!meta.ok && (
            <p className="text-accent-warm mt-2 text-xs">
              {meta.loi}
              {" — "}trong lúc chờ, có thể nhập tay số chi ads vào loại &quot;Quảng cáo khác&quot;.
            </p>
          )}
        </section>

        {!chiXem && (
        <div className="space-y-3">
          <section className="hc-panel p-3">
            <h2 className="font-heading mb-2 text-sm">Nhập chi phí</h2>
            <ChiPhiForm projectId={project.id} homNay={vnDateString()} chiPr={laMarketing || chiNhapPr} />
          </section>
          {!chiNhapPr && (
          <section className="hc-panel p-3">
            <h2 className="font-heading mb-1 text-sm">% giá vốn</h2>
            <p className="text-muted-foreground mb-2 text-xs">
              Tiền hàng chiếm bao nhiêu % doanh thu — để Dashboard tính lợi nhuận tạm tính. Nhanh
              không lưu giá nhập đáng tin nên phải khai tay.
            </p>
            <GiaVonForm projectId={project.id} giaTri={giaVon} />
          </section>
          )}
        </div>
        )}
      </div>

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm">{day ? "Sổ chi phí trong kỳ" : "Sổ chi phí PR trong kỳ"} ({soXem.length} khoản)</h2>
        {soXem.length === 0 ? (
          <p className="text-muted-foreground py-4 text-center text-sm">
            Chưa nhập khoản nào trong kỳ này.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-muted-foreground text-xs">
                <tr className="border-border border-b text-left">
                  <th className="py-1.5 pr-2 font-medium">Ngày</th>
                  <th className="py-1.5 pr-2 font-medium">Loại</th>
                  <th className="py-1.5 pr-2 font-medium">Page</th>
                  <th className="py-1.5 pr-2 font-medium">Ghi chú</th>
                  <th className="py-1.5 pr-2 font-medium">Người nhập</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Số tiền</th>
                  <th className="py-1.5" />
                </tr>
              </thead>
              <tbody>
                {soXem.map((r) => (
                  <tr key={r.id} className="border-border/60 border-b last:border-b-0">
                    <td className="py-1.5 pr-2 tabular-nums">{ngayVn(r.ngay)}</td>
                    <td className="py-1.5 pr-2">{LOAI_CHI_PHI.find((l) => l.loai === r.loai)?.nhan ?? r.loai}</td>
                    <td className="py-1.5 pr-2">{r.nguonPage ?? <span className="text-muted-foreground">Chung</span>}</td>
                    <td className="text-muted-foreground py-1.5 pr-2">{r.ghiChu ?? ""}</td>
                    <td className="text-muted-foreground py-1.5 pr-2 text-xs">{r.nguoiNhap ?? ""}</td>
                    <td className="py-1.5 pr-2 text-right font-medium tabular-nums">{formatMoney(r.soTien)}</td>
                    <td className="py-1.5 text-right">
                      {!chiXem && (!laMarketing || r.nguoiNhapId === user.id) && <NutXoaChiPhi projectId={project.id} id={r.id} moTa={`${formatMoney(r.soTien)} ngày ${ngayVn(r.ngay)}`} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
