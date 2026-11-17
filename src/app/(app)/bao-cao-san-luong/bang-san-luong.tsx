"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, CalendarRange, Package, Search } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { NutInXuat } from "@/components/nut-in-xuat";
import { Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/format";
import { boDau } from "@/lib/ai/hoi-ai-thuan";
import { bamCot, sapXepDong, SAP_XEP_MAC_DINH, type KhoaSapXep, type SapXep } from "@/lib/san-luong-sap-xep";
import { cn } from "@/lib/utils";

export type DongBang = { id: string; maHang: string | null; ten: string; sl: number[]; tien: number[]; tang: number; tongSl: number; tongTien: number };
type Nguon = "tat_ca" | "doi_ban" | "shopee";

const NGUON: { k: Nguon; nhan: string }[] = [
  { k: "tat_ca", nhan: "Tất cả" },
  { k: "doi_ban", nhan: "Đội bán (đơn Nhanh)" },
  { k: "shopee", nhan: "Shopee" },
];
const so = (n: number) => (n ? Math.round(n).toLocaleString("vi-VN") : "");
const gon = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ` : n >= 1e6 ? `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}tr` : so(n);
const chip = (on: boolean) => cn("rounded-md border px-2.5 py-1 text-xs font-medium", on ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50");
const tenCot = (k: KhoaSapXep) => (k === "ma" ? "mã hàng" : k === "ten" ? "tên hàng" : k === "nam" ? "cả năm" : k === "qua" ? "quà tặng" : `tháng ${k.slice(1)}`);

/**
 * BẢNG SẢN LƯỢNG chạy TRÊN TRÌNH DUYỆT (17/11/2026 — chủ: "bấm được nhưng hay bị load lại trang"). Sắp xếp / tìm / đổi số lượng–doanh
 * thu là thao tác hiển thị → làm tại chỗ, tức thì, không gọi máy chủ; URL cập nhật bằng history.replaceState (F5 / Excel giữ đúng).
 * Server chỉ gửi DỮ LIỆU SỐ gọn (thay vì cả bảng dựng sẵn ~220KB) nên đổi năm / nguồn bằng next/link lại chuyển nhanh được.
 */
export function BangSanLuong({
  projectId,
  tenJob,
  nam,
  namNay,
  thangNay,
  nguon,
  coTien,
  coShopee,
  dong: tatCa,
  dau,
}: {
  projectId: number;
  tenJob: string;
  nam: number;
  namNay: number;
  thangNay: number;
  nguon: Nguon;
  coTien: boolean;
  coShopee: boolean;
  dong: DongBang[];
  dau: { sx: SapXep; xemTien: boolean; q: string };
}) {
  const [sx, setSx] = useState<SapXep>(dau.sx);
  const [xemTien, setXemTien] = useState(coTien && dau.xemTien);
  const [q, setQ] = useState(dau.q);

  const laMacDinh = sx.khoa === SAP_XEP_MAC_DINH.khoa && sx.tang === SAP_XEP_MAC_DINH.tang;
  const thamSo = (doi: { nam?: number; nguon?: Nguon } = {}) => {
    const n = doi.nam ?? nam;
    const g = doi.nguon ?? nguon;
    return Object.fromEntries(
      Object.entries({
        nam: n !== namNay ? String(n) : undefined,
        nguon: g !== "tat_ca" ? g : undefined,
        xem: xemTien ? "tien" : undefined,
        q: q.trim() || undefined,
        sx: laMacDinh ? undefined : sx.khoa,
        chieu: laMacDinh ? undefined : sx.tang ? "tang" : "giam",
      }).filter((e): e is [string, string] => Boolean(e[1])),
    );
  };
  const href = (doi: { nam?: number; nguon?: Nguon } = {}) => `/bao-cao-san-luong?${new URLSearchParams(thamSo(doi))}`;
  // Ghi trạng thái lên URL mà không điều hướng — F5 hay gửi link vẫn giữ đúng cách xem.
  const ghiUrl = (s: SapXep, tien: boolean, tu: string) => {
    const mac = s.khoa === SAP_XEP_MAC_DINH.khoa && s.tang === SAP_XEP_MAC_DINH.tang;
    const p = new URLSearchParams(
      Object.entries({
        nam: nam !== namNay ? String(nam) : undefined,
        nguon: nguon !== "tat_ca" ? nguon : undefined,
        xem: tien ? "tien" : undefined,
        q: tu.trim() || undefined,
        sx: mac ? undefined : s.khoa,
        chieu: mac ? undefined : s.tang ? "tang" : "giam",
      }).filter((e): e is [string, string] => Boolean(e[1])),
    );
    window.history.replaceState(null, "", `/bao-cao-san-luong${p.size ? `?${p}` : ""}`);
  };
  const doiSx = (k: KhoaSapXep) => {
    const m = bamCot(sx, k);
    setSx(m);
    ghiUrl(m, xemTien, q);
  };
  const doiXem = (tien: boolean) => {
    setXemTien(tien);
    ghiUrl(sx, tien, q);
  };

  const dong = useMemo(() => {
    const tim = boDau(q.trim().toLowerCase());
    return sapXepDong(tim ? tatCa.filter((d) => boDau(`${d.maHang ?? ""} ${d.ten}`.toLowerCase()).includes(tim)) : tatCa, sx, xemTien);
  }, [tatCa, q, sx, xemTien]);
  const cot = (d: DongBang) => (xemTien ? d.tien : d.sl);
  const tongThang = Array.from({ length: 12 }, (_, i) => dong.reduce((s, d) => s + cot(d)[i], 0));
  const tongNam = tongThang.reduce((a, b) => a + b, 0);
  const maxCot = Math.max(1, ...tongThang);
  const excel = `/api/export/san-luong?${new URLSearchParams({ project: String(projectId), nam: String(nam), nguon, ...(xemTien ? { xem: "tien" } : {}), ...(q.trim() ? { q: q.trim() } : {}), sx: sx.khoa, chieu: sx.tang ? "tang" : "giam" })}`;
  const thangDang = (i: number) => i + 1 === thangNay && nam === namNay;


  return (
    <>
      <div className="hc-panel flex flex-wrap items-center gap-1.5 p-2 print:hidden">
        <CalendarRange className="text-muted-foreground size-4" />
        {Array.from({ length: Math.min(3, namNay - 2024 + 1) }, (_, i) => namNay - i).map((n) => (
          <Link key={n} prefetch={false} href={href({ nam: n })} className={chip(n === nam)}>
            {n}
          </Link>
        ))}
        <span className="bg-border mx-1 h-5 w-px" />
        {NGUON.filter((x) => x.k !== "shopee" || coShopee).map((x) => (
          <Link key={x.k} prefetch={false} href={href({ nguon: x.k })} className={chip(x.k === nguon)}>
            {x.nhan}
          </Link>
        ))}
        {coTien && (
          <>
            <span className="bg-border mx-1 h-5 w-px" />
            <button type="button" onClick={() => doiXem(false)} className={chip(!xemTien)}>
              Số lượng
            </button>
            <button type="button" onClick={() => doiXem(true)} className={chip(xemTien)}>
              Doanh thu
            </button>
          </>
        )}
        <label className="relative ml-auto">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              ghiUrl(sx, xemTien, e.target.value);
            }}
            placeholder="Tìm mã / tên hàng"
            className="h-8 w-52 pl-7 text-xs pointer-coarse:h-10"
          />
        </label>
        <NutInXuat excel={excel} />
      </div>

      <section className="hc-panel hc-vung-in space-y-2 p-3">
        <header className="text-center">
          <h2 className="font-heading text-base font-bold tracking-wide uppercase">Báo cáo sản lượng theo tháng — năm {nam}</h2>
          <p className="text-muted-foreground text-xs italic">
            {tenJob} · {NGUON.find((x) => x.k === nguon)?.nhan} · {xemTien ? "doanh thu (đ)" : "số lượng sản phẩm"}
            {q.trim() ? ` · tìm "${q.trim()}"` : ""}
            {laMacDinh ? "" : ` · xếp theo ${tenCot(sx.khoa)} ${sx.tang ? "tăng dần" : "giảm dần"}`}
          </p>
        </header>

        {/* Cột tổng từng tháng — nhìn nhanh mùa vụ. */}
        <div className="grid grid-cols-12 items-end gap-1 px-1 print:hidden" aria-hidden>
          {tongThang.map((v, i) => (
            <div key={i} className="flex flex-col items-center gap-0.5">
              <span className="text-muted-foreground text-[10px] tabular-nums">{xemTien ? gon(v) : so(v)}</span>
              <div className={cn("w-full rounded-t", thangDang(i) ? "bg-primary" : "bg-primary/40")} style={{ height: `${Math.max(2, (v / maxCot) * 64)}px` }} />
              <span className="text-[10px]">T{i + 1}</span>
            </div>
          ))}
        </div>

        {dong.length === 0 ? (
          <EmptyState icon={Package} title="Không có số liệu" description={q.trim() ? "Không mã nào khớp từ khoá." : "Năm này chưa có sản phẩm bán ra theo nguồn đang chọn."} />
        ) : (
          <div className="max-h-[70vh] overflow-auto rounded-md border">
            <table className="w-full min-w-[1100px] border-collapse text-xs tabular-nums">
              <thead className="bg-muted sticky top-0 z-10">
                <tr className="[&>th]:border [&>th]:px-1.5 [&>th]:py-1.5">
                  <TieuDe sx={sx} onSx={doiSx} k="ma" className="text-left">
                    Mã hàng
                  </TieuDe>
                  <TieuDe sx={sx} onSx={doiSx} k="ten" className="min-w-[220px] text-left">
                    Tên hàng
                  </TieuDe>
                  {Array.from({ length: 12 }, (_, i) => (
                    <TieuDe sx={sx} onSx={doiSx} key={i} k={`t${i + 1}`} className={cn("text-right", thangDang(i) && "bg-primary/10")}>
                      T{i + 1}
                    </TieuDe>
                  ))}
                  <TieuDe sx={sx} onSx={doiSx} k="nam" className="text-right">
                    Cả năm
                  </TieuDe>
                  {!xemTien && (
                    <TieuDe sx={sx} onSx={doiSx} k="qua" className="text-right">
                      Tặng
                    </TieuDe>
                  )}
                </tr>
              </thead>
              <tbody>
                {dong.map((d) => (
                  <tr key={d.id} className="hover:bg-muted/50 [&>td]:border [&>td]:px-1.5 [&>td]:py-1">
                    <td className="font-mono whitespace-nowrap">{d.maHang ?? (d.id.startsWith("ten:") ? "" : `#${d.id}`)}</td>
                    <td>{d.ten}</td>
                    {cot(d).map((v, i) => (
                      <td key={i} className={cn("text-right", thangDang(i) && "bg-primary/5")}>
                        {xemTien ? gon(v) : so(v)}
                      </td>
                    ))}
                    <td className="text-right font-semibold">{xemTien ? gon(d.tongTien) : so(d.tongSl)}</td>
                    {!xemTien && <td className="text-muted-foreground text-right">{so(d.tang)}</td>}
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-muted sticky bottom-0 font-semibold">
                <tr className="[&>td]:border [&>td]:px-1.5 [&>td]:py-1.5">
                  <td colSpan={2}>Tổng ({dong.length} mã)</td>
                  {tongThang.map((v, i) => (
                    <td key={i} className="text-right">
                      {xemTien ? gon(v) : so(v)}
                    </td>
                  ))}
                  <td className="text-right">{xemTien ? formatMoney(tongNam) : so(tongNam)}</td>
                  {!xemTien && <td className="text-right">{so(dong.reduce((s, d) => s + d.tang, 0))}</td>}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="text-muted-foreground text-xs print:hidden">
          Bấm tiêu đề cột để sắp xếp (bấm lại để đảo chiều). Đội bán: đơn Nhanh lên trong tháng (ngày lên đơn), trừ huỷ / hoàn — cùng cách tính
          &quot;Sản lượng bán&quot; ở So sánh tháng. Shopee: đơn sàn theo ngày tạo, trừ huỷ / hoàn. Dòng 0đ là quà tặng, không cộng vào sản lượng.
        </p>
      </section>
    </>
  );
}

/** Tiêu đề cột bấm để sắp xếp. */
function TieuDe({ k, sx, onSx, children, className }: { k: KhoaSapXep; sx: SapXep; onSx: (k: KhoaSapXep) => void; children: React.ReactNode; className?: string }) {
  const dang = sx.khoa === k;
  const Icon = !dang ? ArrowUpDown : sx.tang ? ArrowUp : ArrowDown;
  return (
    <th className={className} aria-sort={dang ? (sx.tang ? "ascending" : "descending") : undefined}>
      <button
        type="button"
        onClick={() => onSx(k)}
        title={dang ? (sx.tang ? "Đang tăng dần — bấm để giảm dần" : "Đang giảm dần — bấm để tăng dần") : "Bấm để sắp xếp"}
        className={cn("inline-flex items-center gap-0.5 font-semibold hover:underline", dang && "text-primary")}
      >
        {children}
        <Icon className={cn("size-3 shrink-0 print:hidden", !dang && "opacity-40")} />
      </button>
    </th>
  );
}
