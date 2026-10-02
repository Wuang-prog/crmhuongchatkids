"use client";

import { LoaderCircle } from "lucide-react";
import { Label } from "@/components/ui/label";
import type { TinhV2 } from "@/lib/do-dia-gioi-v2";

/**
 * ĐỊA CHỈ 2 CẤP trong hộp lên đơn (02/10/2026 — chủ: "kéo chọn Địa chỉ 2 cấp như trên Nhanh;
 * gạt về là 3 cấp, gạt sang phải là 2 cấp"). Công tắc + 2 ô Tỉnh/TP → Phường/Xã theo bộ mã
 * Nhanh "v2". Cây tải qua /api/nhanh/dia-gioi-v2 (nhớ trong trang).
 */
let cayV2: TinhV2[] | null = null;
let dangTai: Promise<TinhV2[]> | null = null;
export function taiCayV2(): Promise<TinhV2[]> {
  if (cayV2) return Promise.resolve(cayV2);
  if (!dangTai) {
    dangTai = fetch("/api/nhanh/dia-gioi-v2")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { cay?: TinhV2[] }) => {
        const cay = Array.isArray(d.cay) ? d.cay : [];
        if (cay.length > 0) cayV2 = cay;
        return cay;
      })
      .catch((e) => {
        dangTai = null;
        throw e;
      });
  }
  return dangTai;
}

export function CongTacDiaChi({ la2Cap, onDoi }: { la2Cap: boolean; onDoi: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 text-sm select-none pointer-coarse:min-h-11">
      <button
        type="button"
        role="switch"
        aria-checked={la2Cap}
        onClick={() => onDoi(!la2Cap)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${la2Cap ? "bg-primary" : "bg-muted-foreground/30"}`}
      >
        <span
          className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${la2Cap ? "translate-x-5" : "translate-x-0.5"}`}
        />
      </button>
      <span className="font-medium whitespace-nowrap">{la2Cap ? "Địa chỉ 2 cấp" : "Địa chỉ 3 cấp"}</span>
      <span className="text-muted-foreground basis-full text-xs sm:basis-auto">
        {la2Cap ? "Tỉnh/TP → Phường/Xã (sau sáp nhập)" : "Tỉnh/TP → Quận/Huyện → Phường/Xã"}
      </span>
    </label>
  );
}

const oChon =
  "border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 w-full min-w-0 truncate rounded-lg border px-2 text-sm shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] outline-none transition-colors hover:border-foreground/20 focus-visible:ring-3 disabled:opacity-50 pointer-coarse:min-h-11";

export function ChonDiaChi2Cap({
  cay,
  dangTaiCay,
  cityId,
  wardId,
  onCity,
  onWard,
}: {
  cay: TinhV2[];
  dangTaiCay: boolean;
  cityId: string;
  wardId: string;
  onCity: (id: string) => void;
  onWard: (id: string) => void;
}) {
  if (dangTaiCay) {
    return (
      <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Đang tải danh mục địa chỉ 2 cấp…
      </p>
    );
  }
  const tinh = cay.find((t) => String(t.cityId) === cityId) ?? null;
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <Label className="text-xs">Tỉnh/Thành phố</Label>
          <select value={cityId} onChange={(e) => onCity(e.target.value)} className={oChon} aria-label="Tỉnh/Thành phố (2 cấp)">
            <option value="">— chọn —</option>
            {cay.map((t) => (
              <option key={t.cityId} value={t.cityId}>
                {t.city}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0 space-y-1">
          <Label className="text-xs">Phường/Xã</Label>
          <select value={wardId} disabled={!tinh} onChange={(e) => onWard(e.target.value)} className={oChon} aria-label="Phường/Xã (2 cấp)">
            <option value="">— chọn —</option>
            {tinh?.wards.map((w) => (
              <option key={w.wardId} value={w.wardId}>
                {w.ward}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="text-muted-foreground text-[11px]">
        Nhanh ghi chú: chỉ một số hãng vận chuyển nhận địa chỉ 2 cấp — nếu Nhanh báo lỗi địa chỉ, gạt về 3 cấp.
      </p>
    </div>
  );
}
