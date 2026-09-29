"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NhanHangTv } from "@/components/hang-thanh-vien-badge";
import { MAU_HANG_TV, taoKhoa, type HangTv, type MauHangTv } from "@/lib/hang-thanh-vien";
import { MAU_TV } from "@/lib/mau-hang-tv";
import { cn } from "@/lib/utils";
import { luuHangThanhVien } from "./actions";

type Dong = { id: number; khoa: string; ten: string; trieu: string; giam: string; mau: MauHangTv };

const tuDs = (ds: HangTv[]): Dong[] =>
  ds.map((h, i) => ({ id: i + 1, khoa: h.khoa, ten: h.ten, trieu: String(h.tu / 1e6), giam: String(h.giam), mau: h.mau }));

const soTr = (n: number) => `${n.toLocaleString("vi-VN")}tr`;

export function SuaHangTv({ dsBanDau, phanBo }: { dsBanDau: HangTv[]; phanBo: [number, number][] }) {
  const router = useRouter();
  const [dong, setDong] = useState<Dong[]>(() => tuDs(dsBanDau));
  const [dang, start] = useTransition();

  // Xem trước theo thứ tự thật (cao → thấp) + ước số hồ sơ mỗi hạng.
  const xem = useMemo(() => {
    const ds = dong
      .map((d) => ({ d, tu: Number(d.trieu.replace(",", ".")) }))
      .filter((x) => Number.isFinite(x.tu) && x.tu > 0)
      .sort((a, b) => b.tu - a.tu);
    return ds.map((x, i) => {
      const den = i > 0 ? ds[i - 1].tu : null;
      const n = phanBo
        .filter(([tr]) => tr >= Math.floor(x.tu) && (den == null || tr < Math.floor(den)))
        .reduce((t, [, c]) => t + c, 0);
      return { id: x.d.id, tu: x.tu, den, n };
    });
  }, [dong, phanBo]);

  const doi = (id: number, p: Partial<Dong>) => setDong((ds) => ds.map((d) => (d.id === id ? { ...d, ...p } : d)));

  function them() {
    const id = Math.max(0, ...dong.map((d) => d.id)) + 1;
    const mauChuaDung = MAU_HANG_TV.find((m) => !dong.some((d) => d.mau === m)) ?? "silver";
    setDong((ds) => [...ds, { id, khoa: "", ten: "", trieu: "", giam: "0", mau: mauChuaDung }]);
  }

  function luu(datLai = false) {
    if (datLai && !confirm("Quay về mặc định: Silver 5tr · Gold 20tr · Diamond 40tr · Platinum 100tr?")) return;
    start(async () => {
      const r = await luuHangThanhVien(
        dong.map((d) => ({
          khoa: d.khoa || taoKhoa(d.ten),
          ten: d.ten,
          tu: Number(d.trieu.replace(",", ".")) * 1e6,
          giam: Number(d.giam.replace(",", ".")),
          mau: d.mau,
        })),
        datLai,
      );
      if (!r.ok) return void toast.error(r.loi);
      toast.success(datLai ? "Đã về mặc định" : "Đã lưu hạng thành viên — áp dụng ngay cho mọi trang");
      router.refresh();
      if (datLai) location.reload();
    });
  }

  return (
    <div className="space-y-3">
      <section className="hc-panel space-y-2 p-3 sm:p-4">
        <ul className="space-y-2">
          {dong.map((d) => {
            const x = xem.find((v) => v.id === d.id);
            const hXem: HangTv = {
              khoa: d.khoa || "x",
              ten: d.ten || "Tên hạng",
              tu: 0,
              giam: Number(d.giam) || 0,
              mau: d.mau,
            };
            return (
              <li key={d.id} className={cn("rounded-lg border p-2.5", MAU_TV[d.mau].the)}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <NhanHangTv h={hXem} className="text-xs" />
                  <span className="text-muted-foreground text-xs">
                    {x
                      ? `Tổng mua từ ${soTr(x.tu)}${x.den != null ? ` đến dưới ${soTr(x.den)}` : " trở lên"} · ~${x.n.toLocaleString("vi-VN")} hồ sơ`
                      : "Nhập mức tổng mua"}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive ml-auto size-8 pointer-coarse:size-11"
                    onClick={() => setDong((ds) => ds.filter((v) => v.id !== d.id))}
                    disabled={dong.length <= 1}
                    aria-label={`Xoá hạng ${d.ten}`}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.7fr)_minmax(0,1.3fr)]">
                  <label className="space-y-1 text-xs font-medium">
                    Tên hạng
                    <Input value={d.ten} onChange={(e) => doi(d.id, { ten: e.target.value })} placeholder="Platinum" className="h-9 pointer-coarse:h-11" />
                  </label>
                  <label className="space-y-1 text-xs font-medium">
                    Tổng mua từ (triệu)
                    <Input
                      value={d.trieu}
                      onChange={(e) => doi(d.id, { trieu: e.target.value })}
                      inputMode="decimal"
                      placeholder="100"
                      className="h-9 tabular-nums pointer-coarse:h-11"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium">
                    Giảm (%)
                    <Input
                      value={d.giam}
                      onChange={(e) => doi(d.id, { giam: e.target.value })}
                      inputMode="decimal"
                      className="h-9 tabular-nums pointer-coarse:h-11"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium">
                    Màu nền
                    <select
                      value={d.mau}
                      onChange={(e) => doi(d.id, { mau: e.target.value as MauHangTv })}
                      className="border-input bg-background h-9 w-full rounded-md border px-2 text-sm pointer-coarse:h-11"
                    >
                      {MAU_HANG_TV.map((m) => (
                        <option key={m} value={m}>
                          {MAU_TV[m].ten}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={them} disabled={dong.length >= 8} className="pointer-coarse:min-h-11">
            <Plus className="size-4" /> Thêm hạng
          </Button>
          <Button size="sm" onClick={() => luu()} disabled={dang} className="pointer-coarse:min-h-11">
            {dang && <LoaderCircle className="animate-spin" />}
            Lưu
          </Button>
          <Button variant="ghost" size="sm" onClick={() => luu(true)} disabled={dang} className="ml-auto pointer-coarse:min-h-11">
            <RotateCcw className="size-4" /> Về mặc định
          </Button>
        </div>
      </section>
      <p className="text-muted-foreground px-1 text-xs leading-relaxed">
        Hạng tính theo <b>tổng tiền các đơn Nhanh đã giao</b> của khách (mọi hồ sơ cùng SĐT trong job).
        Dưới hạng thấp nhất = chưa có hạng. Lưu xong là nhãn hạng, % giảm tự điền khi lên đơn, bộ
        lọc ở Thông tin khách hàng và Excel đổi theo ngay. Số “hồ sơ” là ước tính trên mọi job.
        Web huongchatkids.vn nhận mã hạng mới (vd <code>platinum</code>) khi tra khách.
      </p>
    </div>
  );
}
