"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, LoaderCircle, Pencil, Plus, Trash2, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { cn } from "@/lib/utils";
import {
  ANH_TOI_DA,
  BIEN_HO_TRO,
  CHU_DE_TOI_DA,
  NOI_DUNG_TOI_DA,
  TIEU_DE_TOI_DA,
  locTinNhanNhanh,
  thayBienTinNhan,
  type BienTinNhan,
} from "@/lib/tin-nhan-nhanh";
import {
  demLuotDung,
  luuTinNhanNhanh,
  nhapMauTuPancake,
  xoaTinNhanNhanh,
} from "./tin-nhan-nhanh-actions";
import { ThuVienAnh } from "./thu-vien-anh";

export type MauNhanh = {
  id: number;
  /** Ký tự tắt — gõ "/" + ký tự tắt ở ô soạn tin. */
  tieuDe: string;
  noiDung: string;
  chuDe: string | null;
  /** Ảnh gửi kèm (link content.pancake.vn). */
  anh: string[];
  nguoiTao: number;
  tacGia: string | null;
};

/**
 * TIN NHẮN NHANH — câu trả lời lưu sẵn (21/09/2026), làm lại GIỐNG PANCAKE 28/09/2026 (chủ
 * gửi ảnh bảng mẫu câu Pancake): mỗi mẫu có KÝ TỰ TẮT, CHỦ ĐỀ, NỘI DUNG và NHIỀU ẢNH.
 * Chọn mẫu = chèn chữ vào ô soạn tin + đưa ảnh vào hàng chờ gửi — KHÔNG gửi thẳng: người
 * bán nhìn câu hoàn chỉnh (đã thay {ten}, {sale}) rồi mới bấm gửi.
 * Gõ "/ký tự tắt" ngay trong ô soạn tin cũng gọi được (xem reply-box.tsx).
 * Mẫu lưu theo JOB; ai trong job cũng thêm được, SỬA/XOÁ chỉ người tạo hoặc quản lý.
 */
