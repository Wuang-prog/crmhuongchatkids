"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { NHAN_TOI_DA } from "@/lib/nhan-khach";
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";
import { loiTiengViet } from "@/lib/loi-api";
import { cn } from "@/lib/utils";

export type SaleTheo = {
  id: number;
  /** Tên hiện trên nút = thẻ Pancake đầu tiên của người đó ("Nhu quynh", "Phương Ly"…). */
  nhan: string;
  /** Mọi thẻ Pancake của người đó — hội thoại mang BẤT KỲ thẻ nào cũng tính là của họ. */
  cacThe: string[];
  ten: string;
};

/**
 * THANH SALE THEO THẺ PANCAKE (25/09/2026 — chủ: "sửa lại tên của những người sale theo
 * pancake và hiện 1 dòng tất cả không cần vuốt sang").
 *
 * Đội Sale chat KHÔNG có tài khoản CRM — họ nhận hội thoại bằng THẺ TÊN trên Pancake
 * ("Nhu quynh", "Phương Ly"…). Thanh cũ giao hội thoại cho tài khoản CRM nên không dùng
 * được cho họ (đo 25/09: 0/301.341 hội thoại được giao). Nay mỗi nút là một thẻ tên, lấy
 * từ bảng nhân sự nhóm Sale (trang Sale & CSKH): bấm = gắn thẻ, bấm lại = gỡ — cùng API
 * với nút "Gắn thẻ" ở đầu khung chat, nên số "mess nhận" ở tab Sale đếm theo đúng thẻ này.
 *
 * Tự xuống dòng thay vì cuộn ngang: 10 tên phải thấy hết một lượt như Pancake.
 */
export function ThanhTheSale({
  conversationId,
  nhan,
  ds,
}: {
  conversationId: number;
  nhan: string[] | null;
  ds: SaleTheo[];
}) {
  const router = useRouter();
  const [hienTai, setHienTai] = useState<string[]>(nhan ?? []);
  const [dangLuu, setDangLuu] = useState<number | null>(null);
  const coThe = new Set(hienTai.map(chuanHoaTen));
  const dangGan = (s: SaleTheo) => s.cacThe.some((t) => coThe.has(chuanHoaTen(t)));

  async function bam(s: SaleTheo) {
    const cua = new Set(s.cacThe.map(chuanHoaTen));
    const on = dangGan(s);
    const moi = on
      ? hienTai.filter((t) => !cua.has(chuanHoaTen(t)))
      : [...hienTai, s.nhan];
    if (!on && moi.length > NHAN_TOI_DA) {
      toast.error(`Hội thoại đã có ${NHAN_TOI_DA} thẻ — gỡ bớt ở nút "Gắn thẻ" trước.`);
      return;
    }
    const cu = hienTai;
    setHienTai(moi); // lạc quan: bấm là thấy, lỗi thì trả lại
    setDangLuu(s.id);
    try {
      const res = await fetch("/api/hop-thu/cap-nhat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, nhan: moi }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        toast.error(loiTiengViet(d?.error, res.status, "Chưa gắn được thẻ"));
        setHienTai(cu);
        return;
      }
      router.refresh();
    } catch {
      toast.error("Lỗi mạng — chưa gắn được thẻ.");
      setHienTai(cu);
    } finally {
      setDangLuu(null);
    }
  }

  return (
    <div className="border-border/70 bg-muted/30 flex items-start gap-1.5 border-t px-2 py-1.5">
      <span className="text-muted-foreground shrink-0 pt-1 text-[10px] font-semibold tracking-wide uppercase">
        Sale
      </span>
      <div className="flex min-w-0 flex-1 flex-wrap gap-1">
        {ds.map((s) => {
          const on = dangGan(s);
          return (
            <button
              key={s.id}
              type="button"
              disabled={dangLuu !== null}
              onClick={() => bam(s)}
              title={on ? `${s.ten} — bấm để gỡ thẻ "${s.nhan}"` : `Gắn thẻ "${s.nhan}" (${s.ten})`}
              aria-pressed={on}
              className={cn(
                "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-70 pointer-coarse:min-h-9 pointer-coarse:px-2.5",
                on
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {dangLuu === s.id && <LoaderCircle className="size-3 animate-spin" aria-hidden />}
              {s.nhan}
            </button>
          );
        })}
      </div>
    </div>
  );
}
