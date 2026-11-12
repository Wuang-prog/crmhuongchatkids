import Link from "next/link";
import { Building2, FileSpreadsheet, Megaphone, Receipt, Wallet } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { suaGiaVon } from "@/lib/quyen-tai-chinh";
import { getSelectedProject, requireRolePage } from "@/lib/scope";
import { formatMoney, resolvePeriod, vnDateString } from "@/lib/format";
import { kyThanhNgay } from "@/lib/chi-phi";
import { baoCaoChiPhi } from "@/lib/bao-cao-chi-phi";
import { bangLoaiPage, docLocPage, LOC_PAGE, nhanPage, pageCuaDong, PAGE_WEB } from "@/lib/chi-phi-page";
import { LOAI_CHI_PHI } from "@/lib/tai-chinh";
import { PageHeader } from "@/components/page-header";
import { PeriodFilter } from "@/components/period-filter";
import { StatTile } from "@/components/stat-tile";
import { NoProject } from "@/components/no-project";
import { Button } from "@/components/ui/button";
import { ChiPhiForm, ChonPageChiPhi, GiaVonForm, NutXoaChiPhi } from "./chi-phi-client";
import { laVanPhong } from "@/lib/vai-tro";
import { cn } from "@/lib/utils";

export const metadata = { title: "Marketing · chi phí · Hương Chất Kids - CRM" };

type SP = { period?: string; from?: string; to?: string; page?: string };

const ngayVn = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
const tien = (n: number | null | undefined) => (n == null ? "—" : n > 0 ? formatMoney(n) : "—");

/**
 * MARKETING · CHI PHÍ (25/09/2026 — chủ: "lọc được theo ngày tháng năm, nhập chi phí ads,
 * KOL, mua đồ văn phòng phẩm, tiền nhà, tiền điện nước"). Sổ theo JOB; ads Meta tự lấy
 * từ tài khoản quảng cáo đã nối (chủ chọn), nhập tay chỉ để cộng thêm. % giá vốn khai ở
 * đây để Dashboard ra "lợi nhuận tạm tính" không cao ảo.
 * 12/11/2026: tách quảng cáo Meta Kids / Mommy, lọc theo page (Kids, Mommy, Website), xuất Excel — lib/bao-cao-chi-phi.ts.
 */