export function TinNhanNhanh({
  projectId,
  conversationId,
  ds,
  bien,
  toiLaAi,
  laQuanLy,
  mo,
  doiMo,
  chen,
}: {
  projectId: number;
  conversationId: number;
  ds: MauNhanh[];
  bien: BienTinNhan;
  toiLaAi: number;
  laQuanLy: boolean;
  mo: boolean;
  doiMo: (v: boolean) => void;
  chen: (noiDung: string, anh: string[]) => void;
}) {
  const router = useRouter();
  const laDt = useIsMobile();
  const [tu, setTu] = useState("");
  const [chuDe, setChuDe] = useState<string | null>(null);
  const [chiSo, setChiSo] = useState(0);
  /** null = không mở form; 0 = thêm mới; >0 = đang sửa mẫu id đó. */
  const [soan, setSoan] = useState<number | null>(null);
  const oTim = useRef<HTMLInputElement>(null);

  const dsChuDe = useMemo(
    () => [...new Set(ds.map((m) => m.chuDe?.trim()).filter((x): x is string => !!x))].sort(),
    [ds],
  );
  const loc = useMemo(
    () => locTinNhanNhanh(ds, tu).filter((m) => !chuDe || m.chuDe === chuDe),
    [ds, tu, chuDe],
  );

  function dongMo(v: boolean) {
    if (!v) {
      setTu("");
      setSoan(null);
      setChiSo(0);
    }
    doiMo(v);
  }

  function dung(m: MauNhanh) {
    chen(thayBienTinNhan(m.noiDung, bien), m.anh);
    void demLuotDung(m.id);
    dongMo(false);
  }

  const nut = (
    <button
      type="button"
      title="Tin nhắn nhanh (gõ / + ký tự tắt ở ô soạn tin)"
      aria-label="Tin nhắn nhanh"
      className="text-muted-foreground hover:text-foreground hover:bg-muted flex size-10 shrink-0 items-center justify-center rounded-full"
      onClick={laDt ? () => dongMo(true) : undefined}
    >
      <Zap className="size-5" aria-hidden />
    </button>
  );

  const than = (
    <>
      <div className="flex items-center gap-1.5">
        <input
          ref={oTim}
          value={tu}
          onChange={(e) => {
            setTu(e.target.value);
            setChiSo(0);
          }}
          placeholder="Tìm ký tự tắt, chủ đề, nội dung…"
          aria-label="Tìm tin nhắn nhanh"
          className="border-input bg-card min-w-0 flex-1 rounded-md border px-2 py-1.5 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 md:text-sm"
          onKeyDown={(e) => {
            if (soan !== null) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setChiSo((i) => Math.min(i + 1, loc.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setChiSo((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              const m = loc[chiSo];
              if (m) dung(m);
            }
          }}
        />
        <Button
          type="button"
          variant={soan === 0 ? "secondary" : "ghost"}
          size="sm"
          className="shrink-0 gap-1 px-2"
          onClick={() => setSoan(soan === 0 ? null : 0)}
        >
          <Plus className="size-4" aria-hidden />
          <span className="text-xs">Thêm</span>
        </Button>
      </div>

      {dsChuDe.length > 0 && soan === null && (
        <div className="flex gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none]">
          {[null, ...dsChuDe].map((c) => (
            <button
              key={c ?? "_tat_ca"}
              type="button"
              onClick={() => {
                setChuDe(c);
                setChiSo(0);
              }}
              className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-medium",
                chuDe === c ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground",
              )}
            >
              {c ?? "Tất cả"}
            </button>
          ))}
        </div>
      )}

      {soan !== null && (
        <FormMau
          projectId={projectId}
          conversationId={conversationId}
          mau={soan === 0 ? null : (ds.find((m) => m.id === soan) ?? null)}
          dsChuDe={dsChuDe}
          xong={() => {
            setSoan(null);
            router.refresh();
          }}
          huy={() => setSoan(null)}
        />
      )}

      {laQuanLy && soan === null && (
        <NhapTuPancake projectId={projectId} xong={() => router.refresh()} />
      )}

      <div className={cn("overflow-y-auto", laDt ? "max-h-[58dvh]" : "max-h-80")}>
        {loc.length === 0 ? (
          <p className="text-muted-foreground px-1 py-3 text-xs">
            {ds.length === 0
              ? "Job chưa có mẫu nào. Bấm “Thêm”, hoặc quản lý nhập từ Pancake."
              : "Không có mẫu nào khớp."}
          </p>
        ) : (
          <ul className="divide-border/60 divide-y">
            {loc.map((m, i) => (
              <li key={m.id} className="group/mau relative">
                <button
                  type="button"
                  onClick={() => dung(m)}
                  onMouseEnter={() => setChiSo(i)}
                  className={cn(
                    "flex w-full items-center gap-2 px-1.5 py-2 pr-14 text-left transition-colors",
                    i === chiSo ? "bg-muted" : "hover:bg-muted/60",
                  )}
                >
                  <span className="text-muted-foreground w-5 shrink-0 text-right text-[11px] tabular-nums">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold">/{m.tieuDe}</span>
                      {m.chuDe && (
                        <span className="bg-muted text-muted-foreground shrink-0 rounded px-1 text-[10px]">
                          {m.chuDe}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5">
                      {m.anh.length > 0 && (
                        <span className="relative size-8 shrink-0 overflow-hidden rounded">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={m.anh[0]} alt="" loading="lazy" className="size-full object-cover" />
                          {m.anh.length > 1 && (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[11px] font-bold text-white">
                              +{m.anh.length - 1}
                            </span>
                          )}
                        </span>
                      )}
                      <span className={cn("text-muted-foreground line-clamp-2 whitespace-pre-wrap", laDt ? "text-[13px]" : "text-xs")}>
                        {m.noiDung ? thayBienTinNhan(m.noiDung, bien) : "(chỉ ảnh)"}
                      </span>
                    </span>
                  </span>
                </button>
                {(laQuanLy || m.nguoiTao === toiLaAi) && (
                  <span className="absolute top-1.5 right-1 flex gap-0.5 opacity-0 transition-opacity group-hover/mau:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
                    <NutSua onClick={() => setSoan(m.id)} />
                    <NutXoa id={m.id} tieuDe={m.tieuDe} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );

  if (laDt) {
    return (
      <>
        {nut}
        <Sheet open={mo} onOpenChange={dongMo}>
          <SheetContent side="bottom" className="max-h-[90dvh] gap-2 rounded-t-2xl p-3 pt-4">
            <SheetTitle className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
              Mẫu câu trả lời nhanh
            </SheetTitle>
            {than}
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <Popover open={mo} onOpenChange={dongMo}>
      <PopoverTrigger asChild>{nut}</PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        className="w-[min(34rem,calc(100vw-1.5rem))] gap-2 p-2"
        onOpenAutoFocus={(e: Event) => {
          e.preventDefault();
          oTim.current?.focus();
        }}
      >
        {than}
      </PopoverContent>
    </Popover>
  );
}

function NutSua({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Sửa mẫu"
      className="text-muted-foreground hover:bg-card hover:text-foreground rounded p-1"
    >
      <Pencil className="size-3.5" aria-hidden />
    </button>
  );
}

function NutXoa({ id, tieuDe }: { id: number; tieuDe: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      title="Xoá mẫu"
      onClick={() => {
        // Mẫu là của CẢ ĐỘI — xoá nhầm là mọi người mất câu đang dùng hằng ngày.
        if (!confirm(`Xoá mẫu “/${tieuDe}”? Cả job sẽ không dùng được nữa.`)) return;
        startTransition(async () => {
          const res = await xoaTinNhanNhanh(id);
          if (res.ok) {
            toast.success("Đã xoá mẫu");
            router.refresh();
          } else toast.error(res.error);
        });
      }}
      className="text-muted-foreground hover:bg-card hover:text-destructive rounded p-1 disabled:opacity-60"
    >
      {pending ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Trash2 className="size-3.5" aria-hidden />}
    </button>
  );
}

function FormMau({
  projectId,
  conversationId,
  mau,
  dsChuDe,
  xong,
  huy,
}: {
  projectId: number;
  conversationId: number;
  mau: MauNhanh | null;
  dsChuDe: string[];
  xong: () => void;
  huy: () => void;
}) {
  const [tieuDe, setTieuDe] = useState(mau?.tieuDe ?? "");
  const [chuDe, setChuDe] = useState(mau?.chuDe ?? "");
  const [noiDung, setNoiDung] = useState(mau?.noiDung ?? "");
  const [anh, setAnh] = useState<string[]>(mau?.anh ?? []);
  const [moThuVien, setMoThuVien] = useState(false);
  const [pending, startTransition] = useTransition();
  const oNoiDung = useRef<HTMLTextAreaElement>(null);

  /** Chèn biến ĐÚNG CHỖ CON TRỎ. */
  function chenBien(khoa: string) {
    const el = oNoiDung.current;
    const dau = el?.selectionStart ?? noiDung.length;
    const cuoi = el?.selectionEnd ?? noiDung.length;
    const chu = `{${khoa}}`;
    setNoiDung(noiDung.slice(0, dau) + chu + noiDung.slice(cuoi));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(dau + chu.length, dau + chu.length);
    });
  }

  function luu() {
    startTransition(async () => {
      const res = await luuTinNhanNhanh({ id: mau?.id ?? null, projectId, tieuDe, noiDung, chuDe, anh });
      if (res.ok) {
        toast.success(mau ? "Đã sửa mẫu" : "Đã lưu mẫu");
        xong();
      } else toast.error(res.error);
    });
  }

  const o =
    "border-input bg-card w-full rounded-md border px-2 py-1.5 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 md:text-sm";
  return (
    <div className="border-border/70 bg-muted/30 space-y-1.5 rounded-md border p-2">
      <div className="grid grid-cols-2 gap-1.5">
        <input
          value={tieuDe}
          onChange={(e) => setTieuDe(e.target.value.replace(/\s+/g, "").slice(0, TIEU_DE_TOI_DA))}
          placeholder="Ký tự tắt (vd: Giá.canxi)"
          aria-label="Ký tự tắt"
          className={o}
        />
        <input
          value={chuDe}
          onChange={(e) => setChuDe(e.target.value.slice(0, CHU_DE_TOI_DA))}
          placeholder="Chủ đề (tuỳ chọn)"
          aria-label="Chủ đề"
          list="dsChuDeTinNhanh"
          className={o}
        />
        <datalist id="dsChuDeTinNhanh">
          {dsChuDe.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <textarea
        ref={oNoiDung}
        value={noiDung}
        onChange={(e) => setNoiDung(e.target.value.slice(0, NOI_DUNG_TOI_DA))}
        rows={4}
        placeholder="Nội dung gửi khách… (có thể để trống nếu chỉ gửi ảnh)"
        aria-label="Nội dung mẫu"
        className={cn(o, "resize-y")}
      />
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-muted-foreground text-[10px]">Chèn:</span>
        {BIEN_HO_TRO.map((b) => (
          <button
            key={b.khoa}
            type="button"
            onClick={() => chenBien(b.khoa)}
            title={`Tự thay bằng ${b.moTa} khi dùng`}
            className="border-border bg-card text-muted-foreground hover:text-foreground rounded-full border px-1.5 py-0.5 text-[10px]"
          >
            {`{${b.khoa}}`} · {b.moTa}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {anh.map((u) => (
          <span key={u} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u} alt="" className="size-12 rounded border object-cover" />
            <button
              type="button"
              onClick={() => setAnh(anh.filter((x) => x !== u))}
              aria-label="Bỏ ảnh"
              className="bg-foreground/75 text-background absolute -top-1.5 -right-1.5 rounded-full p-0.5"
            >
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
        {anh.length < ANH_TOI_DA && (
          <button
            type="button"
            onClick={() => setMoThuVien(true)}
            className="border-border text-muted-foreground hover:text-foreground flex h-12 items-center gap-1 rounded border border-dashed px-2 text-[11px]"
          >
            <ImagePlus className="size-4" aria-hidden /> Thêm ảnh ({anh.length}/{ANH_TOI_DA})
          </button>
        )}
      </div>
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" size="sm" onClick={huy}>
          Huỷ
        </Button>
        <Button type="button" size="sm" disabled={pending} onClick={luu}>
          {pending ? "Đang lưu…" : "Lưu"}
        </Button>
      </div>
      <ThuVienAnh
        mo={moThuVien}
        doiMo={setMoThuVien}
        conversationId={conversationId}
        conCho={ANH_TOI_DA - anh.length}
        chon={(urls) => setAnh([...anh, ...urls.filter((u) => !anh.includes(u))].slice(0, ANH_TOI_DA))}
        taiTuMay={() => toast.info("Ảnh cho mẫu chọn từ thư viện ảnh đã gửi. Ảnh mới: gửi cho khách một lần là có trong thư viện.")}
      />
    </div>
  );
}

/**
 * NHẬP MẪU CÂU TỪ PANCAKE — chỉ quản lý. Dán token cá nhân Pancake (giống bước nối page),
 * CRM kéo mẫu câu (chữ + chủ đề + ảnh) của mọi page trong job. Token không lưu lại.
 */
function NhapTuPancake({ projectId, xong }: { projectId: number; xong: () => void }) {
  const [mo, setMo] = useState(false);
  const [token, setToken] = useState("");
  const [dang, batDau] = useTransition();
  if (!mo) {
    return (
      <button
        type="button"
        onClick={() => setMo(true)}
        className="text-primary self-start px-1 text-xs font-semibold hover:underline"
      >
        ⤓ Nhập mẫu câu từ Pancake (cả ảnh)
      </button>
    );
  }
  return (
    <form
      className="bg-muted/50 space-y-1.5 rounded-md p-2"
      onSubmit={(e) => {
        e.preventDefault();
        batDau(async () => {
          const r = await nhapMauTuPancake({ projectId, accessToken: token });
          if (!r.ok) {
            toast.error(r.error);
            return;
          }
          toast.success(
            `Đã nhập ${r.them} mẫu` +
              (r.chiAnh ? ` (${r.chiAnh} mẫu có ảnh)` : "") +
              (r.trung ? ` · ${r.trung} mẫu đã có, bỏ qua` : ""),
          );
          if (r.loiPage.length) toast.warning(r.loiPage.join("; "));
          setToken("");
          setMo(false);
          xong();
        });
      }}
    >
      <p className="text-muted-foreground text-[11px]">
        Dán access token cá nhân Pancake (Account → Personal Settings) — giống lúc nối page. Token chỉ dùng một lần, CRM không lưu.
      </p>
      <input
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="access token Pancake"
        autoComplete="off"
        className="border-input bg-card w-full rounded-md border px-2 py-1.5 text-base md:text-xs"
      />
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" size="sm" onClick={() => setMo(false)}>
          Huỷ
        </Button>
        <Button type="submit" size="sm" disabled={dang || token.trim().length < 10}>
          {dang && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Nhập
        </Button>
      </div>
    </form>
  );
}
