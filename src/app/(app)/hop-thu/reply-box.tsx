"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, LoaderCircle, SendHorizontal, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { goiYKyTuTat, thayBienTinNhan, type BienTinNhan } from "@/lib/tin-nhan-nhanh";
import { cn } from "@/lib/utils";
import { chuConLai, type CuaSoNhan } from "@/lib/inbox-tiem-nang-thuan";
import { demLuotDung } from "./tin-nhan-nhanh-actions";
import { TinNhanNhanh, type MauNhanh } from "./tin-nhan-nhanh";
import { ThuVienAnh } from "./thu-vien-anh";

const TOI_DA_ANH = 10;

/**
 * Thu nhỏ ảnh chụp điện thoại (3–5 MB, 4000px) về cạnh dài 1600px JPEG trước khi tải —
 * gửi nhanh hơn hẳn qua 4G, khách xem trên Messenger cũng không cần hơn. Ảnh nhỏ sẵn
 * hoặc trình duyệt không hỗ trợ thì gửi nguyên bản.
 */
async function nenAnh(f: File): Promise<File> {
  if (f.size < 1.5 * 1024 * 1024 || f.type === "image/gif") return f;
  try {
    const bmp = await createImageBitmap(f);
    const tile = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * tile);
    c.height = Math.round(bmp.height * tile);
    c.getContext("2d")?.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
    if (!blob) return f;
    return new File([blob], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return f;
  }
}

/**
 * Ô trả lời khách — gửi qua page. ENTER là gửi (sếp 15/09/2026: "sửa nút gửi thành
 * Enter thôi"), Shift+Enter xuống dòng — giống Messenger/Zalo mà sale quen tay.
 *
 * 21/09/2026 — TIN NHẮN NHANH: bấm tia chớp hoặc gõ "/" khi ô còn trống.
 *
 * 28/09/2026 — MỘT DÒNG KIỂU PANCAKE (chủ: "chỉ cần 1 dòng thôi") + GỬI ẢNH:
 * [⚡] [ô nhập bo tròn, tự cao theo chữ] [ảnh] [gửi]. Ảnh chọn từ máy (hoặc dán Ctrl+V)
 * hiện thành hàng xem trước phía trên; bấm gửi là gửi ảnh trước rồi đến chữ.
 */