export default async function ChiPhiPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  // + Kế toán, Marketing (01/10/2026) — CHỈ XEM, ẩn ô nhập/xoá.
  requireRolePage(user, ["admin", "ql", "ke_toan", "marketing"]);
  const laMarketing = user.role === "marketing";
  // Marketing (16/10/2026): nhập chi phí PR (ads/KOL), xoá khoản mình nhập. Kế toán vẫn chỉ xem.
  const chiXem = laVanPhong(user.role) && !laMarketing;
  const chiNhapPr = !suaGiaVon(user.role);
  const { project } = await getSelectedProject(user);
  if (!project) return <NoProject coTheTao={user.role === "admin"} />;

  const sp = await searchParams;
  const loc = docLocPage(sp.page);
  const { from, to, label } = resolvePeriod(sp.period ?? "month", sp.from, sp.to);
  const { tu, den } = kyThanhNgay(from, to);
  const bc = await baoCaoChiPhi(project.id, tu, den, user, loc?.page ?? null);
  const { so: soXem, tong, kq, meta, day, tongXem } = bc;
  const metaTay = (tong.theoLoai.ads_meta ?? 0) > 0;

  const giuKy = { ...(sp.period ? { period: sp.period } : {}), ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}) };
  const hrefPage = (k: string | null) => `/chi-phi?${new URLSearchParams({ ...giuKy, ...(k ? { page: k } : {}) })}`;
  const excel = `/api/export/chi-phi?${new URLSearchParams({ project: String(project.id), ...giuKy, ...(loc ? { page: loc.khoa } : {}) })}`;
  const { cot: COT_PAGE, dong: bang } = bangLoaiPage(bc.soDu);
  const conCu = bc.soDu.filter((r) => r.nguonPage === "Kids - Mommy").length;

  const dongLoai = [
    ...(loc?.page === PAGE_WEB
      ? []
      : [
          // Đã nhập tay "Quảng cáo Meta / Facebook" trong kỳ → số tự lấy chỉ để đối chiếu, KHÔNG cộng.
          {
            khoa: "meta",
            nhan: metaTay ? "Quảng cáo Meta (tự lấy — chỉ đối chiếu, không cộng)" : "Quảng cáo Meta (tự lấy)",
            nhom: "pr",
            so: bc.metaTuLay,
          },
        ]),
    ...LOAI_CHI_PHI.filter((l) => day || l.nhom === "pr").map((l) => ({ khoa: l.loai, nhan: l.nhan, nhom: l.nhom, so: tong.theoLoai[l.loai] ?? 0 })),
  ];

  return (
    <div className="space-y-3 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:pr-1">
      <PageHeader
        icon={Receipt}
        title="Marketing · chi phí"
        description={`${project.name} · ${label} · ${ngayVn(tu)} – ${ngayVn(den)}${loc ? ` · page ${loc.page}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PeriodFilter period={sp.period ?? "month"} from={sp.from} to={sp.to} giuThem={{ page: loc?.khoa }} />
            <Button asChild size="sm" variant="outline" className="h-9 pointer-coarse:h-11">
              <a href={excel} download>
                <FileSpreadsheet className="size-4" /> Xuất Excel
              </a>
            </Button>
          </div>
        }
      />

      <div className="hc-panel flex flex-wrap items-center gap-1.5 p-2">
        <span className="text-muted-foreground mr-1 text-xs">Lọc theo page:</span>
        {[null, ...LOC_PAGE.filter((x) => x.khoa !== "gop_cu" || conCu > 0 || loc?.khoa === "gop_cu")].map((x) => (
          <Link
            key={x?.khoa ?? "tat-ca"}
            href={hrefPage(x?.khoa ?? null)}
            aria-current={(loc?.khoa ?? null) === (x?.khoa ?? null) ? "true" : undefined}
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs font-medium",
              (loc?.khoa ?? null) === (x?.khoa ?? null) ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50",
            )}
          >
            {x ? x.nhan : "Tất cả"}
          </Link>
        ))}
      </div>

      <div className={cn("hc-stagger grid grid-cols-2 gap-3", day ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
        {day && (
          <StatTile
            icon={Wallet}
            tone="red"
            accent
            label={loc ? `Tổng chi phí · ${loc.nhan}` : "Tổng chi phí"}
            count={kq.tongChiPhi}
            countFormat={kq.tongChiPhi >= 100_000_000 ? "moneyCompact" : "money"}
            sub={metaTay ? "gồm ads Meta nhập tay" : bc.metaTuLay != null ? "gồm ads Meta tự lấy" : "CHƯA gồm ads Meta (không lấy được)"}
          />
        )}
        <StatTile
          icon={Megaphone}
          tone="amber"
          label={loc ? `Ads Meta · ${loc.nhan}` : "Ads Meta"}
          value={metaTay ? formatMoney(tong.theoLoai.ads_meta ?? 0) : bc.metaTuLay == null ? "—" : formatMoney(bc.metaTuLay)}
          sub={metaTay ? "theo sổ nhập tay" : meta.ok ? `tự lấy · ${meta.soCamp} campaign có chi · từ khoá ${meta.tuKhoa.join(", ")}` : meta.loi}
        />
        <StatTile icon={Megaphone} label={loc ? `Chi phí PR · ${loc.nhan}` : "Chi phí PR"} count={kq.chiPhiPr} countFormat="money" sub="ads Meta, Shopee, TikTok, Web, khác + KOL" />
        {day && <StatTile icon={Building2} label="Vận hành" count={kq.chiPhiVanHanh} countFormat="money" sub="VPP, tiền nhà, điện nước, khác" />}
      </div>

      {!loc && (
        <section className="hc-panel p-3">
          <h2 className="font-heading mb-2 text-sm">Quảng cáo Meta / Facebook theo page</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm tabular-nums">
              <thead className="text-muted-foreground text-xs">
                <tr className="border-border border-b text-left">
                  <th className="py-1.5 pr-2 font-medium">Page</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Nhập tay (sổ)</th>
                  <th className="py-1.5 pr-2 text-right font-medium">Meta tự lấy</th>
                  <th className="py-1.5 text-right font-medium">Tính vào chi phí</th>
                </tr>
              </thead>
              <tbody>
                {bc.metaTheoPage.map((x) => (
                  <tr key={x.page ?? "chung"} className="border-border/60 border-b last:border-b-0">
                    <td className="py-1.5 pr-2">{x.page ? nhanPage(x.page) : <span className="text-muted-foreground">Chưa chọn page</span>}</td>
                    <td className="py-1.5 pr-2 text-right">{tien(x.nhapTay)}</td>
                    <td className="py-1.5 pr-2 text-right">{x.tuLay == null ? <span className="text-muted-foreground">không lấy được</span> : tien(x.tuLay)}</td>
                    <td className="py-1.5 text-right font-semibold">{tien(metaTay ? x.nhapTay : (x.tuLay ?? 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground mt-1.5 text-xs">
            Có nhập tay Quảng cáo Meta trong kỳ thì tính theo sổ, số tự lấy chỉ để đối chiếu. Meta tự lấy chia page theo tên campaign: KBHC = Kids by HC,
            HCMAB = Mommy And Baby (camp của Hương Chất Kids chưa có tiền tố riêng → Chưa chọn page).
          </p>
          {!meta.ok && <p className="text-accent-warm mt-1 text-xs">{meta.loi}</p>}
        </section>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section className="hc-panel p-3">
          <h2 className="font-heading mb-2 text-sm">Chi phí theo loại{loc ? ` · ${loc.page}` : ""}</h2>
          <table className="w-full text-sm">
            <tbody>
              {dongLoai.map((d) => (
                <tr key={d.khoa} className="border-border/60 border-b last:border-b-0">
                  <td className="py-1.5 pr-2">
                    {d.nhan}
                    <span className="text-muted-foreground ml-1.5 text-[11px]">{d.nhom === "pr" ? "PR" : "vận hành"}</span>
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {d.so == null ? <span className="text-muted-foreground">không lấy được</span> : d.so > 0 ? formatMoney(d.so) : "—"}
                  </td>
                  <td className="text-muted-foreground w-16 py-1.5 text-right text-xs tabular-nums">{d.so && tongXem > 0 ? `${Math.round((d.so / tongXem) * 100)}%` : ""}</td>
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

          {!loc && bang.length > 0 && (
            <>
              <h3 className="font-heading mt-3 mb-1 text-sm">Sổ nhập tay theo page</h3>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm tabular-nums">
                  <thead className="text-muted-foreground text-xs">
                    <tr className="border-border border-b">
                      <th className="py-1.5 pr-2 text-left font-medium">Loại</th>
                      {COT_PAGE.map((p) => (
                        <th key={p ?? "chung"} className="py-1.5 pr-2 text-right font-medium">
                          {nhanPage(p)}
                        </th>
                      ))}
                      <th className="py-1.5 text-right font-medium">Tổng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bang.map((d) => (
                      <tr key={d.loai} className="border-border/60 border-b last:border-b-0">
                        <td className="py-1.5 pr-2">{d.nhan}</td>
                        {d.theoPage.map((v, i) => (
                          <td key={i} className="py-1.5 pr-2 text-right">
                            {tien(v)}
                          </td>
                        ))}
                        <td className="py-1.5 text-right font-medium">{formatMoney(d.tong)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-border border-t font-semibold">
                      <td className="py-1.5 pr-2">Tổng</td>
                      {COT_PAGE.map((_, i) => (
                        <td key={i} className="py-1.5 pr-2 text-right">
                          {tien(bang.reduce((t, d) => t + d.theoPage[i], 0))}
                        </td>
                      ))}
                      <td className="py-1.5 text-right">{formatMoney(bang.reduce((t, d) => t + d.tong, 0))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className="text-muted-foreground mt-1 text-xs">Quảng cáo Web chưa chọn page tính vào Website.</p>
            </>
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
                  Tiền hàng chiếm bao nhiêu % doanh thu — để Dashboard tính lợi nhuận tạm tính. Nhanh không lưu giá nhập đáng tin nên phải khai tay.
                </p>
                <GiaVonForm projectId={project.id} giaTri={bc.giaVon} />
              </section>
            )}
          </div>
        )}
      </div>

      <section className="hc-panel p-3">
        <h2 className="font-heading mb-2 text-sm">
          {day ? "Sổ chi phí trong kỳ" : "Sổ chi phí PR trong kỳ"}
          {loc ? ` · ${loc.page}` : ""} ({soXem.length} khoản)
        </h2>
        {soXem.length === 0 ? (
          <p className="text-muted-foreground py-4 text-center text-sm">Chưa nhập khoản nào trong kỳ này.</p>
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
                    <td className="py-1.5 pr-2">
                      {!chiXem && (!laMarketing || r.nguoiNhapId === user.id) ? (
                        <ChonPageChiPhi projectId={project.id} id={r.id} loai={r.loai} page={r.nguonPage} />
                      ) : (
                        nhanPage(pageCuaDong(r))
                      )}
                    </td>
                    <td className="text-muted-foreground py-1.5 pr-2">{r.ghiChu ?? ""}</td>
                    <td className="text-muted-foreground py-1.5 pr-2 text-xs">{r.nguoiNhap ?? ""}</td>
                    <td className="py-1.5 pr-2 text-right font-medium tabular-nums">{formatMoney(r.soTien)}</td>
                    <td className="py-1.5 text-right">
                      {!chiXem && (!laMarketing || r.nguoiNhapId === user.id) && <NutXoaChiPhi projectId={project.id} id={r.id} moTa={`${formatMoney(r.soTien)} ngày ${ngayVn(r.ngay)}`} />}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-border border-t font-semibold">
                  <td className="py-1.5 pr-2" colSpan={5}>
                    Tổng sổ
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{formatMoney(soXem.reduce((t, r) => t + r.soTien, 0))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
