"use client";

import { useRouter } from "next/navigation";
import { nhanThang } from "@/lib/muc-tieu";

/** Ô chọn tháng — đổi là đổi ?thang= trên URL (server render lại, link chia sẻ được). */
export function ThangPicker({
  thang,
  danhSach,
}: {
  thang: string;
  danhSach: string[];
}) {
  const router = useRouter();
  return (
    <select
      value={thang}
      onChange={(e) => {
        const v = e.target.value;
        router.push(v === danhSach[0] ? "/dashboard" : `/dashboard?thang=${v}`);
      }}
      aria-label="Chọn tháng"
      className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-8 rounded-lg border px-2 text-sm font-medium shadow-[inset_0_1px_0_oklch(1_0_0/0.76)] focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
    >
      {danhSach.map((t, i) => (
        <option key={t} value={t}>
          Tháng {nhanThang(t)}
          {i === 0 ? " (hiện tại)" : ""}
        </option>
      ))}
    </select>
  );
}
