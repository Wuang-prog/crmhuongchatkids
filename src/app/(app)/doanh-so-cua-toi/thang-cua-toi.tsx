"use client";

import { useRouter } from "next/navigation";
import { nhanThang } from "@/lib/muc-tieu";

/** Chọn tháng xem doanh số — đổi là đổi ?thang= (server render lại, chia sẻ link được). */
export function ThangCuaToi({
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
        router.push(
          v === danhSach[0] ? "/doanh-so-cua-toi" : `/doanh-so-cua-toi?thang=${v}`,
        );
      }}
      aria-label="Chọn tháng"
      className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 h-9 rounded-lg border px-2 text-sm font-medium focus-visible:ring-3 focus-visible:outline-none pointer-coarse:h-11"
    >
      {danhSach.map((t, i) => (
        <option key={t} value={t}>
          Tháng {nhanThang(t)}
          {i === 0 ? " (này)" : ""}
        </option>
      ))}
    </select>
  );
}
