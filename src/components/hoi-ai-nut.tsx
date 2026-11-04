"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Send, Sparkles, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Luot = { hoi: string; dap: string; id?: number; loi?: boolean; danhGia?: 1 | -1 };

const GOI_Y = ["Vitamin D3K2 dùng cho bé mấy tuổi, giá bao nhiêu?", "Khách chê đắt thì trả lời thế nào?", "Lên đơn Nhanh ở đâu?"];

/**
 * NÚT HỎI AI (05/11/2026): góc dưới bên phải mọi trang, trên điện thoại nằm trên thanh tab. Tải lại trang là cuộc hỏi mới.
 * Giai đoạn này chỉ hỏi sản phẩm + cách dùng CRM, nên nhắc không nhập thông tin khách.
 */
export function HoiAiNut() {
  const [mo, setMo] = useState(false);
  const [ds, setDs] = useState<Luot[]>([]);
  const [cau, setCau] = useState("");
  const [dang, setDang] = useState(false);
  const cuoi = useRef<HTMLDivElement>(null);

  useEffect(() => {
    cuoi.current?.scrollIntoView({ block: "end" });
  }, [ds, dang, mo]);

  async function gui(noiDung: string) {
    const q = noiDung.trim();
    if (!q || dang) return;
    setCau("");
    setDang(true);
    const lichSu = ds.filter((x) => !x.loi).map((x) => ({ hoi: x.hoi, dap: x.dap }));
    try {
      const r = await fetch("/api/hoi-ai", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cauHoi: q, lichSu }),
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.ok) setDs((d) => [...d, { hoi: q, dap: j.traLoi, id: j.id }]);
      else setDs((d) => [...d, { hoi: q, dap: j?.message ?? j?.error ?? "AI đang lỗi, thử lại sau ít phút.", loi: true }]);
    } catch {
      setDs((d) => [...d, { hoi: q, dap: "Không kết nối được, kiểm tra mạng rồi thử lại.", loi: true }]);
    }
    setDang(false);
  }

  async function danhGia(i: number, gt: 1 | -1) {
    const l = ds[i];
    if (!l?.id) return;
    setDs((d) => d.map((x, k) => (k === i ? { ...x, danhGia: gt } : x)));
    await fetch("/api/hoi-ai/danh-gia", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: l.id, danhGia: gt }),
    }).catch(() => {});
  }

  return (
    <>
      {!mo && (
        <button
          type="button"
          onClick={() => setMo(true)}
          className="bg-primary text-primary-foreground hc-press fixed right-3 bottom-[5.5rem] z-40 flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold shadow-lg md:right-5 md:bottom-5"
        >
          <Sparkles className="size-4" aria-hidden /> Hỏi AI
        </button>
      )}
      {mo && (
        <section
          aria-label="Hỏi AI"
          className="bg-card fixed right-2 bottom-[5rem] z-50 flex h-[min(72dvh,600px)] w-[min(26rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border shadow-2xl md:right-5 md:bottom-5"
        >
          <header className="bg-primary text-primary-foreground flex items-center justify-between gap-2 px-3 py-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Sparkles className="size-4" aria-hidden /> Hỏi AI
            </p>
            <button type="button" onClick={() => setMo(false)} aria-label="Đóng Hỏi AI" className="rounded p-1 hover:bg-white/15">
              <X className="size-4" aria-hidden />
            </button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-3 text-sm">
            {ds.length === 0 && (
              <div className="space-y-2">
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Hỏi về sản phẩm, cách tư vấn hoặc cách dùng CRM. Không nhập SĐT, CCCD hay thông tin riêng của khách vào đây.
                </p>
                {GOI_Y.map((g) => (
                  <button key={g} type="button" onClick={() => gui(g)} className="hover:bg-muted block w-full rounded-lg border px-2.5 py-1.5 text-left text-xs">
                    {g}
                  </button>
                ))}
              </div>
            )}
            {ds.map((l, i) => (
              <div key={i} className="space-y-1.5">
                <p className="bg-primary/10 ml-6 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap">{l.hoi}</p>
                <p className={cn("rounded-lg px-1 whitespace-pre-wrap", l.loi && "text-destructive")}>{l.dap}</p>
                {l.id && (
                  <div className="text-muted-foreground flex items-center gap-1 text-xs">
                    <span>Câu này đúng không?</span>
                    <button type="button" onClick={() => danhGia(i, 1)} aria-label="Trả lời đúng" aria-pressed={l.danhGia === 1} className={cn("rounded p-1.5 hover:bg-muted", l.danhGia === 1 && "text-primary")}>
                      <ThumbsUp className="size-3.5" aria-hidden />
                    </button>
                    <button type="button" onClick={() => danhGia(i, -1)} aria-label="Trả lời sai" aria-pressed={l.danhGia === -1} className={cn("rounded p-1.5 hover:bg-muted", l.danhGia === -1 && "text-destructive")}>
                      <ThumbsDown className="size-3.5" aria-hidden />
                    </button>
                  </div>
                )}
              </div>
            ))}
            {dang && (
              <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> AI đang tra cứu…
              </p>
            )}
            <div ref={cuoi} />
          </div>
          <form
            className="border-t p-2"
            onSubmit={(e) => {
              e.preventDefault();
              void gui(cau);
            }}
          >
            <div className="flex items-end gap-1.5">
              <Textarea
                value={cau}
                onChange={(e) => setCau(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void gui(cau);
                  }
                }}
                rows={1}
                maxLength={1000}
                placeholder="Nhập câu hỏi…"
                aria-label="Câu hỏi cho AI"
                className="max-h-24 min-h-10 resize-none text-sm"
              />
              <Button type="submit" size="icon" disabled={dang || !cau.trim()} aria-label="Gửi câu hỏi">
                <Send className="size-4" aria-hidden />
              </Button>
            </div>
            <p className="text-muted-foreground mt-1 text-[10px]">AI có thể sai. Kiểm tra lại trước khi tư vấn cho khách.</p>
          </form>
        </section>
      )}
    </>
  );
}
