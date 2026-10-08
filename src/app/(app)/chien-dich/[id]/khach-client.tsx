"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CircleCheck, Copy, LoaderCircle, Lock, MessageCircle, Phone, Unlock, UserRoundPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { formatDate, formatMoney, formatMoneyCompact } from "@/lib/format";
import { TRANG_THAI_CD, type TrangThaiCd } from "@/lib/chien-dich-resale-thuan";
import type { KhachTrongCd } from "@/lib/chien-dich-resale";
import { capNhatKetQua, doiPhuTrach, dongChienDich, nhanQuaPage } from "../actions";

type Loc = "tat_ca" | "chua" | "da" | "mua";
const soNgay = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000) : null);

/**
 * Màn LÀM VIỆC của chiến dịch (08/10/2026): mỗi khách một thẻ — tin soạn sẵn, copy & mở Zalo,
 * gọi, nhắn page (chỉ khi còn 24h), ghi kết quả. "Đã mua lại" CRM tự tính từ đơn sau ngày bắt đầu.
 */
export function KhachChienDichClient({
  cd,
  khach,
  nguoiGui,
  toiId,
  doi,
}: {
  cd: { id: number; trangThai: string; laQuanLy: boolean };
  khach: KhachTrongCd[];
  nguoiGui: string;
  toiId: number;
  doi: { id: number; ten: string }[];
}) {
  const router = useRouter();
  const [loc, setLoc] = useState<Loc>("chua");
  const [nguoi, setNguoi] = useState<string>(cd.laQuanLy ? "" : String(toiId));
  const [chon, setChon] = useState<Set<number>>(new Set());
  const [giaoCho, setGiaoCho] = useState("");
  const [dang, start] = useTransition();

  const tong = useMemo(() => {
    const daLh = khach.filter((k) => k.trangThai !== "chua_lien_he").length;
    const mua = khach.filter((k) => k.muaLai.soDon > 0);
    return {
      soKhach: khach.length,
      daLh,
      traLoi: khach.filter((k) => k.trangThai === "tra_loi" || k.trangThai === "hen_lai").length,
      mua: mua.length,
      tien: mua.reduce((t, k) => t + k.muaLai.tien, 0),
    };
  }, [khach]);

  const ds = khach.filter((k) => {
    if (nguoi && String(k.phuTrach ?? "") !== nguoi) return false;
    if (loc === "chua") return k.trangThai === "chua_lien_he" && k.muaLai.soDon === 0;
    if (loc === "da") return k.trangThai !== "chua_lien_he";
    if (loc === "mua") return k.muaLai.soDon > 0;
    return true;
  });
  const pct = (a: number) => (tong.soKhach ? `${Math.round((a / tong.soKhach) * 100)}%` : "—");

  function giao() {
    if (chon.size === 0) return;
    start(async () => {
      const r = await doiPhuTrach({ dongIds: [...chon], userId: giaoCho ? Number(giaoCho) : null });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Đã giao ${r.n} khách`);
      setChon(new Set());
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {[
          ["Khách", String(tong.soKhach)],
          ["Đã liên hệ", `${tong.daLh} · ${pct(tong.daLh)}`],
          ["Trả lời / hẹn", String(tong.traLoi)],
          ["Mua lại", `${tong.mua} · ${pct(tong.mua)}`],
          ["Doanh thu mua lại", formatMoneyCompact(tong.tien)],
        ].map(([n, v]) => (
          <div key={n} className="hc-panel p-2.5">
            <p className="text-muted-foreground text-xs">{n}</p>
            <p className="font-heading text-lg font-bold tabular-nums">{v}</p>
          </div>
        ))}
      </div>

      <div className="hc-panel flex flex-wrap items-center gap-2 p-2 text-sm">
        {(
          [
            ["chua", "Cần liên hệ"],
            ["da", "Đã liên hệ"],
            ["mua", "Đã mua lại"],
            ["tat_ca", "Tất cả"],
          ] as [Loc, string][]
        ).map(([v, n]) => (
          <button
            key={v}
            type="button"
            onClick={() => setLoc(v)}
            className={cn("rounded-md border px-2.5 py-1 text-xs font-medium", loc === v ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50")}
          >
            {n}
          </button>
        ))}
        {cd.laQuanLy && (
          <>
            <select
              value={nguoi}
              onChange={(e) => setNguoi(e.target.value)}
              className="border-input bg-card h-8 rounded-md border px-2 text-xs"
              aria-label="Lọc theo người phụ trách"
            >
              <option value="">Mọi người</option>
              {doi.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.ten}
                </option>
              ))}
            </select>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground text-xs">Đã chọn {chon.size}</span>
              <select value={giaoCho} onChange={(e) => setGiaoCho(e.target.value)} className="border-input bg-card h-8 rounded-md border px-2 text-xs" aria-label="Giao cho">
                <option value="">— Bỏ phân công —</option>
                {doi.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.ten}
                  </option>
                ))}
              </select>
              <Button size="sm" variant="outline" className="h-8" onClick={giao} disabled={dang || chon.size === 0}>
                <UserRoundPlus /> Giao
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8"
                disabled={dang}
                onClick={() =>
                  start(async () => {
                    const r = await dongChienDich(cd.id, cd.trangThai !== "dang_chay");
                    if (!r.ok) toast.error(r.error);
                    else router.refresh();
                  })
                }
              >
                {cd.trangThai === "dang_chay" ? <Lock /> : <Unlock />}
                {cd.trangThai === "dang_chay" ? "Đóng chiến dịch" : "Mở lại"}
              </Button>
            </span>
          </>
        )}
      </div>

      {ds.length === 0 ? (
        <p className="hc-panel text-muted-foreground p-6 text-center text-sm">Không có khách trong mục này.</p>
      ) : (
        <ul className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(340px,1fr))]">
          {ds.map((k) => (
            <TheKhach
              key={k.id}
              k={k}
              nguoiGui={nguoiGui}
              chon={cd.laQuanLy ? chon.has(k.id) : null}
              doiChon={() =>
                setChon((s) => {
                  const n = new Set(s);
                  if (n.has(k.id)) n.delete(k.id);
                  else n.add(k.id);
                  return n;
                })
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function TheKhach({ k, nguoiGui, chon, doiChon }: { k: KhachTrongCd; nguoiGui: string; chon: boolean | null; doiChon: () => void }) {
  const router = useRouter();
  const [ghiChu, setGhiChu] = useState(k.ghiChu ?? "");
  const [dang, start] = useTransition();
  const tin = k.noiDung.replaceAll("{nguoi_gui}", nguoiGui);
  const so = k.phone.replace(/\D/g, "");

  const luu = (trangThai: TrangThaiCd, kenh?: "zalo" | "goi" | "page", im = false) =>
    start(async () => {
      const r = await capNhatKetQua({ dongId: k.id, trangThai, ghiChu, kenh });
      if (!r.ok) return void toast.error(r.error);
      if (!im) toast.success(TRANG_THAI_CD[trangThai].nhan);
      router.refresh();
    });

  async function copyTin() {
    try {
      await navigator.clipboard.writeText(tin);
      return true;
    } catch {
      return false;
    }
  }

  return (
    <li className={cn("hc-panel space-y-2 p-3", k.muaLai.soDon > 0 && "border-emerald-500/50")}>
      <div className="flex items-start gap-2">
        {chon !== null && <Checkbox checked={chon} onCheckedChange={doiChon} className="mt-1" aria-label={`Chọn ${k.ten}`} />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link href={`/khach-hang/${k.leadId}`} className="font-medium hover:underline">
              {k.ten}
            </Link>
            <span className={cn("rounded px-1.5 py-px text-[10px] font-medium", TRANG_THAI_CD[k.trangThai].mau)}>{TRANG_THAI_CD[k.trangThai].nhan}</span>
            {k.muaLai.soDon > 0 && (
              <span className="flex items-center gap-1 rounded bg-emerald-500/12 px-1.5 py-px text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                <CircleCheck className="size-3" /> Mua lại {k.muaLai.soDon} đơn · {formatMoney(k.muaLai.tien)}
              </span>
            )}
          </div>
          <p className="text-muted-foreground text-xs tabular-nums">
            {k.phone} · mua cuối {k.muaCuoi ? `${formatDate(k.muaCuoi)} (${soNgay(k.muaCuoi)} ngày)` : "—"} · {k.soDon} đơn ·{" "}
            {formatMoneyCompact(k.tongMua)}
            {k.phuTrachTen ? ` · ${k.phuTrachTen}` : " · chưa phân công"}
          </p>
          {k.sanPham && <p className="truncate text-xs">SP gần nhất: {k.sanPham}</p>}
        </div>
      </div>

      <p className="bg-muted/40 rounded-md p-2 text-sm whitespace-pre-wrap">{tin}</p>

      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="outline"
          className="h-8 border-sky-500/40 text-sky-700 dark:text-sky-300"
          disabled={dang}
          onClick={async () => {
            const ok = await copyTin();
            toast[ok ? "success" : "error"](ok ? "Đã copy tin — dán vào Zalo" : "Không copy được, bôi đen tin để copy");
            window.open(`https://zalo.me/${so}`, "_blank", "noopener");
            if (k.trangThai === "chua_lien_he") luu("da_nhan", "zalo", true);
          }}
        >
          <Copy /> Copy & mở Zalo
        </Button>
        <Button size="sm" variant="outline" className="h-8" asChild>
          <a
            href={`tel:${k.phone}`}
            onClick={() => {
              fetch(`/api/leads/${k.leadId}/call`, { method: "POST" }).catch(() => {});
              if (k.trangThai === "chua_lien_he") luu("da_goi", "goi", true);
            }}
          >
            <Phone /> Gọi
          </a>
        </Button>
        {k.hoiThoaiId && (
          <Button
            size="sm"
            variant="outline"
            className="h-8"
            disabled={dang || !k.trong24h}
            title={k.trong24h ? "Gửi tin này qua page" : "Khách nhắn page đã quá 24h — Facebook không cho page nhắn chủ động"}
            onClick={() =>
              start(async () => {
                const r = await nhanQuaPage({ dongId: k.id, hoiThoaiId: k.hoiThoaiId!, noiDung: tin });
                if (!r.ok) return void toast.error(r.error);
                toast.success("Đã nhắn qua page");
                router.refresh();
              })
            }
          >
            {dang ? <LoaderCircle className="animate-spin" /> : <MessageCircle />} Nhắn page{k.trong24h ? "" : " (quá 24h)"}
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={k.trangThai}
          disabled={dang}
          onChange={(e) => luu(e.target.value as TrangThaiCd)}
          className="border-input bg-card h-8 rounded-md border px-2 text-xs"
          aria-label="Kết quả liên hệ"
        >
          {Object.entries(TRANG_THAI_CD).map(([v, m]) => (
            <option key={v} value={v}>
              {m.nhan}
            </option>
          ))}
        </select>
        <input
          value={ghiChu}
          onChange={(e) => setGhiChu(e.target.value)}
          onBlur={() => ghiChu !== (k.ghiChu ?? "") && luu(k.trangThai, undefined, true)}
          placeholder="Ghi chú (khách nói gì, hẹn khi nào…)"
          className="border-input bg-card h-8 min-w-0 flex-1 rounded-md border px-2 text-xs"
        />
      </div>
    </li>
  );
}
