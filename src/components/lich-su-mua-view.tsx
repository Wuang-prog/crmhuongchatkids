"use client";

import { useState } from "react";
import { CalendarClock, ChevronDown, ExternalLink, PackageCheck, Receipt, ShoppingBag, Sparkles, Truck, User, Wallet } from "lucide-react";
import type { LichSuMua, DonLichSu } from "@/lib/lich-su-mua";
import { SHIPPING_META } from "@/lib/shipping-meta";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * LỊCH SỬ MUA HÀNG — trình bày tỉ mỉ cho người gọi chăm (01/10/2026). Dùng trong bảng chi tiết
 * việc chăm (Việc cần làm hôm nay). Bố cục một cột, chữ ≥ 12px, số canh phải, đọc được trên
 * điện thoại; trên màn rộng ô tổng quan dàn 4 cột.
 */
const ngay = (iso: string) =>
  new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });
const gio = (iso: string) =>
  new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const soNgayTruoc = (iso: string, now: number) => Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));

const MAU_TT: Record<string, string> = {
  cho_xac_nhan: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  da_xac_nhan: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200",
  dang_giao: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200",
  da_giao: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  tra_hang: "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200",
  huy: "bg-muted text-muted-foreground",
};
const VIEN_TT: Record<string, string> = {
  da_giao: "border-l-emerald-500",
  dang_giao: "border-l-indigo-500",
  da_xac_nhan: "border-l-sky-500",
  cho_xac_nhan: "border-l-amber-500",
  tra_hang: "border-l-rose-500",
  huy: "border-l-slate-300",
};

