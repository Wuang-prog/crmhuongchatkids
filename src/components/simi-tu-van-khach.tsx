"use client";

import { useState } from "react";
import { Copy, LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { TheDeXuat } from "@/components/the-de-xuat";
import type { DeXuat } from "@/lib/ai/de-xuat-thuan";

type KetQua = {
  tomTat: string;
  goiYSanPham: { ten: string; lyDo: string }[];
  tinNhan: string;
  kichBanGoi: string[];
  deXuat: DeXuat[];
};

async function chep(s: string) {
  try {
    await navigator.clipboard.writeText(s);
    toast.success("Đã chép.");
  } catch {
    toast.error("Không chép được, hãy bôi đen để chép.");
  }
}

/**
 * NÚT "SIMI TƯ VẤN KHÁCH NÀY" (agent giai đoạn 2, 01/12/2026, lib/ai/tu-van-khach.ts) ở hồ sơ khách.
 * Bấm mới gọi AI (mỗi lần ~vài giây, tính vào lượt SIMI trong ngày). Tin nhắn chỉ để chép, không tự gửi.
 */
export function SimiTuVanKhach({ leadId }: { leadId: number }) {
  const [dang, setDang] = useState(false);
  const [kq, setKq] = useState<KetQua | null>(null);

  async function hoi() {
    setDang(true);
    try {
      const r = await fetch("/api/hoi-ai/tu-van-khach", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ leadId }),
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.ok) setKq(j);
      else toast.error(j?.message ?? "SIMI đang lỗi, thử lại sau ít phút.");
    } catch {
      toast.error("Không kết nối được, thử lại.");
    }
    setDang(false);
  }

  return (
    <section className="hc-panel space-y-2 border p-3 text-sm" aria-label="SIMI tư vấn khách">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-semibold">
          <Sparkles className="text-primary size-4" aria-hidden /> SIMI tư vấn khách này
        </p>
        <Button type="button" size="sm" variant={kq ? "outline" : "default"} onClick={hoi} disabled={dang} className="pointer-coarse:min-h-11">
          {dang ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Sparkles className="size-3.5" aria-hidden />}
          {dang ? "SIMI đang đọc hồ sơ…" : kq ? "Soạn lại" : "Nhờ SIMI chuẩn bị"}
        </Button>
      </div>
      {!kq && !dang && (
        <p className="text-muted-foreground text-xs">
          SIMI đọc lịch sử mua và ghi chú, tóm tắt khách, gợi ý sản phẩm trong kho, soạn sẵn tin nhắn và kịch bản gọi. Bạn sửa rồi tự gửi.
        </p>
      )}
      {kq && (
        <div className="space-y-3">
          <p className="leading-relaxed whitespace-pre-wrap">{kq.tomTat}</p>
          {kq.goiYSanPham.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-1 text-xs font-medium">Nên gợi ý</p>
              <ul className="space-y-1">
                {kq.goiYSanPham.map((g) => (
                  <li key={g.ten}>
                    <b>{g.ten}</b> <span className="text-muted-foreground">— {g.lyDo}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <p className="text-muted-foreground text-xs font-medium">Tin nhắn soạn sẵn</p>
              <button type="button" onClick={() => chep(kq.tinNhan)} className="text-primary inline-flex items-center gap-1 text-xs pointer-coarse:min-h-11">
                <Copy className="size-3.5" aria-hidden /> Chép
              </button>
            </div>
            <p className="bg-muted/50 rounded-lg p-2 whitespace-pre-wrap">{kq.tinNhan}</p>
          </div>
          {kq.kichBanGoi.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-1 text-xs font-medium">Kịch bản gọi</p>
              <ol className="list-decimal space-y-0.5 pl-5">
                {kq.kichBanGoi.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ol>
            </div>
          )}
          {kq.deXuat.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-muted-foreground text-xs font-medium">SIMI đề xuất lưu (bấm Đồng ý mới lưu)</p>
              {kq.deXuat.map((dx, i) => (
                <TheDeXuat key={`${i}-${dx.loai}`} dx={dx} />
              ))}
            </div>
          )}
          <p className="text-muted-foreground text-[10px]">SIMI có thể sai. Đọc lại trước khi gửi khách.</p>
        </div>
      )}
    </section>
  );
}