export function ReplyBox({
  conversationId,
  projectId,
  mauNhanh,
  bien,
  toiLaAi,
  laQuanLy,
  cuaSo,
  linkFacebook,
}: {
  conversationId: number;
  projectId: number;
  mauNhanh: MauNhanh[];
  bien: BienTinNhan;
  toiLaAi: number;
  laQuanLy: boolean;
  /** Khung còn nhắn lại được, tính từ tin cuối của khách (03/12/2026, lib/inbox-tiem-nang-thuan.ts). */
  cuaSo?: CuaSoNhan | null;
  /** Link mở hội thoại trên Hộp thư Facebook — hiện kèm dòng nhắc khi khách im quá 24 giờ. */
  linkFacebook?: string | null;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  // Ảnh chờ gửi: tệp từ máy (`tep`) hoặc ảnh chọn từ thư viện "Ảnh gần đây" (`url`).
  const [anh, setAnh] = useState<{ tep?: File; url?: string; xem: string }[]>([]);
  const [moThuVien, setMoThuVien] = useState(false);
  const [dangGui, setDangGui] = useState(false);
  const [moNhanh, setMoNhanh] = useState(false);
  const [chiSoLenh, setChiSoLenh] = useState(0);
  // GỢI Ý AI (28/09/2026, lib/ai/goi-y-tra-loi.ts): bấm ✨ → 2–3 phương án, bấm để chèn.
  const [goiY, setGoiY] = useState<{ noiDung: string; ghiChu: string }[] | null>(null);
  const [dangGoiY, setDangGoiY] = useState(false);
  const oNhap = useRef<HTMLTextAreaElement>(null);
  const oTep = useRef<HTMLInputElement>(null);

  // Ô nhập tự cao theo nội dung (1 → 5 dòng) — một dòng lúc trống như Pancake.
  useEffect(() => {
    const el = oNhap.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  // Dọn ảnh xem trước khi rời hội thoại.
  const anhRef = useRef(anh);
  useEffect(() => {
    anhRef.current = anh;
  }, [anh]);
  useEffect(() => () => anhRef.current.forEach((a) => a.tep && URL.revokeObjectURL(a.xem)), []);

  function themAnh(ds: File[]) {
    const hop = ds.filter((f) => f.type.startsWith("image/"));
    if (hop.length < ds.length) toast.error("Chỉ gửi được tệp ảnh.");
    setAnh((cu) => {
      const con = TOI_DA_ANH - cu.length;
      if (hop.length > con) toast.error(`Mỗi lần gửi tối đa ${TOI_DA_ANH} ảnh.`);
      return [...cu, ...hop.slice(0, Math.max(0, con)).map((tep) => ({ tep, xem: URL.createObjectURL(tep) }))];
    });
  }

  /**
   * Chèn câu mẫu TẠI CON TRỎ, không đè phần đang gõ: người bán hay gõ nửa câu riêng
   * rồi mới dán bảng giá vào giữa. Thêm dấu cách nếu chèn ngay sau một chữ.
   */
  function chen(noi: string, anhMau: string[] = []) {
    // Ảnh của mẫu tin nhanh → hàng chờ gửi (giống Pancake: chọn mẫu là có cả chữ lẫn ảnh).
    if (anhMau.length) {
      setAnh((cu) => [
        ...cu,
        ...anhMau
          .filter((u) => !cu.some((a) => a.url === u))
          .slice(0, Math.max(0, TOI_DA_ANH - cu.length))
          .map((u) => ({ url: u, xem: u })),
      ]);
    }
    // Đang gõ lệnh "/ký tự tắt" → thay cả lệnh bằng nội dung mẫu.
    if (/^\/\S*$/.test(text)) {
      setText(noi);
      requestAnimationFrame(() => {
        oNhap.current?.focus();
        oNhap.current?.setSelectionRange(noi.length, noi.length);
      });
      return;
    }
    const el = oNhap.current;
    const dau = el?.selectionStart ?? text.length;
    const cuoi = el?.selectionEnd ?? text.length;
    const truoc = text.slice(0, dau);
    const sau = text.slice(cuoi);
    const dem = truoc && !/\s$/.test(truoc) ? " " : "";
    setText(truoc + dem + noi + sau);
    const viTri = (truoc + dem + noi).length;
    // Đợi React vẽ xong giá trị mới rồi mới đặt con trỏ — đặt sớm thì bị ghi đè.
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(viTri, viTri);
    });
  }

  function cauLoi(loi: string) {
    // Lỗi từ Pancake/Facebook là mã kỹ thuật — dịch sang việc sale làm được tiếp.
    return loi === "qua_24h"
      ? "Ngoài khung cho phép nhắn lại — Facebook không cho gửi. Gọi / Zalo theo SĐT hoặc chờ khách nhắn lại."
      : /pancake_http_5|pancake_han_che|timeout|aborted/i.test(loi)
        ? "Pancake đang lỗi hoặc quá tải — tin CHƯA gửi. Chờ 1–2 phút rồi bấm gửi lại."
        : /not found|khong_thay/i.test(loi)
          ? "Không tìm thấy hội thoại này bên Pancake — khách có thể đã chặn page hoặc hội thoại quá cũ."
          : loiTiengViet(loi, undefined, `Không gửi được — thử lại. (${loi.slice(0, 80)})`);
  }

  async function gui() {
    const t = text.trim();
    if (!t && anh.length === 0) return;
    setDangGui(true);
    try {
      // Ảnh trước, chữ sau — như Messenger: khách thấy ảnh rồi mới đến lời giải thích.
      if (anh.length > 0) {
        const fd = new FormData();
        fd.append("conversationId", String(conversationId));
        for (const a of anh) {
          if (a.tep) fd.append("anh", await nenAnh(a.tep));
          else if (a.url) fd.append("url", a.url);
        }
        const res = await fetch("/api/hop-thu/gui-anh", { method: "POST", body: fd });
        const d = await res.json().catch(() => null);
        if (!res.ok) {
          toast.error(cauLoi(String(d?.error ?? res.status)), { duration: 7000 });
          return;
        }
        anh.forEach((a) => a.tep && URL.revokeObjectURL(a.xem));
        setAnh([]);
      }
      if (t) {
        const res = await fetch("/api/fb/reply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ conversationId, text: t }),
        });
        const d = await res.json().catch(() => null);
        if (!res.ok) {
          toast.error(cauLoi(String(d?.error ?? res.status)), { duration: 7000 });
          return;
        }
        setText("");
      }
      router.refresh();
    } catch {
      toast.error("Lỗi mạng khi gửi.");
    } finally {
      setDangGui(false);
    }
  }

  async function layGoiY() {
    setDangGoiY(true);
    try {
      const res = await fetch("/api/hop-thu/goi-y", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(d?.message ?? loiTiengViet(d?.error, res.status, "Chưa lấy được gợi ý"));
        return;
      }
      if (!d.goiY?.length) toast.info("AI chưa nghĩ ra gợi ý nào — thử lại.");
      setGoiY(d.goiY ?? []);
    } catch {
      toast.error("Lỗi mạng khi lấy gợi ý.");
    } finally {
      setDangGoiY(false);
    }
  }

  // Lệnh "/ký tự tắt" đang gõ → gợi ý mẫu (goiYKyTuTat: bắt đầu bằng trước, chứa sau).
  const lenh = /^\/(\S*)$/.exec(text);
  const goiYLenh = lenh ? goiYKyTuTat(mauNhanh, lenh[1]) : [];
  function dungMau(m: MauNhanh) {
    chen(thayBienTinNhan(m.noiDung, bien), m.anh);
    void demLuotDung(m.id);
    setChiSoLenh(0);
  }

  const coGiDeGui = text.trim().length > 0 || anh.length > 0;

  return (
    <div className="border-border/75 bg-card/90 border-t px-2 py-1.5">
      {cuaSo && cuaSo.loai !== "tu_do" && (
        <p className={cn("mb-1 text-[11px]", cuaSo.loai === "het" ? "text-rose-600 dark:text-rose-300" : "text-amber-700 dark:text-amber-300")}>
          {cuaSo.loai === "nhan_vien"
            ? `Khách im quá 24 giờ — ${chuConLai(cuaSo.gioCon!)} để nhắn lại: chỉ trả lời 1-1 nối tiếp câu khách hỏi, không gửi tin quảng cáo.`
            : linkFacebook
              ? "Khách im quá 7 ngày — CRM không gửi được nữa. Mở trên Facebook để nhắn, hoặc gọi / Zalo theo SĐT."
              : "Khách im quá 7 ngày — page có thể không gửi được nữa. Gọi / Zalo theo SĐT hoặc chờ khách nhắn lại."}
          {linkFacebook && (
            <>
              {" "}
              <a href={linkFacebook} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                Mở trên Facebook ↗
              </a>
            </>
          )}
        </p>
      )}
      {goiY && goiY.length > 0 && (
        <div className="mb-1.5 space-y-1">
          <div className="text-muted-foreground flex items-center justify-between text-[11px] font-semibold">
            <span className="flex items-center gap-1">
              <Sparkles className="size-3 text-violet-500" aria-hidden /> Gợi ý của AI — bấm để chèn, sửa rồi gửi
            </span>
            <button type="button" onClick={() => setGoiY(null)} aria-label="Đóng gợi ý" className="hover:text-foreground p-0.5">
              <X className="size-3.5" aria-hidden />
            </button>
          </div>
          {goiY.map((g, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setText(g.noiDung);
                setGoiY(null);
                requestAnimationFrame(() => oNhap.current?.focus());
              }}
              className="hover:border-violet-400 hover:bg-violet-50/60 w-full rounded-lg border border-violet-200/70 bg-violet-50/30 px-2.5 py-1.5 text-left text-sm dark:bg-violet-950/20"
            >
              <span className="block whitespace-pre-wrap">{g.noiDung}</span>
              {g.ghiChu && <span className="text-muted-foreground mt-0.5 block text-[11px]">{g.ghiChu}</span>}
            </button>
          ))}
        </div>
      )}
      {anh.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1.5">
          {anh.map((a, i) => (
            <div key={a.xem} className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.xem} alt="" className="size-16 rounded-lg border object-cover" />
              <button
                type="button"
                onClick={() => {
                  if (a.tep) URL.revokeObjectURL(a.xem);
                  setAnh((cu) => cu.filter((_, j) => j !== i));
                }}
                aria-label="Bỏ ảnh này"
                className="bg-foreground/75 text-background absolute -top-1.5 -right-1.5 rounded-full p-0.5"
              >
                <X className="size-3" aria-hidden />
              </button>
            </div>
          ))}
        </div>
      )}
      {goiYLenh.length > 0 && (
        <ul className="bg-card mb-1.5 max-h-64 overflow-y-auto rounded-lg border shadow-sm" role="listbox">
          {goiYLenh.map((m, i) => (
            <li key={m.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => dungMau(m)}
                onMouseEnter={() => setChiSoLenh(i)}
                className={cn(
                  "flex w-full items-center gap-2 px-2.5 py-1.5 text-left",
                  i === chiSoLenh ? "bg-muted" : "hover:bg-muted/60",
                )}
              >
                <span className="shrink-0 text-xs font-semibold">/{m.tieuDe}</span>
                {m.anh.length > 0 && (
                  <span className="text-muted-foreground shrink-0 text-[11px]">🖼 {m.anh.length}</span>
                )}
                <span className="text-muted-foreground min-w-0 truncate text-xs">
                  {m.noiDung || "(chỉ ảnh)"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-1.5">
        <TinNhanNhanh
          projectId={projectId}
          ds={mauNhanh}
          bien={bien}
          toiLaAi={toiLaAi}
          laQuanLy={laQuanLy}
          mo={moNhanh}
          doiMo={setMoNhanh}
          chen={chen}
          conversationId={conversationId}
        />
        <textarea
          ref={oNhap}
          aria-label="Nội dung trả lời khách"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const tep = [...e.clipboardData.files];
            if (tep.length) {
              e.preventDefault();
              themAnh(tep);
            }
          }}
          onKeyDown={(e) => {
            // GÕ "/ký tự tắt" (28/09/2026, như Pancake): hiện gợi ý ngay trên ô soạn tin;
            // ↑↓ chọn, Enter/Tab chèn, Esc bỏ.
            if (goiYLenh.length > 0 && !e.nativeEvent.isComposing) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const d = e.key === "ArrowDown" ? 1 : -1;
                setChiSoLenh((i) => (i + d + goiYLenh.length) % goiYLenh.length);
                return;
              }
              if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
                e.preventDefault();
                dungMau(goiYLenh[Math.min(chiSoLenh, goiYLenh.length - 1)]);
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setText("");
                return;
              }
            }
            // Enter = gửi; Shift+Enter = xuống dòng. Đang gõ tiếng Việt (bộ gõ đang ghép
            // dấu, isComposing) thì Enter là chốt chữ, không gửi.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void gui();
            }
          }}
          rows={1}
          placeholder="Aa…  (/ tin nhanh)"
          className="bg-muted/70 focus:bg-card max-h-[132px] min-h-10 flex-1 resize-none rounded-[1.25rem] border border-transparent px-3.5 py-2 text-base leading-6 outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 md:text-sm"
        />
        <button
          type="button"
          onClick={layGoiY}
          disabled={dangGoiY}
          aria-label="Gợi ý câu trả lời bằng AI"
          title="Gợi ý câu trả lời bằng AI (không tự gửi)"
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-violet-600 hover:bg-violet-50 disabled:opacity-60 dark:hover:bg-violet-950/40"
        >
          {dangGoiY ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Sparkles className="size-5" aria-hidden />}
        </button>
        <input
          ref={oTep}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            themAnh([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => setMoThuVien(true)}
          aria-label="Gửi ảnh"
          title="Gửi ảnh — ảnh gần đây hoặc tải từ máy (dán Ctrl+V cũng được)"
          className="text-muted-foreground hover:text-foreground hover:bg-muted flex size-10 shrink-0 items-center justify-center rounded-full"
        >
          <ImagePlus className="size-5" aria-hidden />
        </button>
        <button
          type="button"
          onClick={gui}
          disabled={dangGui || !coGiDeGui}
          aria-label="Gửi"
          title="Gửi (Enter)"
          className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-full transition-opacity disabled:opacity-40"
        >
          {dangGui ? (
            <LoaderCircle className="size-5 animate-spin" aria-hidden />
          ) : (
            <SendHorizontal className="size-5" aria-hidden />
          )}
        </button>
      </div>
      <ThuVienAnh
        mo={moThuVien}
        doiMo={setMoThuVien}
        conversationId={conversationId}
        conCho={Math.max(0, TOI_DA_ANH - anh.length)}
        taiTuMay={() => oTep.current?.click()}
        chon={(urls) =>
          setAnh((cu) => [
            ...cu,
            ...urls
              .filter((u) => !cu.some((a) => a.url === u))
              .slice(0, TOI_DA_ANH - cu.length)
              .map((u) => ({ url: u, xem: u })),
          ])
        }
      />
    </div>
  );
}
