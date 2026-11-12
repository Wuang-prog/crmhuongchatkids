"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { canChonPage, LOAI_CHI_PHI, PAGE_CHI_PHI, PAGE_FB, type LoaiChiPhi } from "@/lib/tai-chinh";
import { docSoTien } from "@/lib/doc-so-tien";
import { formatMoney } from "@/lib/format";
import { doiPageChiPhi, luuGiaVon, themChiPhi, xoaChiPhi } from "./actions";

const oNhap =
  "border-input bg-card h-9 w-full rounded-lg border px-2 text-sm outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 pointer-coarse:h-11";

export function ChiPhiForm({ projectId, homNay, chiPr }: { projectId: number; homNay: string; chiPr?: boolean }) {
  const router = useRouter();
  const [ngay, setNgay] = useState(homNay);
  const [loai, setLoai] = useState<LoaiChiPhi>(chiPr ? "ads_meta" : "kol");
  const [nguonPage, setNguonPage] = useState("");
  const dsLoai = chiPr ? LOAI_CHI_PHI.filter((l) => l.nhom === "pr") : LOAI_CHI_PHI;
  const laPr = canChonPage(loai);
  const [soTien, setSoTien] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [pending, startTransition] = useTransition();
  // Đọc trước để người nhập thấy ngay "1,5tr" được hiểu thành bao nhiêu.
  const doc = soTien.trim() ? docSoTien(soTien) : null;

  function luu(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const r = await themChiPhi({ projectId, ngay, loai, soTien, ghiChu, nguonPage });
      if (r.ok) {
        toast.success("Đã lưu khoản chi");
        setSoTien("");
        setGhiChu("");
        router.refresh();
      } else toast.error(r.error);
    });
  }

  return (
    <form onSubmit={luu} className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Ngày</span>
          <input type="date" className={oNhap} value={ngay} onChange={(e) => setNgay(e.target.value)} required />
        </label>
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Loại</span>
          <select
            className={oNhap}
            value={loai}
            onChange={(e) => {
              const l = e.target.value as LoaiChiPhi;
              setLoai(l);
              // Ads Web mặc định page Website; Meta chỉ nhận page Facebook.
              if (l === "ads_web" && !nguonPage) setNguonPage("Website");
              if (l === "ads_meta" && nguonPage === "Website") setNguonPage("");
            }}
          >
            {dsLoai.map((l) => (
              <option key={l.loai} value={l.loai}>
                {l.nhan}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block space-y-1 text-xs">
        <span className="text-muted-foreground font-semibold">Nguồn page{laPr ? "" : " (không bắt buộc)"}</span>
        <select className={oNhap} value={nguonPage} onChange={(e) => setNguonPage(e.target.value)} required={laPr}>
          <option value="">{laPr ? "— Chọn page —" : "Chung (không theo page)"}</option>
          {(laPr ? PAGE_FB : PAGE_CHI_PHI).map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-xs">
        <span className="text-muted-foreground font-semibold">Số tiền</span>
        <input
          className={oNhap}
          value={soTien}
          onChange={(e) => setSoTien(e.target.value)}
          placeholder="vd 1500000 · 1,5tr · 900k"
          inputMode="decimal"
          required
        />
        <span className={`block text-[11px] ${soTien.trim() && doc == null ? "text-destructive" : "text-muted-foreground"}`}>
          {soTien.trim() ? (doc == null ? "Không đọc được số tiền" : `= ${formatMoney(doc)}`) : " "}
        </span>
      </label>
      <label className="block space-y-1 text-xs">
        <span className="text-muted-foreground font-semibold">Ghi chú</span>
        <input
          className={oNhap}
          value={ghiChu}
          onChange={(e) => setGhiChu(e.target.value)}
          placeholder="vd KOL mẹ Bắp, tiền nhà tháng 9…"
          maxLength={200}
        />
      </label>
      {loai === "ads" && (
        <p className="text-accent-warm text-[11px]">
          Ads Meta đã TỰ LẤY — chỉ nhập ở đây quảng cáo nền tảng khác (TikTok, Google…) hoặc
          khoản điều chỉnh, kẻo cộng trùng.
        </p>
      )}
      <Button type="submit" size="sm" className="w-full" disabled={pending}>
        {pending && <LoaderCircle className="animate-spin" />}
        Lưu khoản chi
      </Button>
    </form>
  );
}

export function GiaVonForm({ projectId, giaTri }: { projectId: number; giaTri: number | null }) {
  const router = useRouter();
  const [v, setV] = useState(giaTri == null ? "" : String(giaTri).replace(".", ","));
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const r = await luuGiaVon({ projectId, phanTram: v });
          if (r.ok) {
            toast.success(v.trim() ? `Giá vốn ${v}%` : "Đã xoá % giá vốn");
            router.refresh();
          } else toast.error(r.error);
        });
      }}
    >
      <div className="relative flex-1">
        <input
          className={`${oNhap} pr-7`}
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder="vd 35"
          inputMode="decimal"
          aria-label="% giá vốn trên doanh thu"
        />
        <span className="text-muted-foreground absolute top-1/2 right-2.5 -translate-y-1/2 text-sm">%</span>
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        Lưu
      </Button>
    </form>
  );
}

export function NutXoaChiPhi({ projectId, id, moTa }: { projectId: number; id: number; moTa: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      title="Xoá khoản chi"
      className="text-muted-foreground hover:text-destructive rounded p-1.5 disabled:opacity-50"
      onClick={() => {
        if (!confirm(`Xoá khoản chi ${moTa}?`)) return;
        startTransition(async () => {
          const r = await xoaChiPhi({ projectId, id });
          if (r.ok) {
            toast.success("Đã xoá");
            router.refresh();
          } else toast.error(r.error);
        });
      }}
    >
      {pending ? <LoaderCircle className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" aria-hidden />}
    </button>
  );
}

/** Đổi page một khoản đã nhập (13/11/2026 — phân lại các khoản "Kids - Mommy" cũ). */
export function ChonPageChiPhi({ projectId, id, loai, page }: { projectId: number; id: number; loai: string; page: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const ds: readonly string[] = loai === "ads_meta" ? PAGE_FB : PAGE_CHI_PHI;
  const cu = !!page && !ds.includes(page);
  return (
    <select
      aria-label="Đổi page"
      disabled={pending}
      value={page ?? ""}
      className={`border-input bg-card h-7 max-w-[11rem] rounded-md border px-1 text-xs disabled:opacity-50 pointer-coarse:h-9 ${cu ? "border-amber-500/60 text-amber-700 dark:text-amber-300" : ""}`}
      onChange={(e) =>
        startTransition(async () => {
          const r = await doiPageChiPhi({ projectId, id, nguonPage: e.target.value });
          if (r.ok) {
            toast.success("Đã đổi page");
            router.refresh();
          } else toast.error(r.error);
        })
      }
    >
      {cu && <option value={page ?? ""}>Kids + Mommy (cũ) — chọn lại</option>}
      {loai !== "ads_meta" && <option value="">{loai === "ads_web" ? "Website (mặc định)" : "Chung"}</option>}
      {ds.map((p) => (
        <option key={p} value={p}>
          {p}
        </option>
      ))}
    </select>
  );
}
