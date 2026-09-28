"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Tag } from "lucide-react";
import { toast } from "sonner";
import { NHAN_SAN, NHAN_TOI_DA, NHAN_TOI_DA_KY_TU } from "@/lib/nhan-khach";
import { loiTiengViet } from "@/lib/loi-api";
import { khoaThe, kieuThe } from "@/lib/mau-the";
import { cn } from "@/lib/utils";

/**
 * GẮN THẺ NGAY TRÊN ĐẦU KHUNG CHAT (chị QL 15/09/2026: "chỗ chat page add chức năng gắn
 * thẻ hội thoại"). Bộ thẻ vốn đã có trong bảng thông tin khách — nhưng bảng đó nằm dưới
 * khung tin ở màn vừa, và là cột thứ ba ở màn rộng: người trả lời tin không thấy nó.
 * Đặt nút "Gắn thẻ" cạnh tên khách, thẻ đang dán hiện thành chip ngay đó. Dùng cùng bộ
 * thẻ với lead (lib/nhan-khach) và cùng API với bảng thông tin.
 */
export function TheHoiThoai({
  conversationId,
  nhan,
  coQuyen,
  mauThe = {},
  lopThe,
  anThe = [],
}: {
  conversationId: number;
  nhan: string[] | null;
  coQuyen: boolean;
  /** tên thẻ đã chuẩn hoá → màu Pancake (chip cùng màu với Pancake). */
  mauThe?: Record<string, string>;
  /** Lớp thêm cho hàng chip (đầu khung chat dùng để xếp dòng trên điện thoại). */
  lopThe?: string;
  /** Thẻ KHÔNG hiện thành chip (vẫn giữ khi lưu) — thẻ tên sale đã có ở thanh SALE
   *  dưới khung chat, hiện cả hai chỗ là trùng (chủ 28/09). Khoá đã chuẩn hoá (khoaThe). */
  anThe?: string[];
}) {
  const router = useRouter();
  const [ds, setDs] = useState<string[]>(nhan ?? []);
  const [khac, setKhac] = useState("");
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
      router.refresh();
    } catch {
      toast.error("Lỗi mạng — chưa gắn được thẻ.");
      setDs(cu);
    } finally {
      setBusy(false);
    }
  }

  function bat(t: string) {
    if (ds.includes(t)) return luu(ds.filter((x) => x !== t));
    if (ds.length >= NHAN_TOI_DA) {
      toast.error(`Tối đa ${NHAN_TOI_DA} thẻ một hội thoại.`);
      return;
    }
    return luu([...ds, t]);
  }

  function themKhac() {
    const t = khac.trim().slice(0, NHAN_TOI_DA_KY_TU);
    if (!t) return;
    setKhac("");
    if (!ds.includes(t)) void bat(t);
  }

  // Thẻ tự đặt (ngoài bộ chuẩn) cũng phải bấm gỡ được.
  const ngoaiBo = ds.filter(
    (t) => !(NHAN_SAN as readonly string[]).includes(t),
  );

  const an = new Set(anThe);
  const chip = ds.filter((t) => !an.has(khoaThe(t)));
  // `contents`: hàng chip và nút "Gắn thẻ" là HAI phần tử con trực tiếp của đầu khung
  // chat, để đầu khung (page.tsx) tự xếp — điện thoại đẩy hàng chip xuống dòng 2 cuộn
  // ngang, nút Gắn thẻ ở lại dòng 1 cạnh tên khách (chủ 25/09: đầu chat xuống 3 dòng).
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
        <details className="relative shrink-0 max-md:static">
          <summary
            className="text-muted-foreground hover:text-foreground flex cursor-pointer list-none items-center gap-1 rounded-md border px-2 py-1 text-xs select-none max-xl:px-1.5 pointer-coarse:min-h-8"
            aria-label="Gắn thẻ hội thoại"
            title="Gắn thẻ hội thoại"
          >
            <Tag className="size-3.5" aria-hidden />
            <span className="max-xl:sr-only">Gắn thẻ</span>
          </summary>
          <div className="bg-popover text-popover-foreground absolute right-0 z-20 mt-1 w-64 rounded-md border p-2 shadow-md max-md:inset-x-2 max-md:top-full max-md:w-auto">
            <div className="flex flex-wrap gap-1">
              {[...NHAN_SAN, ...ngoaiBo].map((t) => {
                const on = ds.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    disabled={busy}
                    onClick={() => bat(t)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors pointer-coarse:min-h-9 pointer-coarse:px-3",
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
            <form
              className="mt-2 flex gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                themKhac();
              }}
            >
              <input
                value={khac}
                onChange={(e) => setKhac(e.target.value)}
                maxLength={NHAN_TOI_DA_KY_TU}
                placeholder="Thẻ khác… (Enter)"
                className="border-input bg-background min-w-0 flex-1 rounded-md border px-2 py-1 text-xs"
              />
              <button
                type="submit"
                disabled={busy || !khac.trim()}
                className="rounded-md border px-2 py-1 text-xs disabled:opacity-50"
              >
                Thêm
              </button>
            </form>
            <p className="text-muted-foreground mt-1.5 text-[10px]">
              Bấm thẻ để dán, bấm lại để gỡ. Lọc theo thẻ ở trang Lead.
            </p>
          </div>
        </details>
      )}
    </div>
  );
}
