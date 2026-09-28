"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, LoaderCircle, Pin, PinOff } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { cn } from "@/lib/utils";

/**
 * GHIM TIN NHẮN (28/09/2026 — chủ: "thêm cho tôi tính năng ghim tin nhắn").
 * Ghim chỉ ở CRM (Facebook/Pancake không cho ghim qua API) — xem drizzle/0049.
 * Tin ghim hiện thành DẢI MỎNG dưới đầu khung chat: 1 dòng tin ghim mới nhất, bấm mở
 * xem đủ. Bấm vào tin trong dải = cuộn tới tin đó (nếu tin nằm trong 60 tin đang nạp).
 */

async function doiGhim(messageId: number, ghim: boolean) {
  const res = await fetch("/api/hop-thu/ghim", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messageId, ghim }),
  });
  if (!res.ok) {
    const d = await res.json().catch(() => null);
    toast.error(loiTiengViet(d?.error, res.status, "Chưa ghim được tin"));
    return false;
  }
  return true;
}

/** Nút ghim nhỏ ở chân mỗi tin. */
export function NutGhim({
  messageId,
  daGhim,
  tuKhach,
}: {
  messageId: number;
  daGhim: boolean;
  tuKhach: boolean;
}) {
  const router = useRouter();
  const [dang, setDang] = useState(false);
  return (
    <button
      type="button"
      disabled={dang}
      onClick={async () => {
        setDang(true);
        if (await doiGhim(messageId, !daGhim)) {
          toast.success(daGhim ? "Đã bỏ ghim" : "Đã ghim tin");
          router.refresh();
        }
        setDang(false);
      }}
      title={daGhim ? "Bỏ ghim tin này" : "Ghim tin này lên đầu khung chat"}
      aria-label={daGhim ? "Bỏ ghim tin" : "Ghim tin"}
      className={cn(
        "ml-1.5 inline-flex items-center align-middle transition-opacity",
        // Máy tính: chỉ hiện khi rê chuột vào tin (đỡ rối); cảm ứng: luôn hiện mờ.
        daGhim
          ? "opacity-100"
          : "opacity-0 group-hover:opacity-70 pointer-coarse:opacity-45 focus-visible:opacity-100",
        tuKhach ? "text-muted-foreground" : "text-primary-foreground",
      )}
    >
      {dang ? (
        <LoaderCircle className="size-3 animate-spin" aria-hidden />
      ) : (
        <Pin className={cn("size-3", daGhim && "fill-current")} aria-hidden />
      )}
    </button>
  );
}

export type TinGhim = {
  id: number;
  noiDung: string | null;
  tuKhach: boolean;
  nguoi: string;
};

/** Dải tin đã ghim dưới đầu khung chat. */
export function DaiGhim({ ds }: { ds: TinGhim[] }) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [dang, setDang] = useState<number | null>(null);
  if (ds.length === 0) return null;

  const toi = (id: number) => {
    const el = document.getElementById(`tin-${id}`);
    if (!el) {
      toast.info("Tin này đã cũ, không nằm trong 60 tin đang hiện.");
      return;
    }
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-amber-400");
    setTimeout(() => el.classList.remove("ring-2", "ring-amber-400"), 1600);
  };

  const hien = mo ? ds : ds.slice(0, 1);
  return (
    <div className="border-b border-amber-300/50 bg-amber-50/80 px-2.5 py-1 text-xs dark:bg-amber-950/30">
      {hien.map((t) => (
        <div key={t.id} className="flex items-center gap-1.5 py-0.5">
          <Pin className="size-3 shrink-0 fill-amber-500 text-amber-600" aria-hidden />
          <button
            type="button"
            onClick={() => toi(t.id)}
            className="min-w-0 flex-1 truncate text-left hover:underline"
            title={t.noiDung ?? ""}
          >
            <b className="font-semibold">{t.nguoi}:</b> {t.noiDung || "[ảnh / tệp]"}
          </button>
          <button
            type="button"
            disabled={dang !== null}
            onClick={async () => {
              setDang(t.id);
              if (await doiGhim(t.id, false)) router.refresh();
              setDang(null);
            }}
            title="Bỏ ghim"
            aria-label="Bỏ ghim"
            className="text-muted-foreground hover:text-foreground shrink-0 rounded p-0.5 pointer-coarse:p-1.5"
          >
            {dang === t.id ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <PinOff className="size-3.5" aria-hidden />
            )}
          </button>
          {ds.length > 1 && t === hien[0] && (
            <button
              type="button"
              onClick={() => setMo(!mo)}
              className="text-primary shrink-0 rounded px-1 font-semibold"
              aria-expanded={mo}
            >
              {mo ? (
                <ChevronUp className="size-3.5" aria-hidden />
              ) : (
                <span className="inline-flex items-center gap-0.5">
                  {ds.length} ghim
                  <ChevronDown className="size-3.5" aria-hidden />
                </span>
              )}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
