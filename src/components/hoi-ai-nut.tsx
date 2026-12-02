"use client";

import { useEffect, useRef, useState } from "react";
import { ImageOff, ImagePlus, LoaderCircle, Send, Sparkles, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ANH_BYTE_TOI_DA, BUOC_THU_NHO_HOI, type TheSanPham } from "@/lib/ai/hoi-ai-thuan";
import { thuNhoAnh } from "@/lib/thu-nho-anh";
import type { DeXuat } from "@/lib/ai/de-xuat-thuan";
import { TheDeXuat } from "@/components/the-de-xuat";
import { cn } from "@/lib/utils";

type Luot = { hoi: string; dap: string; id?: number; loi?: boolean; danhGia?: 1 | -1; anh?: string; sanPham?: TheSanPham[]; cheDo?: string; deXuat?: DeXuat[] };

/**
 * Đường dẫn trang CRM trong câu trả lời (01/12/2026 — công cụ CRM trả "trangHoSo", "trangKiemTra"…)
 * thành link bấm được, để nhân viên mở đúng màn kiểm lại số SIMI vừa nói. Chỉ nhận đường dẫn
 * nội bộ bắt đầu bằng "/" thuộc danh sách trang dưới — không biến chữ khác thành link.
 */
const DUONG_DAN =
  /(\/(?:khach-hang|tinh-trang-don|lead)\/\d+|\/(?:khach-can-cham|nhat-ky|dashboard|doanh-so-cua-toi|sale|kho\/tu-van-chuyen)(?:\?[\w=&.-]*)?(?![\w/-]))/g;

function CoDuongDan({ text }: { text: string }) {
  const phan = text.split(DUONG_DAN);
  return (
    <>
      {phan.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} href={p} className="text-primary underline underline-offset-2">
            {p}
          </a>
        ) : (
          p
        ),
      )}
    </>
  );
}

/** Lý do câu này chạy dự phòng, để nhân viên biết vì sao SIMI chỉ hiện nguyên văn trong kho. */
const NHAC_CHE_DO: Record<string, string> = {
  het_credit: "AI đang tạm tắt do hết credit, SIMI chỉ tìm trong kho.",
  chua_co_key: "AI chưa được cài khoá, SIMI chỉ tìm trong kho.",
  het_luot: "Hôm nay bạn đã dùng hết lượt AI, SIMI chỉ tìm trong kho.",
  ai_loi: "AI đang lỗi nên SIMI tạm tìm trong kho.",
};

/** Thẻ sản phẩm dưới câu trả lời: nhìn ảnh để đối chiếu, bấm để hỏi tiếp đúng sản phẩm đó. */
function TheSp({ sp, tatBam, onChon }: { sp: TheSanPham; tatBam: boolean; onChon: () => void }) {
  const [hong, setHong] = useState(false);
  return (
    <button type="button" onClick={onChon} disabled={tatBam} className="hover:bg-muted overflow-hidden rounded-lg border text-left disabled:opacity-60" aria-label={`Hỏi tiếp về ${sp.ten}`}>
      <span className="flex h-24 items-center justify-center bg-white">
        {sp.anh && !hong ? (
          // eslint-disable-next-line @next/next/no-img-element -- ảnh ở máy chủ Nhanh, nhiều nguồn, không qua tối ưu ảnh của Next
          <img src={sp.anh} alt={sp.ten} loading="lazy" referrerPolicy="no-referrer" onError={() => setHong(true)} className="size-full object-contain" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-[11px] text-zinc-500">
            <ImageOff className="size-4" aria-hidden /> Chưa có ảnh
          </span>
        )}
      </span>
      <span className="block space-y-0.5 border-t p-1.5 text-xs">
        <span className="line-clamp-2 font-medium">{sp.ten}</span>
        {sp.ma && <span className="text-muted-foreground block truncate">Mã {sp.ma}</span>}
        {!!sp.giaNhanh && <span className="block">{sp.giaNhanh.toLocaleString("vi-VN")}₫</span>}
      </span>
    </button>
  );
}

