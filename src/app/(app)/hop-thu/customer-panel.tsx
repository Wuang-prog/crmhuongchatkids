"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Star, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Nhãn dán có sẵn (kiểu Pancake). Nhân viên bật/tắt để phân loại nhanh khi lướt hộp thư.
// Bộ nhãn dùng CHUNG với lead — xem lib/nhan-khach.ts.
import { NHAN_SAN } from "@/lib/nhan-khach";

type GhiChu = {
  id: number;
  noiDung: string;
  tacGia: string | null;
  luc: string;
};

export function CustomerPanel({
  conversationId,
  leadId,
  nhan,
  danhGia,
  notes,
  coQuyen,
  className,
}: {
  conversationId: number;
  leadId: number | null;
  nhan: string[] | null;
  danhGia: number | null;
  notes: GhiChu[];
  coQuyen: boolean;
  /** Cho trang hộp thư ẩn panel này trên điện thoại khi đang xem danh sách hội thoại. */
  className?: string;
}) {
  const router = useRouter();
  const [labels, setLabels] = useState<string[]>(nhan ?? []);
  const [rating, setRating] = useState<number | null>(danhGia);
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);

  async function goi(
    url: string,
    payload: Record<string, unknown>,
  ): Promise<boolean> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, ...payload }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => null);
      toast.error(loiTiengViet(d?.error, res.status));
      return false;
    }
    return true;
  }

  async function toggleNhan(l: string) {
    const moi = labels.includes(l)
      ? labels.filter((x) => x !== l)
      : [...labels, l];
    setLabels(moi); // lạc quan
    if (!(await goi("/api/hop-thu/cap-nhat", { nhan: moi }))) setLabels(labels);
  }

  async function chonSao(n: number) {
    const moi = rating === n ? null : n; // bấm lại sao đang chọn = bỏ
    setRating(moi);
    if (!(await goi("/api/hop-thu/cap-nhat", { danhGia: moi })))
      setRating(rating);
  }

  async function themGhiChu() {
    const t = note.trim();
    if (!t) return;
    setBusy(true);
    if (await goi("/api/hop-thu/ghi-chu", { noiDung: t })) {
      setNote("");
      router.refresh();
    }
    setBusy(false);
  }

  async function ganLead() {
    const p = phone.trim();
    if (!p) return;
    setBusy(true);
    const res = await fetch("/api/hop-thu/gan-lead", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, phone: p }),
    });
    const d = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) {
      toast.error(loiTiengViet(d?.error, res.status, "Chưa gán được"));
      return;
    }
    if (d?.moi) {
      toast.success(
        "Đã tạo hồ sơ khách từ hộp thư — chốt và lên đơn ở trang khách.",
      );
      router.push(`/lead/${d.leadId}?lenDon=1`);
      return;
    }
    toast.success("Đã nối với hồ sơ khách.");
    router.refresh();
  }

  return (
    <div
      className={cn(
        // Điện thoại: chiếm trọn bề ngang, xếp dưới khung tin nhắn. Máy tính: cột 256px.
        "hc-panel w-full min-w-0 space-y-4 overflow-y-auto p-3",
        className,
      )}
    >
      {/* Lên đơn / lead */}
      <section id="ho-so-khach" className="scroll-mt-20">
        <p className="text-muted-foreground mb-1.5 text-[10px] font-semibold uppercase">
          Hồ sơ khách
        </p>
        {leadId ? (
          <div className="space-y-1.5">
            <Link
              href={`/lead/${leadId}`}
              className="bg-primary text-primary-foreground flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold shadow-[0_10px_22px_-16px_color-mix(in_oklab,var(--primary)_90%,black)]"
            >
              <ShoppingCart className="size-4" /> Mở hồ sơ · lên đơn
            </Link>
            <p className="text-muted-foreground text-[11px]">
              Đã nối với khách #{leadId}. Chốt, lên đơn Nhanh ở trang khách.
            </p>
          </div>
        ) : coQuyen ? (
          <div className="flex gap-1.5">
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="SĐT khách — có thì nối, chưa có thì tạo hồ sơ"
              className="border-input bg-card min-w-0 flex-1 rounded-lg border px-2 py-1.5 text-base shadow-[inset_0_1px_0_oklch(1_0_0/0.75)] md:text-sm"
            />
            <Button size="sm" onClick={ganLead} disabled={busy}>
              Nối / tạo
            </Button>
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">
            Chưa nối với hồ sơ khách nào.
          </p>
        )}
      </section>

      {/* Đánh giá */}
      <section>
        <p className="text-muted-foreground mb-1.5 text-[10px] font-semibold uppercase">
          Đánh giá khách
        </p>
        {/* Vùng chạm: sao vốn chỉ 20×20px cách nhau 2px — trên điện thoại bấm là trượt
            sang sao bên cạnh, mà đây là thao tác GHI THẲNG lên server (sai số sao khách).
            Nới đệm + min 44px theo đúng chuẩn chạm dự án đang dùng. */}
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              onClick={() => coQuyen && chonSao(n)}
              disabled={!coQuyen}
              aria-label={`${n} sao`}
              className="rounded-md p-1.5 disabled:cursor-default pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:flex pointer-coarse:items-center pointer-coarse:justify-center"
            >
              <Star
                className={cn(
                  "size-5 drop-shadow-[0_1px_0_oklch(1_0_0/0.8)]",
                  rating && n <= rating
                    ? "fill-accent-warm text-accent-warm"
                    : "text-muted-foreground/40",
                )}
              />
            </button>
          ))}
        </div>
      </section>

      {/* Nhãn dán */}
      <section>
        <p className="text-muted-foreground mb-1.5 text-[10px] font-semibold uppercase">
          Nhãn
        </p>
        <div className="flex flex-wrap gap-1">
          {NHAN_SAN.map((l) => {
            const on = labels.includes(l);
            return (
              <button
                key={l}
                onClick={() => coQuyen && toggleNhan(l)}
                disabled={!coQuyen}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors pointer-coarse:min-h-9 pointer-coarse:px-3",
                  on
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {l}
              </button>
            );
          })}
        </div>
      </section>

      {/* Ghi chú */}
      <section>
        <p className="text-muted-foreground mb-1.5 text-[10px] font-semibold uppercase">
          Ghi chú nội bộ
        </p>
        <div className="space-y-1.5">
          {notes.length === 0 && (
            <p className="text-muted-foreground/70 text-xs">Chưa có ghi chú.</p>
          )}
          {notes.map((g) => (
            <div
              key={g.id}
              className="border-border/70 bg-muted/45 rounded-lg border p-2 text-xs"
            >
              <p className="break-words whitespace-pre-wrap">{g.noiDung}</p>
              <p className="text-muted-foreground mt-0.5 text-[10px]">
                {g.tacGia ?? "?"} · {g.luc}
              </p>
            </div>
          ))}
        </div>
        {coQuyen && (
          <div className="mt-2 space-y-1.5">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Thêm ghi chú…"
              className="border-input bg-card w-full resize-none rounded-lg border p-2 text-base shadow-[inset_0_1px_0_oklch(1_0_0/0.75)] md:text-xs"
            />
            <Button
              size="sm"
              onClick={themGhiChu}
              disabled={busy}
              className="w-full"
            >
              Lưu ghi chú
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
