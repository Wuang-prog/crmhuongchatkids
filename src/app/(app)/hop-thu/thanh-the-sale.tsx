"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { NHAN_TOI_DA } from "@/lib/nhan-khach";
import { chuanHoaTen } from "@/lib/nhan-su-ban-hang";
import { loiTiengViet } from "@/lib/loi-api";
import { khoaThe, kieuThe } from "@/lib/mau-the";
import { cn } from "@/lib/utils";
import { baoPancake } from "./bao-pancake";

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
 * Đội Sale chat KHÔNG có tài khoản CRM — họ nhận hội thoại bằng THẺ TÊN trên Pancake.
 * Mỗi nút là một thẻ tên (bảng nhân sự nhóm Sale): bấm = gắn thẻ, bấm lại = gỡ — cùng API
 * với nút "Gắn thẻ" ở đầu khung chat.
 *
 * MÀU = màu thẻ thật trên Pancake (API /tags, xem layMauThePancake) — đội đã quen nhìn màu.
 *
 * THU GỌN DƯỚI 1280px (chủ 25/09: "giao diện mobile phần tên sale chiếm quá nhiều lấp hết
 * đoạn chat"): 10 nút xuống 2–3 dòng trên iPad/điện thoại, ăn mất khung tin nhắn. Nên ở
 * màn nhỏ chỉ hiện sale ĐANG GẮN + nút "Chọn sale"; bấm mới bung, chọn xong tự thu lại.
 * Màn máy tính (≥1280px) vẫn hiện đủ một dòng như chủ yêu cầu trước đó.
 */
export function ThanhTheSale({
  conversationId,
  nhan,
  ds,
  mauThe,
}: {
  conversationId: number;
  nhan: string[] | null;
  ds: SaleTheo[];
  /** tên thẻ đã chuẩn hoá (khoaThe) → màu hex của Pancake. */
  mauThe: Record<string, string>;
}) {
  const router = useRouter();
  const [hienTai, setHienTai] = useState<string[]>(nhan ?? []);
  const [dangLuu, setDangLuu] = useState<number | null>(null);
  const [mo, setMo] = useState(false);
  const coThe = new Set(hienTai.map(chuanHoaTen));
  const dangGan = (s: SaleTheo) => s.cacThe.some((t) => coThe.has(chuanHoaTen(t)));
  const mauCua = (s: SaleTheo) =>
    s.cacThe.map((t) => mauThe[khoaThe(t)]).find(Boolean);
  const daGan = ds.filter(dangGan);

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
      baoPancake(await res.json().catch(() => null));
      setMo(false); // màn nhỏ: chọn xong thu lại, trả chỗ cho khung chat
      router.refresh();
    } catch {
      toast.error("Lỗi mạng — chưa gắn được thẻ.");
      setHienTai(cu);
    } finally {
      setDangLuu(null);
    }
  }

  const nut = (s: SaleTheo) => {
    const on = dangGan(s);
    const mau = mauCua(s);
    return (
      <button
        key={s.id}
        type="button"
        disabled={dangLuu !== null}
        onClick={() => bam(s)}
        title={on ? `${s.ten} — bấm để gỡ thẻ "${s.nhan}"` : `Gắn thẻ "${s.nhan}" (${s.ten})`}
        aria-pressed={on}
        style={kieuThe(mau, on)}
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-[filter,box-shadow] hover:brightness-95 disabled:opacity-70 pointer-coarse:min-h-8",
          !mau &&
            (on
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-card text-muted-foreground"),
          on && "ring-foreground/25 ring-1 ring-offset-1",
        )}
      >
        {dangLuu === s.id && <LoaderCircle className="size-3 animate-spin" aria-hidden />}
        {s.nhan}
      </button>
    );
  };

  return (
    // Điện thoại (28/09, chủ: "chỉ cần 1 dòng"): ẩn thanh này — đổi sale bằng nút thẻ ở
    // đầu khung chat (thẻ tên sale là thẻ Pancake), tên sale hiện dưới tên khách.
    <div className="border-border/70 bg-muted/30 flex items-start gap-1.5 border-t px-2 py-1 max-md:hidden">
      <span className="text-muted-foreground shrink-0 pt-1 text-[10px] font-semibold tracking-wide uppercase">
        Sale
      </span>
      {/* Đủ danh sách: luôn hiện từ xl; màn nhỏ chỉ khi đã bấm "Chọn sale". */}
      <div className={cn("min-w-0 flex-1 flex-wrap gap-1", mo ? "flex" : "hidden xl:flex")}>
        {ds.map(nut)}
      </div>
      {/* Màn nhỏ, đang thu gọn: chỉ sale đang gắn. */}
      {!mo && (
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1 xl:hidden">
          {daGan.length > 0 ? (
            daGan.map(nut)
          ) : (
            <span className="text-muted-foreground pt-0.5 text-[11px]">chưa gắn sale</span>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={() => setMo(!mo)}
        className="text-primary hover:bg-primary/10 inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold xl:hidden pointer-coarse:min-h-8"
        aria-expanded={mo}
      >
        {mo ? "Thu gọn" : `Chọn sale (${ds.length})`}
        {mo ? <ChevronUp className="size-3.5" aria-hidden /> : <ChevronDown className="size-3.5" aria-hidden />}
      </button>
    </div>
  );
}
