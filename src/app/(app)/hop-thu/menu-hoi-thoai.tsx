"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  Copy,
  Image as AnhIcon,
  LayoutList,
  Menu,
  Pin,
  PinOff,
  Search,
  ShoppingCart,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { laDienThoai, moNganKhach } from "./ngan-khach";
import { UserAvatar } from "@/components/user-avatar";
import { loiTiengViet } from "@/lib/loi-api";
import { cn } from "@/lib/utils";

/**
 * MENU HỘI THOẠI KIỂU PANCAKE (28/09/2026 — chủ gửi ảnh Pancake: nút ≡ ở đầu khung chat
 * mở ngăn bên phải có thông tin khách + "Chọn hành động").
 *
 * Làm những việc CRM làm thật được: ghim hội thoại (riêng từng người), tìm trong hội
 * thoại, sao chép liên kết, mọi hội thoại của người này, ảnh/video đã gửi, thông tin
 * khách, hẹn gọi, lên đơn, giao cho nhân viên. Bỏ "Chặn khách / Báo spam / Tắt thông
 * báo" — mấy việc đó phải làm trên Pancake/Facebook, làm giả ở đây là lừa người dùng.
 */
export function MenuHoiThoai({
  conversationId,
  khachTen,
  khachAvatar = null,
  khachId,
  page,
  leadId,
  daGhim,
  anh,
  children,
}: {
  conversationId: number;
  khachTen: string;
  /** Ảnh đại diện thật (09/10/2026). */
  khachAvatar?: string | null;
  khachId: string | null;
  page: string | null;
  leadId: number | null;
  daGhim: boolean;
  /** Ảnh/video trong các tin đang nạp (mới → cũ). */
  anh: { url: string; video: boolean }[];
  /** Ô giao cho nhân viên CRM (GiaoInline) — dựng ở máy chủ. */
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [xem, setXem] = useState<"menu" | "anh">("menu");
  const [ghim, setGhim] = useState(daGhim);
  const [dang, setDang] = useState(false);
  const [timMo, setTimMo] = useState(false);

  async function doiGhim() {
    setDang(true);
    try {
      const res = await fetch("/api/hop-thu/ghim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, ghim: !ghim }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        toast.error(loiTiengViet(d?.error, res.status, "Chưa ghim được"));
        return;
      }
      toast.success(ghim ? "Đã bỏ ghim hội thoại" : "Đã ghim — khách nằm đầu danh sách của bạn");
      setGhim(!ghim);
      router.refresh();
    } catch {
      toast.error("Lỗi mạng — chưa ghim được.");
    } finally {
      setDang(false);
    }
  }

  async function saoChep() {
    const url = `${window.location.origin}/hop-thu?c=${conversationId}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Đã sao chép liên kết hội thoại");
    } catch {
      toast.info(url);
    }
  }

  const dong = () => {
    setMo(false);
    setXem("menu");
  };
  const toiPanel = (id: string, tab?: "thong-tin" | "tao-don") => {
    dong();
    // Điện thoại: bảng khách nằm trong ngăn "Lên đơn / Hẹn gọi" (ngan-khach.tsx, 02/12/2026).
    if (moNganKhach({ tab: tab ?? "thong-tin", muc: id === "ho-so-khach" || id === "ghi-chu" ? id : undefined })) return;
    setTimeout(
      () => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }),
      250,
    );
  };

  const muc =
    "hover:bg-muted/60 flex w-full items-center gap-3.5 px-5 py-3 text-left text-[15px] disabled:opacity-60";
  const bieuTuong = "text-muted-foreground size-5 shrink-0";

  return (
    <>
      <button
        type="button"
        onClick={() => setMo(true)}
        aria-label="Menu hội thoại"
        title="Menu hội thoại"
        className="text-muted-foreground hover:text-foreground hover:bg-muted flex size-8 shrink-0 items-center justify-center rounded-md"
      >
        <Menu className="size-5" aria-hidden />
      </button>
      {timMo && <TimTrongHoiThoai dong={() => setTimMo(false)} />}
      <Sheet open={mo} onOpenChange={(v: boolean) => (v ? setMo(true) : dong())}>
        <SheetContent side="right" className="w-[82vw] gap-0 overflow-y-auto p-0 sm:max-w-sm">
          {xem === "anh" ? (
            <>
              <div className="flex items-center gap-2 border-b px-3 py-3">
                <button
                  type="button"
                  onClick={() => setXem("menu")}
                  aria-label="Quay lại"
                  className="hover:bg-muted rounded-md p-1"
                >
                  <ChevronLeft className="size-5" aria-hidden />
                </button>
                <SheetTitle className="text-base">Ảnh / Video</SheetTitle>
              </div>
              {anh.length === 0 ? (
                <p className="text-muted-foreground p-5 text-sm">
                  Chưa có ảnh/video trong các tin gần đây.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-1 p-1">
                  {anh.map((a, i) => (
                    <a
                      key={i}
                      href={a.url}
                      target="_blank"
                      rel="noreferrer"
                      className="relative block aspect-square overflow-hidden rounded"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.url} alt="" loading="lazy" className="size-full object-cover" />
                      {a.video && (
                        <span className="absolute inset-0 flex items-center justify-center bg-black/25 text-xl text-white">
                          ▶
                        </span>
                      )}
                    </a>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="bg-muted/40 px-4 pt-4 pb-3">
                <div className="flex items-center gap-3">
                  <UserAvatar name={khachTen} src={khachAvatar} className="size-12 shrink-0 text-sm" />
                  <div className="min-w-0">
                    <SheetTitle className="truncate text-lg">{khachTen}</SheetTitle>
                    <p className="text-muted-foreground truncate text-xs">
                      {page ?? ""}
                      {khachId ? ` · ID: ${khachId}` : ""}
                    </p>
                  </div>
                </div>
                {/* Ba nút nhanh như hàng ô vuông của Pancake. */}
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    {
                      nhan: "Tìm kiếm",
                      Icon: Search,
                      bam: () => {
                        dong();
                        setTimMo(true);
                      },
                    },
                    { nhan: ghim ? "Bỏ ghim" : "Ghim", Icon: ghim ? PinOff : Pin, bam: doiGhim },
                    { nhan: "Sao chép", Icon: Copy, bam: saoChep },
                  ].map(({ nhan, Icon, bam }) => (
                    <button
                      key={nhan}
                      type="button"
                      disabled={dang}
                      onClick={bam}
                      className="bg-card hover:bg-card/70 flex flex-col items-center gap-1 rounded-xl py-2.5 text-xs shadow-sm disabled:opacity-60"
                    >
                      <Icon className="size-5" aria-hidden />
                      {nhan}
                    </button>
                  ))}
                </div>
                {children && (
                  <div className="bg-card mt-3 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm shadow-sm">
                    <span className="text-muted-foreground text-xs font-semibold">Giao cho</span>
                    {children}
                  </div>
                )}
              </div>
              <p className="text-muted-foreground px-5 pt-4 pb-1 text-xs font-semibold tracking-wide uppercase">
                Chọn hành động
              </p>
              <nav className="pb-[max(1rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  className={muc}
                  onClick={() => {
                    dong();
                    setTimMo(true);
                  }}
                >
                  <Search className={bieuTuong} aria-hidden /> Tìm trong hội thoại
                </button>
                <button type="button" className={muc} disabled={dang} onClick={doiGhim}>
                  {ghim ? (
                    <PinOff className={bieuTuong} aria-hidden />
                  ) : (
                    <Pin className={cn(bieuTuong, "fill-current")} aria-hidden />
                  )}
                  {ghim ? "Bỏ ghim hội thoại" : "Ghim hội thoại"}
                </button>
                <button type="button" className={muc} onClick={saoChep}>
                  <Copy className={bieuTuong} aria-hidden /> Sao chép liên kết hội thoại
                </button>
                <Link
                  href={`/hop-thu?q=${encodeURIComponent(khachTen)}`}
                  className={muc}
                  onClick={dong}
                >
                  <LayoutList className={bieuTuong} aria-hidden /> Tất cả hội thoại người này
                </Link>
                <button type="button" className={muc} onClick={() => setXem("anh")}>
                  <AnhIcon className={bieuTuong} aria-hidden /> Ảnh / Video
                  <span className="text-muted-foreground ml-auto text-xs">{anh.length}</span>
                </button>
                <button type="button" className={muc} onClick={() => toiPanel("ho-so-khach")}>
                  <UserRound className={bieuTuong} aria-hidden /> Thông tin khách hàng
                </button>
                {leadId ? (
                  <>
                    <Link href={`/lead/${leadId}`} className={muc} onClick={dong}>
                      <AlarmClock className={bieuTuong} aria-hidden /> Hẹn gọi nhắc nhở
                    </Link>
                    {/* Điện thoại: lên đơn NGAY trong ngăn (tab Tạo đơn); màn lớn: sang trang khách như cũ. */}
                    <Link
                      href={`/lead/${leadId}?lenDon=1`}
                      className={muc}
                      onClick={(e) => {
                        if (laDienThoai()) {
                          e.preventDefault();
                          toiPanel("tao-don", "tao-don");
                        } else dong();
                      }}
                    >
                      <ShoppingCart className={bieuTuong} aria-hidden /> Lên đơn
                    </Link>
                  </>
                ) : (
                  <button type="button" className={muc} onClick={() => toiPanel("ho-so-khach")}>
                    <ShoppingCart className={bieuTuong} aria-hidden /> Lên đơn / hẹn gọi
                    <span className="text-muted-foreground ml-auto text-xs">nhập SĐT trước</span>
                  </button>
                )}
              </nav>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

/**
 * TÌM TRONG HỘI THOẠI — dò trên các tin ĐANG HIỆN (60 tin gần nhất), nhảy tới từng tin
 * khớp và tô sáng. Dò bằng DOM vì tin đã nằm sẵn trên trang, không cần gọi máy chủ.
 */
function TimTrongHoiThoai({ dong }: { dong: () => void }) {
  const [tu, setTu] = useState("");
  const [ketQua, setKetQua] = useState<HTMLElement[]>([]);
  const [i, setI] = useState(0);

  function toi(ds: HTMLElement[], j: number) {
    document
      .querySelectorAll("[data-tin-khop]")
      .forEach((el) => el.removeAttribute("data-tin-khop"));
    const el = ds[j];
    if (!el) return;
    el.setAttribute("data-tin-khop", "");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function tim(v: string) {
    setTu(v);
    const k = v.trim().toLowerCase();
    // Tin xếp MỚI→CŨ trong DOM (khung dùng flex-col-reverse) — kết quả đầu là tin mới nhất.
    const ds = k
      ? [...document.querySelectorAll<HTMLElement>("[id^='tin-']")].filter((el) =>
          (el.textContent ?? "").toLowerCase().includes(k),
        )
      : [];
    setKetQua(ds);
    setI(0);
    toi(ds, 0);
  }

  const buoc = (d: number) => {
    if (ketQua.length === 0) return;
    const j = (i + d + ketQua.length) % ketQua.length;
    setI(j);
    toi(ketQua, j);
  };

  return (
    <div className="bg-card fixed inset-x-2 top-2 z-40 flex items-center gap-1.5 rounded-xl border p-1.5 shadow-lg md:absolute md:inset-x-2 md:top-12">
      <Search className="text-muted-foreground ml-1 size-4 shrink-0" aria-hidden />
      <input
        autoFocus
        value={tu}
        onChange={(e) => tim(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") buoc(e.shiftKey ? -1 : 1);
          if (e.key === "Escape") dong();
        }}
        placeholder="Tìm trong hội thoại…"
        className="min-w-0 flex-1 bg-transparent py-1 text-base outline-none md:text-sm"
      />
      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
        {tu.trim() ? `${ketQua.length ? i + 1 : 0}/${ketQua.length}` : ""}
      </span>
      <button type="button" onClick={() => buoc(1)} aria-label="Tin cũ hơn" className="hover:bg-muted rounded p-1">
        <ChevronUp className="size-4" aria-hidden />
      </button>
      <button type="button" onClick={() => buoc(-1)} aria-label="Tin mới hơn" className="hover:bg-muted rounded p-1">
        <ChevronDown className="size-4" aria-hidden />
      </button>
      <button
        type="button"
        onClick={() => {
          document
            .querySelectorAll("[data-tin-khop]")
            .forEach((el) => el.removeAttribute("data-tin-khop"));
          dong();
        }}
        aria-label="Đóng tìm kiếm"
        className="hover:bg-muted rounded p-1"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
