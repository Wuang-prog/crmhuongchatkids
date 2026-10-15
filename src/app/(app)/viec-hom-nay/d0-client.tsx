"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, Inbox } from "lucide-react";
import { CallButton } from "@/components/call-button";
import { GhiChuNhanh } from "@/components/ghi-chu-nhanh";
import { NutZalo } from "@/components/nut-zalo";
import { GhiNhanhMenu } from "@/components/ghi-nhanh-menu";
import { cn } from "@/lib/utils";
import type { D0, ViecD0 } from "@/lib/viec-d0";

function luc(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}`;
}

/** Một khách D0: gọi · Zalo · ghi chú ngay tại dòng, bấm tên mở trang khách. */
function DongD0({ v, laQuanLy }: { v: ViecD0; laQuanLy: boolean }) {
  return (
    <li className="border-border/60 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-2.5 last:border-b-0">
      <Link href={`/lead/${v.leadId}`} className="min-w-0 grow basis-full hover:underline-offset-2 sm:basis-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{v.ten}</span>
          <span className="text-muted-foreground font-mono text-xs">{v.sdt}</span>
          <span
            className={cn(
              "rounded px-1.5 py-0.5 text-[11px] font-semibold",
              v.daCham
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                : "bg-muted text-muted-foreground",
            )}
          >
            {v.daCham ? "Đã chăm" : "Chưa chăm"}
          </span>
        </div>
        <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 text-xs">
          <span className={cn(v.treNgay > 0 && "font-semibold text-red-600")}>
            {v.treNgay > 0 ? `D0 – Tồn ${v.treNgay} ngày` : "D0 – Về hôm nay"}
          </span>
          <span>Về lúc: {luc(v.nhanLuc)}</span>
          {laQuanLy && <span>Phụ trách: {v.nguoiPhuTrach ?? "Chưa chia"}</span>}
          {v.nguon && <span>Page: {v.nguon}</span>}
          {v.sanPham && <span className="truncate">SP: {v.sanPham}</span>}
        </div>
      </Link>
      <div className="flex items-center gap-1.5">
        <CallButton leadId={v.leadId} phone={v.sdt} size="icon" className="size-10 rounded-full pointer-coarse:size-12" />
        <NutZalo phone={v.sdt} />
        <GhiChuNhanh leadId={v.leadId} iconOnly className="size-10 rounded-full pointer-coarse:size-12" />
        <GhiNhanhMenu leadId={v.leadId} ngu="cham" iconOnly />
        <Link
          href={`/lead/${v.leadId}`}
          aria-label="Mở trang khách"
          title="Mở trang khách"
          className="text-muted-foreground hover:text-foreground inline-flex size-10 items-center justify-center rounded-full pointer-coarse:size-12"
        >
          <ExternalLink className="size-4" aria-hidden />
        </Link>
      </div>
    </li>
  );
}

function DanhSach({ ds, dauTien, laQuanLy, rong }: { ds: ViecD0[]; dauTien: number; laQuanLy: boolean; rong: string }) {
  const [soHien, setSoHien] = useState(dauTien);
  if (ds.length === 0) return <p className="text-muted-foreground px-3 py-3 text-xs">{rong}</p>;
  const con = ds.length - soHien;
  return (
    <>
      <ul>
        {ds.slice(0, soHien).map((v) => (
          <DongD0 key={v.leadId} v={v} laQuanLy={laQuanLy} />
        ))}
      </ul>
      {(con > 0 || soHien > dauTien) && (
        <div className="border-border/60 flex items-center justify-center gap-2 border-t px-3 py-2">
          {con > 0 && (
            <button
              type="button"
              onClick={() => setSoHien((n) => n + 20)}
              className="text-primary hover:bg-primary/10 rounded-lg px-3 py-1.5 text-sm font-semibold pointer-coarse:min-h-11"
            >
              Xem thêm {Math.min(20, con)} khách (còn {con.toLocaleString("vi-VN")})
            </button>
          )}
          {soHien > dauTien && (
            <button
              type="button"
              onClick={() => setSoHien(dauTien)}
              className="text-muted-foreground hover:bg-muted rounded-lg px-3 py-1.5 text-sm font-medium pointer-coarse:min-h-11"
            >
              Thu gọn
            </button>
          )}
        </div>
      )}
    </>
  );
}

/**
 * KHỐI D0 — DATA PAGE ĐẨY VỀ HÔM NAY (03/10/2026). Đứng đầu "Việc cần làm hôm nay": khách mới
 * nhắn page, vào CRM từ 00:00 hôm nay (không theo ngày chia). Số liệu: lib/viec-d0.ts.
 */
export function KhoiD0({ d0, laQuanLy }: { d0: D0; laQuanLy: boolean }) {
  return (
    <div>
      <h2 className="font-heading mb-2 flex items-center gap-2 text-base font-semibold">
        <Inbox className="text-primary size-4" aria-hidden /> D0 · Data page đẩy về hôm nay, đã có lịch sử mua ({d0.homNayTong.toLocaleString("vi-VN")})
        {d0.homNayChuaCham > 0 && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            {d0.homNayChuaCham.toLocaleString("vi-VN")} chưa chăm
          </span>
        )}
      </h2>
      <section className="hc-panel overflow-hidden">
        <DanhSach ds={d0.homNay} dauTien={10} laQuanLy={laQuanLy} rong="Hôm nay chưa có khách page đẩy về mà đã có lịch sử mua hàng." />
        {d0.homNayTong > d0.homNay.length && (
          <p className="text-muted-foreground border-border/60 border-t px-3 py-2 text-xs">
            Tải sẵn {d0.homNay.length} khách (chưa chăm trước) / {d0.homNayTong.toLocaleString("vi-VN")}.
          </p>
        )}
      </section>
    </div>
  );
}
