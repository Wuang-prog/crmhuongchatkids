"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Pencil, Plus, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { cn } from "@/lib/utils";
import {
  BIEN_HO_TRO,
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

export type MauNhanh = {
  id: number;
  tieuDe: string;
  noiDung: string;
  nguoiTao: number;
  tacGia: string | null;
};

/**
 * TIN NHẮN NHANH — câu trả lời lưu sẵn, chèn vào ô trả lời bằng một cú bấm
 * (chủ 21/09/2026: "chỗ đoạn hội thoại thêm phần tin nhắn nhanh").
 *
 * Người trả lời tin gõ đi gõ lại vài chục câu giống hệt nhau mỗi ngày: bảng giá, chính
 * sách đổi trả, câu chào. Mẫu lưu theo JOB nên cả đội dùng chung và câu trả lời khách
 * đồng nhất; ai trong job cũng thêm được (đây là công cụ làm việc, không phải quyền
 * quản lý), nhưng SỬA/XOÁ thì chỉ người tạo hoặc quản lý — máy chủ mới là nơi chốt
 * quyền, chỗ này chỉ ẩn nút cho đỡ rối.
 *
 * Chèn chứ KHÔNG gửi thẳng: người bán phải nhìn thấy câu hoàn chỉnh (đã thay {ten},
 * {sale}) rồi mới bấm Enter — gửi thẳng là sớm muộn cũng bắn nhầm mẫu cho khách.
 */
export function TinNhanNhanh({
  projectId,
  ds,
  bien,
  toiLaAi,
  laQuanLy,
  mo,
  doiMo,
  chen,
}: {
  projectId: number;
  ds: MauNhanh[];
  bien: BienTinNhan;
  toiLaAi: number;
  laQuanLy: boolean;
  mo: boolean;
  doiMo: (v: boolean) => void;
  chen: (noiDung: string) => void;
}) {
  const router = useRouter();
  const [tu, setTu] = useState("");
  const [chiSo, setChiSo] = useState(0);
  /** null = không mở form; 0 = thêm mới; >0 = đang sửa mẫu id đó. */
  const [soan, setSoan] = useState<number | null>(null);
  const oTim = useRef<HTMLInputElement>(null);

  const loc = useMemo(() => locTinNhanNhanh(ds, tu), [ds, tu]);
  // ĐIỆN THOẠI (28/09/2026 — chủ gửi ảnh Pancake): bảng trượt từ đáy, đánh số, chữ to,
  // chiếm gần hết màn — ô bật lên nhỏ phía trên bàn phím khó bấm.
  const laDt = useIsMobile();

  /** Đóng là dọn sạch: lần mở sau bắt đầu từ danh sách đầy, không dính từ tìm cũ. */
  function dongMo(v: boolean) {
    if (!v) {
      setTu("");
      setSoan(null);
      setChiSo(0);
    }
    doiMo(v);
  }

  function dung(m: MauNhanh) {
    chen(thayBienTinNhan(m.noiDung, bien));
    void demLuotDung(m.id);
    dongMo(false);
  }

  const nut = (
    <button
      type="button"
      title="Tin nhắn nhanh (gõ / ở ô trống)"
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
            // Danh sách co lại sau khi gõ — con trỏ chọn phải về đầu, không thì
            // Enter gửi nhầm mẫu đứng ở vị trí cũ.
            setChiSo(0);
          }}
          placeholder="Tìm câu trả lời…"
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

      {soan !== null && (
        <FormMau
          projectId={projectId}
          mau={soan === 0 ? null : (ds.find((m) => m.id === soan) ?? null)}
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

      <div className={cn("overflow-y-auto", laDt ? "max-h-[62dvh]" : "max-h-72")}>
        {loc.length === 0 ? (
          <p className="text-muted-foreground px-1 py-3 text-xs">
            {ds.length === 0
              ? "Job chưa có câu mẫu nào. Bấm “Thêm” để lưu câu bạn hay gõ nhất."
              : "Không có câu mẫu nào khớp."}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {loc.map((m, i) => (
              <li key={m.id} className="group/mau relative">
                <button
                  type="button"
                  onClick={() => dung(m)}
                  onMouseEnter={() => setChiSo(i)}
                  className={cn(
                    "w-full rounded-md px-2 py-1.5 pr-14 text-left transition-colors",
                    i === chiSo ? "bg-muted" : "hover:bg-muted/60",
                  )}
                >
                  <span className="block truncate text-xs font-semibold">
                    {m.tieuDe}
                  </span>
                  <span className="text-muted-foreground line-clamp-2 block text-xs whitespace-pre-wrap">
                    {thayBienTinNhan(m.noiDung, bien)}
                  </span>
                </button>
                {(laQuanLy || m.nguoiTao === toiLaAi) && (
                  <span className="absolute top-1 right-1 flex gap-0.5 opacity-0 transition-opacity group-hover/mau:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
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
          <SheetContent side="bottom" className="max-h-[85dvh] gap-2 rounded-t-2xl p-3 pt-4">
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
        className="w-[min(26rem,calc(100vw-1.5rem))] gap-2 p-2"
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
      title="Sửa câu mẫu"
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
      title="Xoá câu mẫu"
      onClick={() => {
        // Mẫu là của CẢ ĐỘI — xoá nhầm là mọi người mất câu đang dùng hằng ngày,
        // nên hỏi lại một câu trước khi xoá.
        if (!confirm(`Xoá câu mẫu “${tieuDe}”? Cả job sẽ không dùng được nữa.`)) {
          return;
        }
        startTransition(async () => {
          const res = await xoaTinNhanNhanh(id);
          if (res.ok) {
            toast.success("Đã xoá câu mẫu");
            router.refresh();
          } else {
            toast.error(res.error);
          }
        });
      }}
      className="text-muted-foreground hover:bg-card hover:text-destructive rounded p-1 disabled:opacity-60"
    >
      {pending ? (
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
      ) : (
        <Trash2 className="size-3.5" aria-hidden />
      )}
    </button>
  );
}

function FormMau({
  projectId,
  mau,
  xong,
  huy,
}: {
  projectId: number;
  mau: MauNhanh | null;
  xong: () => void;
  huy: () => void;
}) {
  const [tieuDe, setTieuDe] = useState(mau?.tieuDe ?? "");
  const [noiDung, setNoiDung] = useState(mau?.noiDung ?? "");
  const [pending, startTransition] = useTransition();
  const oNoiDung = useRef<HTMLTextAreaElement>(null);

  /** Chèn biến ĐÚNG CHỖ CON TRỎ — nối vào cuối thì phải cắt dán lại bằng tay. */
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
      const res = await luuTinNhanNhanh({
        id: mau?.id ?? null,
        projectId,
        tieuDe,
        noiDung,
      });
      if (res.ok) {
        toast.success(mau ? "Đã sửa câu mẫu" : "Đã lưu câu mẫu");
        xong();
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <div className="border-border/70 bg-muted/30 space-y-1.5 rounded-md border p-2">
      <input
        value={tieuDe}
        onChange={(e) => setTieuDe(e.target.value.slice(0, TIEU_DE_TOI_DA))}
        placeholder="Tiêu đề (vd: Bảng giá canxi)"
        aria-label="Tiêu đề câu mẫu"
        className="border-input bg-card w-full rounded-md border px-2 py-1.5 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 md:text-sm"
      />
      <textarea
        ref={oNoiDung}
        value={noiDung}
        onChange={(e) => setNoiDung(e.target.value.slice(0, NOI_DUNG_TOI_DA))}
        rows={4}
        placeholder="Nội dung gửi khách…"
        aria-label="Nội dung câu mẫu"
        className="border-input bg-card w-full resize-y rounded-md border px-2 py-1.5 text-base outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 md:text-sm"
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
        <span className="text-muted-foreground ml-auto text-[10px] tabular-nums">
          {noiDung.length}/{NOI_DUNG_TOI_DA}
        </span>
      </div>
      <div className="flex justify-end gap-1.5">
        <Button type="button" variant="ghost" size="sm" onClick={huy}>
          Huỷ
        </Button>
        <Button type="button" size="sm" disabled={pending} onClick={luu}>
          {pending ? "Đang lưu…" : "Lưu"}
        </Button>
      </div>
    </div>
  );
}

/**
 * NHẬP MẪU CÂU TỪ PANCAKE — chỉ quản lý (28/09/2026). Dán token cá nhân Pancake (giống
 * bước nối page), CRM kéo mẫu câu của mọi page trong job. Token không lưu lại.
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
        ⤓ Nhập mẫu câu từ Pancake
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
            `Đã nhập ${r.them} mẫu câu` +
              (r.trung ? ` · ${r.trung} câu đã có, bỏ qua` : "") +
              (r.chiAnh ? ` · ${r.chiAnh} mẫu chỉ có ảnh chưa nhập được` : ""),
          );
          if (r.loiPage.length) toast.warning(r.loiPage.join("; "));
          setToken("");
          setMo(false);
          xong();
        });
      }}
    >
      <p className="text-muted-foreground text-[11px]">
        Dán access token cá nhân Pancake (Account → Personal Settings) — giống lúc nối page.
        Token chỉ dùng một lần, CRM không lưu.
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
