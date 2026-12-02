"use client";

import Link from "next/link";
import { BellRing, MonitorSmartphone, Zap } from "lucide-react";
import { HuongDanCai, NutCaiApp, useKieuCai } from "@/components/cai-app";

export function TrangCaiAppClient({ link, qrSvg }: { link: string; qrSvg: string }) {
  const kieu = useKieuCai();
  return (
    <main className="bg-background min-h-dvh px-4 py-8">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- next/image đang tắt (images.unoptimized) */}
          <img src="/icons/icon-192.png" alt="" width={72} height={72} className="rounded-2xl shadow-md" />
          <h1 className="font-heading text-2xl font-bold">Cài app HC Kids CRM</h1>
          <p className="text-muted-foreground text-sm">Dùng CRM như một ứng dụng trên điện thoại, máy tính bảng, máy tính.</p>
        </div>

        <ul className="grid grid-cols-3 gap-2 text-center text-xs">
          <li className="bg-card border-border rounded-xl border p-3">
            <Zap className="text-primary mx-auto mb-1 size-5" aria-hidden />
            Mở 1 chạm
          </li>
          <li className="bg-card border-border rounded-xl border p-3">
            <MonitorSmartphone className="text-primary mx-auto mb-1 size-5" aria-hidden />
            Toàn màn hình
          </li>
          <li className="bg-card border-border rounded-xl border p-3">
            <BellRing className="text-primary mx-auto mb-1 size-5" aria-hidden />
            Thông báo tin khách
          </li>
        </ul>

        <div className="bg-card border-border space-y-4 rounded-2xl border p-4 shadow-sm">
          {kieu !== "ios" && kieu !== "trong-app" && <NutCaiApp className="w-full" />}
          {kieu && kieu !== "co-the" && <HuongDanCai kieu={kieu} />}
        </div>

        {/* Mở trên máy tính → quét mã bằng điện thoại để cài trên điện thoại. */}
        <div className="bg-card border-border flex items-center gap-4 rounded-2xl border p-4">
          <div
            className="size-28 shrink-0 rounded-lg bg-white p-1 [&_svg]:size-full"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
            role="img"
            aria-label="Mã QR trang cài app"
          />
          <div className="min-w-0 space-y-1 text-sm">
            <p className="font-semibold">Cài trên điện thoại khác</p>
            <p className="text-muted-foreground text-xs">
              Quét mã bằng camera điện thoại (iPhone: mở bằng Safari), hoặc gửi link:
            </p>
            <p className="font-mono text-xs break-all">{link}</p>
          </div>
        </div>

        <p className="text-center text-sm">
          <Link href="/" className="text-primary font-semibold hover:underline">
            Vào CRM →
          </Link>
        </p>
      </div>
    </main>
  );
}