export function LichSuMuaView({ ls, now }: { ls: LichSuMua; now: number }) {
  const t = ls.tong;
  if (t.soDon === 0 && ls.taiMua.length === 0) {
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed p-3 text-center text-sm">
        Khách chưa có đơn nào trên Nhanh.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {/* TỔNG QUAN */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <O Icon={Wallet} nhan="Đã mua" giaTri={formatMoney(t.daMua)} phu={`${t.soDonGiao} đơn đã giao`} dam />
        <O Icon={Receipt} nhan="Trung bình / đơn" giaTri={t.tbDon != null ? formatMoney(t.tbDon) : "—"} />
        <O
          Icon={CalendarClock}
          nhan="Lần mua gần nhất"
          giaTri={t.donCuoi ? `${soNgayTruoc(t.donCuoi, now)} ngày trước` : "—"}
          phu={t.donCuoi ? ngay(t.donCuoi) : undefined}
        />
        <O
          Icon={PackageCheck}
          nhan="Tổng số đơn"
          giaTri={String(t.soDon)}
          phu={[t.dangXuLy ? `${t.dangXuLy} đang xử lý` : "", t.huyHoan ? `${t.huyHoan} huỷ/hoàn` : ""].filter(Boolean).join(" · ") || undefined}
        />
      </div>
      {t.donDau && (
        <p className="text-muted-foreground text-xs">
          Khách từ {ngay(t.donDau)}
          {t.soHoSo > 1 ? ` · gộp ${t.soHoSo} hồ sơ cùng SĐT` : ""}
        </p>
      )}

      {/* SẢN PHẨM HAY MUA */}
      {ls.sanPham.length > 0 && (
        <section>
          <h4 className="text-muted-foreground mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase">
            <Sparkles className="size-3.5" /> Sản phẩm khách hay mua
          </h4>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {ls.sanPham.map((s) => (
              <li key={s.ten} className="bg-muted/40 rounded-lg border px-2.5 py-2">
                <p className="text-sm leading-snug font-medium">{s.ten}</p>
                <p className="text-muted-foreground mt-0.5 text-xs tabular-nums">
                  {s.soLan} lần · {s.soLuong} sp · lần cuối {ngay(s.lanCuoi)}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* TỪNG ĐƠN */}
      <section>
        <h4 className="text-muted-foreground mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase">
          <ShoppingBag className="size-3.5" /> Từng đơn ({ls.don.length})
        </h4>
        <ol className="space-y-2">
          {ls.don.map((d, i) => (
            <TheDon key={d.id} d={d} moSan={i < 2} />
          ))}
        </ol>
      </section>

      {ls.taiMua.length > 0 && (
        <section>
          <h4 className="text-muted-foreground mb-1.5 text-[11px] font-semibold uppercase">Tái mua ghi tay trong CRM</h4>
          <ul className="divide-y rounded-lg border">
            {ls.taiMua.map((m) => (
              <li key={m.id} className="flex items-start gap-2 px-2.5 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block">{m.sanPham}</span>
                  <span className="text-muted-foreground text-xs">
                    {ngay(m.luc)}
                    {m.boi ? ` · ${m.boi}` : ""}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{formatMoney(m.tien)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function O({
  Icon,
  nhan,
  giaTri,
  phu,
  dam,
}: {
  Icon: React.ComponentType<{ className?: string }>;
  nhan: string;
  giaTri: string;
  phu?: string;
  dam?: boolean;
}) {
  return (
    <div className={cn("rounded-lg border p-2.5", dam && "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30")}>
      <p className="text-muted-foreground flex items-center gap-1 text-[11px] font-medium">
        <Icon className="size-3.5" /> {nhan}
      </p>
      <p className={cn("mt-0.5 text-base leading-tight font-bold tabular-nums", dam && "text-emerald-700 dark:text-emerald-300")}>{giaTri}</p>
      {phu && <p className="text-muted-foreground mt-0.5 text-[11px]">{phu}</p>}
    </div>
  );
}

function TheDon({ d, moSan }: { d: DonLichSu; moSan: boolean }) {
  const [mo, setMo] = useState(moSan);
  const tt = SHIPPING_META[d.trangThai];
  const huy = d.trangThai === "huy" || d.trangThai === "tra_hang";
  return (
    <li className={cn("bg-card overflow-hidden rounded-lg border border-l-4", VIEN_TT[d.trangThai])}>
      <button
        type="button"
        onClick={() => setMo((x) => !x)}
        aria-expanded={mo}
        className="flex w-full items-start gap-2 px-3 py-2.5 text-left pointer-coarse:min-h-12"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-semibold tabular-nums">{ngay(d.luc)}</span>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", MAU_TT[d.trangThai])}>{tt?.label ?? d.trangThai}</span>
          </span>
          <span className={cn("mt-0.5 block text-xs", mo ? "text-muted-foreground" : "line-clamp-1")}>
            {d.hang.length ? d.hang.map((h) => `${h.ten}${h.soLuong > 1 ? ` ×${h.soLuong}` : ""}`).join(" · ") : "Không có chi tiết sản phẩm"}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <span className={cn("text-sm font-bold tabular-nums", huy && "text-muted-foreground line-through")}>{formatMoney(d.tienHang)}</span>
          <ChevronDown className={cn("text-muted-foreground mt-0.5 size-4 transition-transform", mo && "rotate-180")} aria-hidden />
        </span>
      </button>

      {mo && (
        <div className="space-y-2 border-t px-3 py-2.5">
          {d.hang.length > 0 && (
            <table className="w-full text-sm">
              <thead className="text-muted-foreground text-left text-[11px]">
                <tr>
                  <th className="pb-1 font-medium">Sản phẩm</th>
                  <th className="pb-1 text-right font-medium">SL × đơn giá</th>
                  <th className="pb-1 text-right font-medium">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="align-top">
                {d.hang.map((h, i) => (
                  <tr key={i} className="border-border/50 border-t">
                    <td className="py-1.5 pr-2">
                      <span className="block leading-snug">{h.ten}</span>
                      {h.ma && <span className="text-muted-foreground font-mono text-[10px]">{h.ma}</span>}
                    </td>
                    <td className="py-1.5 text-right text-xs whitespace-nowrap tabular-nums">
                      {h.soLuong} × {h.donGia ? formatMoney(h.donGia) : "quà"}
                    </td>
                    <td className="py-1.5 pl-2 text-right whitespace-nowrap tabular-nums">{formatMoney(h.thanhTien)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <dl className="bg-muted/40 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 rounded-md p-2 text-xs tabular-nums">
            {d.chietKhau > 0 && (
              <>
                <dt className="text-muted-foreground">Chiết khấu</dt>
                <dd className="text-right text-rose-600">−{formatMoney(d.chietKhau)}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Tiền hàng</dt>
            <dd className="text-right font-semibold">{formatMoney(d.tienHang)}</dd>
            {d.phiShip > 0 && (
              <>
                <dt className="text-muted-foreground">Phí ship khách trả</dt>
                <dd className="text-right">{formatMoney(d.phiShip)}</dd>
              </>
            )}
            <dt className="text-muted-foreground">COD thu hộ</dt>
            <dd className="text-right font-semibold">{formatMoney(d.cod)}</dd>
          </dl>
          <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
            {d.ma && <span className="font-mono">#{d.ma}</span>}
            <span>lên {gio(d.luc)} {ngay(d.luc)}</span>
            {d.guiLuc && <span>gửi {ngay(d.guiLuc)}</span>}
            {d.nguoiBan && (
              <span className="inline-flex items-center gap-1">
                <User className="size-3" /> {d.nguoiBan}
              </span>
            )}
            {d.hangVc && (
              <span className="inline-flex items-center gap-1">
                <Truck className="size-3" /> {d.hangVc}
                {d.vanDon ? ` · ${d.vanDon}` : ""}
              </span>
            )}
          </div>
          {d.theoDoi && (
            <a
              href={d.theoDoi}
              target="_blank"
              rel="noreferrer"
              className="text-primary inline-flex items-center gap-1 text-xs font-medium hover:underline pointer-coarse:min-h-10"
            >
              <ExternalLink className="size-3.5" /> Theo dõi đơn trên Nhanh
            </a>
          )}
        </div>
      )}
    </li>
  );
}