const GOI_Y = ["Vitamin D3K2 dùng cho bé mấy tuổi, giá bao nhiêu?", "Khách chê đắt thì trả lời thế nào?", "Hôm nay em nên chăm khách nào trước?"];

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
  const chonTep = useRef<HTMLInputElement>(null);
  const [anh, setAnh] = useState<string | null>(null);
  const spVuaXem = useRef<string | undefined>(undefined);

  async function nhanAnh(tep: File | null | undefined) {
    if (!tep) return;
    if (!tep.type.startsWith("image/")) {
      toast.error("Chỉ gửi được tệp ảnh.");
      return;
    }
    try {
      setAnh(await thuNhoAnh(tep, BUOC_THU_NHO_HOI, ANH_BYTE_TOI_DA));
    } catch {
      toast.error("Không đọc được ảnh này, hãy thử ảnh khác.");
    }
  }

  useEffect(() => {
    cuoi.current?.scrollIntoView({ block: "end" });
  }, [ds, dang, mo]);

  async function gui(noiDung: string) {
    const q = noiDung.trim();
    const anhGui = anh;
    if ((!q && !anhGui) || dang) return;
    setCau("");
    setAnh(null);
    setDang(true);
    // Máy chủ chỉ đọc 4 lượt gần nhất; gửi vừa đủ để yêu cầu kèm ảnh không vượt giới hạn 1 MB của Caddy.
    const lichSu = ds.filter((x) => !x.loi).slice(-4).map((x) => ({ hoi: x.anh ? `[Có gửi ảnh] ${x.hoi}` : x.hoi, dap: x.dap }));
    const hienHoi = q || "Đây là sản phẩm gì?";
    try {
      const r = await fetch("/api/hoi-ai", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cauHoi: q, lichSu, truoc: spVuaXem.current, ...(anhGui ? { anh: anhGui.slice(anhGui.indexOf(",") + 1) } : {}) }),
      });
      const j = await r.json().catch(() => null);
      if (r.ok && j?.ok && j.tiepTheo) spVuaXem.current = j.tiepTheo;
      if (r.ok && j?.ok) setDs((d) => [...d, { hoi: hienHoi, dap: j.traLoi, id: j.id, anh: anhGui ?? undefined, sanPham: j.sanPham, cheDo: j.cheDo, deXuat: j.deXuat }]);
      else setDs((d) => [...d, { hoi: hienHoi, dap: r.status === 413 ? "Ảnh quá lớn, hãy chụp lại gần hơn." : j?.message ?? j?.error ?? "SIMI AI đang lỗi, thử lại sau ít phút.", loi: true, anh: anhGui ?? undefined }]);
    } catch {
      setDs((d) => [...d, { hoi: hienHoi, dap: "Không kết nối được, kiểm tra mạng rồi thử lại.", loi: true, anh: anhGui ?? undefined }]);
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
          className="bg-primary text-primary-foreground hc-press fixed right-3 bottom-[5.5rem] z-40 flex max-md:[body:has([data-chat-mo])_&]:hidden h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold shadow-lg md:right-5 md:bottom-5"
        >
          <Sparkles className="size-4" aria-hidden /> SIMI AI
        </button>
      )}
      {mo && (
        <section
          aria-label="SIMI AI"
          className="bg-card fixed right-2 bottom-[5rem] z-50 flex h-[min(72dvh,600px)] w-[min(26rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border shadow-2xl md:right-5 md:bottom-5"
        >
          <header className="bg-primary text-primary-foreground flex items-center justify-between gap-2 px-3 py-2">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Sparkles className="size-4" aria-hidden /> SIMI AI
            </p>
            <button type="button" onClick={() => setMo(false)} aria-label="Đóng SIMI AI" className="rounded p-1 hover:bg-white/15">
              <X className="size-4" aria-hidden />
            </button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto p-3 text-sm">
            {ds.length === 0 && (
              <div className="space-y-2">
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Hỏi về sản phẩm, cách tư vấn, cách dùng CRM, hoặc gửi ảnh sản phẩm. Không nhập SĐT, CCCD của khách, không gửi ảnh có thông tin cá nhân hay ảnh sức khoẻ của bé.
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
                {l.anh && (
                  // eslint-disable-next-line @next/next/no-img-element -- ảnh tạm trong trình duyệt, không qua máy chủ
                  <img src={l.anh} alt="Ảnh đã gửi" className="ml-auto max-h-32 rounded-lg border object-contain" />
                )}
                <p className="bg-primary/10 ml-6 rounded-lg px-2.5 py-1.5 whitespace-pre-wrap">{l.hoi}</p>
                <p className={cn("rounded-lg px-1 whitespace-pre-wrap", l.loi && "text-destructive")}>
                  <CoDuongDan text={l.dap} />
                </p>
                {l.cheDo && NHAC_CHE_DO[l.cheDo] && <p className="text-muted-foreground px-1 text-xs italic">{NHAC_CHE_DO[l.cheDo]}</p>}
                {l.deXuat?.map((dx, k) => <TheDeXuat key={k} dx={dx} />)}
                {l.sanPham && l.sanPham.length > 0 && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {l.sanPham.map((sp) => (
                      <TheSp key={`${sp.ma ?? ""}|${sp.ten}`} sp={sp} tatBam={dang} onChon={() => gui(`Cho em thông tin về ${sp.ten}${sp.ma ? ` (mã ${sp.ma})` : ""}`)} />
                    ))}
                  </div>
                )}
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
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> SIMI AI đang tra cứu…
              </p>
            )}
            <div ref={cuoi} />
          </div>
          <form
            className="border-t p-2"
            onPaste={(e) => {
              const tep = [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
              if (tep) {
                e.preventDefault();
                void nhanAnh(tep);
              }
            }}
            onSubmit={(e) => {
              e.preventDefault();
              void gui(cau);
            }}
          >
            {anh && (
              <div className="relative mb-1.5 inline-block">
                {/* eslint-disable-next-line @next/next/no-img-element -- ảnh tạm trong trình duyệt, không qua máy chủ */}
                <img src={anh} alt="Ảnh sắp gửi" className="max-h-24 rounded-lg border object-contain" />
                <button type="button" onClick={() => setAnh(null)} aria-label="Bỏ ảnh" className="bg-foreground text-background absolute -top-1.5 -right-1.5 rounded-full p-0.5">
                  <X className="size-3" aria-hidden />
                </button>
              </div>
            )}
            <input
              ref={chonTep}
              type="file"
              accept="image/*"
              hidden
              aria-label="Chọn ảnh sản phẩm"
              onChange={(e) => {
                void nhanAnh(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <div className="flex items-end gap-1.5">
              <Button type="button" size="icon" variant="outline" onClick={() => chonTep.current?.click()} disabled={dang} aria-label="Gửi ảnh sản phẩm" title="Chụp hoặc chọn ảnh sản phẩm">
                <ImagePlus className="size-4" aria-hidden />
              </Button>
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
                placeholder={anh ? "Hỏi gì về ảnh này? (có thể bỏ trống)" : "Nhập câu hỏi…"}
                aria-label="Câu hỏi cho SIMI AI"
                className="max-h-24 min-h-10 resize-none text-sm"
              />
              <Button type="submit" size="icon" disabled={dang || (!cau.trim() && !anh)} aria-label="Gửi câu hỏi">
                <Send className="size-4" aria-hidden />
              </Button>
            </div>
            <p className="text-muted-foreground mt-1 text-[10px]">SIMI AI có thể sai. Kiểm tra lại trước khi tư vấn cho khách.</p>
          </form>
        </section>
      )}
    </>
  );
}
