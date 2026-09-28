"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Search, Tag } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { NHAN_SAN, NHAN_TOI_DA, NHAN_TOI_DA_KY_TU } from "@/lib/nhan-khach";
import { loiTiengViet } from "@/lib/loi-api";
import { khoaThe, kieuThe } from "@/lib/mau-the";
import { cn } from "@/lib/utils";
import { baoPancake } from "./bao-pancake";

export type TheChon = { ten: string; mau: string };

/**
 * GẮN THẺ NGAY TRÊN ĐẦU KHUNG CHAT (chị QL 15/09/2026: "chỗ chat page add chức năng gắn
 * thẻ hội thoại"). Thẻ đang dán hiện thành chip cạnh tên khách; cùng API với bảng thông
 * tin khách.
 *
 * 28/09/2026 — bảng chọn GIỐNG PANCAKE (chủ gửi ảnh "Gắn thẻ hội thoại"): ô tìm + danh
 * sách ĐỦ thẻ của page trên Pancake, đúng màu, đúng thứ tự, có ô tích. Điện thoại trượt
 * từ đáy, máy tính trượt từ phải. Sau đó là nhãn chuẩn của CRM và thẻ tự đặt.
 */
export function TheHoiThoai({
  conversationId,
  nhan,
  coQuyen,
  mauThe = {},
  dsThe = [],
  lopThe,
  anThe = [],
}: {
  conversationId: number;
  nhan: string[] | null;
  coQuyen: boolean;
  /** tên thẻ đã chuẩn hoá → màu Pancake (chip cùng màu với Pancake). */
  mauThe?: Record<string, string>;
  /** Toàn bộ thẻ Pancake của job theo thứ tự trên Pancake. */
  dsThe?: TheChon[];
  /** Lớp thêm cho hàng chip (đầu khung chat dùng để xếp dòng trên điện thoại). */
  lopThe?: string;
  /** Thẻ KHÔNG hiện thành chip (vẫn giữ khi lưu) — thẻ tên sale đã có ở thanh SALE
   *  dưới khung chat, hiện cả hai chỗ là trùng (chủ 28/09). Khoá đã chuẩn hoá (khoaThe). */
  anThe?: string[];
}) {
  const router = useRouter();
  const laDt = useIsMobile();
  const [ds, setDs] = useState<string[]>(nhan ?? []);
  const [mo, setMo] = useState(false);
  const [tim, setTim] = useState("");
  const [busy, setBusy] = useState(false);

  async function luu(moi: string[]) {
    const cu = ds;
    setDs(moi); // lạc quan — bấm là thấy, sai thì trả lại
    setBusy(true);
    try {
      const res = await fetch("/api/hop-thu/cap-nhat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, nhan: moi }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        toast.error(loiTiengViet(d?.error, res.status, "Chưa gắn được thẻ"));
        setDs(cu);
        return;
      }
      baoPancake(await res.json().catch(() => null));
      router.refresh();
    } catch {
      toast.error("Lỗi mạng — chưa gắn được thẻ.");
      setDs(cu);
    } finally {
      setBusy(false);
    }
  }

  const dangCo = new Set(ds.map(khoaThe));
  function bat(t: string) {
    const k = khoaThe(t);
    if (dangCo.has(k)) return luu(ds.filter((x) => khoaThe(x) !== k));
    if (ds.length >= NHAN_TOI_DA) {
      toast.error(`Tối đa ${NHAN_TOI_DA} thẻ một hội thoại.`);
      return;
    }
    return luu([...ds, t]);
  }

  // Danh sách chọn: thẻ Pancake → nhãn chuẩn CRM → thẻ tự đặt đang dán (không trùng).
  const luaChon = useMemo(() => {
    const out: TheChon[] = [];
    const da = new Set<string>();
    const them = (ten: string, mau: string) => {
      const k = khoaThe(ten);
      if (!k || da.has(k)) return;
      da.add(k);
      out.push({ ten, mau });
    };
    for (const t of dsThe) them(t.ten, t.mau);
    for (const t of NHAN_SAN) them(t, mauThe[khoaThe(t)] ?? "");
    for (const t of ds) them(t, mauThe[khoaThe(t)] ?? "");
    return out;
  }, [dsThe, mauThe, ds]);
  const kTim = khoaThe(tim);
  const loc = kTim ? luaChon.filter((t) => khoaThe(t.ten).includes(kTim)) : luaChon;
  const coTheTao =
    kTim.length > 0 && !luaChon.some((t) => khoaThe(t.ten) === kTim);

  const an = new Set(anThe);
  const chip = ds.filter((t) => !an.has(khoaThe(t)));

  // `contents`: hàng chip và nút thẻ là HAI phần tử con trực tiếp của đầu khung chat,
  // để đầu khung (page.tsx) tự xếp dòng trên điện thoại.
  return (
    <div className="contents">
      {chip.length > 0 && (
        <div className={cn("flex min-w-0 items-center gap-1", lopThe)}>
          {chip.map((t) => (
            <span
              key={t}
              className="bg-primary/10 text-primary max-w-[9rem] shrink-0 truncate rounded px-1.5 py-0.5 text-[11px] font-medium"
              title={t}
              style={kieuThe(mauThe[khoaThe(t)], true)}
            >
              {t}
            </span>
          ))}
        </div>
      )}
      {coQuyen && (
        <>
          <button
            type="button"
            onClick={() => setMo(true)}
            className="text-muted-foreground hover:text-foreground relative flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs max-xl:px-1.5 pointer-coarse:min-h-8"
            aria-label="Gắn thẻ hội thoại"
            title="Gắn thẻ hội thoại"
          >
            <Tag className="size-3.5" aria-hidden />
            <span className="max-xl:sr-only">Gắn thẻ</span>
            {ds.length > 0 && (
              <span className="bg-primary text-primary-foreground absolute -top-1.5 -right-1.5 inline-flex min-w-4 items-center justify-center rounded-full px-1 text-[9px] leading-4 font-bold xl:hidden">
                {ds.length}
              </span>
            )}
          </button>
          <Sheet
            open={mo}
            onOpenChange={(v: boolean) => {
              setMo(v);
              if (!v) setTim("");
            }}
          >
            <SheetContent
              side={laDt ? "bottom" : "right"}
              className={cn(
                "gap-0 p-0",
                laDt ? "max-h-[85dvh] rounded-t-2xl" : "w-80 sm:max-w-80",
              )}
            >
              <div className="px-4 pt-4 pb-2">
                <SheetTitle className="text-center text-base">Gắn thẻ hội thoại</SheetTitle>
                <div className="bg-muted mt-3 flex items-center gap-2 rounded-lg px-3">
                  <Search className="text-muted-foreground size-4" aria-hidden />
                  <input
                    value={tim}
                    onChange={(e) => setTim(e.target.value)}
                    maxLength={NHAN_TOI_DA_KY_TU}
                    placeholder="Tìm kiếm"
                    aria-label="Tìm thẻ"
                    className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none md:text-sm"
                  />
                </div>
              </div>
              <ul className="min-h-0 flex-1 overflow-y-auto pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                {loc.map((t) => {
                  const on = dangCo.has(khoaThe(t.ten));
                  return (
                    <li key={t.ten}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => bat(t.ten)}
                        aria-pressed={on}
                        className="hover:bg-muted/60 flex w-full items-center gap-3 border-b border-border/60 px-4 py-2.5 text-left disabled:opacity-70"
                      >
                        <span
                          className={cn(
                            "flex size-5 shrink-0 items-center justify-center rounded-full border-2",
                            on
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border",
                          )}
                        >
                          {on && <Check className="size-3" strokeWidth={3} aria-hidden />}
                        </span>
                        <span
                          className={cn(
                            "max-w-[80%] truncate rounded-full px-3 py-1 text-sm font-medium",
                            !t.mau && "bg-muted text-foreground",
                          )}
                          style={kieuThe(t.mau, true)}
                        >
                          {t.ten}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {coTheTao && (
                  <li>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        void bat(tim.trim().slice(0, NHAN_TOI_DA_KY_TU));
                        setTim("");
                      }}
                      className="text-primary hover:bg-muted/60 w-full px-4 py-2.5 text-left text-sm font-semibold"
                    >
                      + Tạo thẻ “{tim.trim()}”
                    </button>
                  </li>
                )}
                {loc.length === 0 && !coTheTao && (
                  <li className="text-muted-foreground px-4 py-3 text-sm">Không có thẻ nào khớp.</li>
                )}
              </ul>
            </SheetContent>
          </Sheet>
        </>
      )}
    </div>
  );
}
