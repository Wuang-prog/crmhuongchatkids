"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CircleAlert, CircleCheck, History, LoaderCircle, Search, Send, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/format";
import { kiemTraSdt, taoKhachDeLenDon, type KetQuaKiem } from "./actions";

/**
 * TẠO ĐƠN CHO KHÁCH MỚI (06/10/2026) — hai bước: (1) nhập SĐT → kiểm khách đã từng mua
 * chưa; (2) khách mới → nhập tên/địa chỉ → mở form lên đơn Nhanh của trang khách. Xem actions.ts.
 */
export function TaoDonClient({ projectId, tenJob }: { projectId: number; tenJob: string }) {
  const router = useRouter();
  const [sdt, setSdt] = useState("");
  const [ten, setTen] = useState("");
  const [diaChi, setDiaChi] = useState("");
  const [ghiChu, setGhiChu] = useState("");
  const [kq, setKq] = useState<KetQuaKiem | null>(null);
  const [dangKiem, startKiem] = useTransition();
  const [dangTao, startTao] = useTransition();

  function kiem() {
    if (!sdt.trim()) return;
    startKiem(async () => {
      const r = await kiemTraSdt(projectId, sdt);
      setKq(r);
      if (r.loai === "co_ho_so" && !ten) setTen(r.ten);
    });
  }

  function tao() {
    startTao(async () => {
      const r = await taoKhachDeLenDon({ projectId, name: ten, phone: sdt, address: diaChi, note: ghiChu });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Đã tạo khách — mở form lên đơn");
      router.push(`/lead/${r.leadId}?lenDon=1`);
    });
  }

  const choTao = kq?.loai === "moi" || (kq?.loai === "co_ho_so" && !kq.cuaNguoiKhac);

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,32rem)_1fr]">
      <section className="hc-panel space-y-3 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="sdt">Bước 1 · Số điện thoại khách</Label>
          <div className="flex gap-2">
            <Input
              id="sdt"
              inputMode="tel"
              autoFocus
              placeholder="VD 0912 345 678"
              value={sdt}
              onChange={(e) => {
                setSdt(e.target.value);
                setKq(null);
              }}
              onKeyDown={(e) => e.key === "Enter" && kiem()}
              onBlur={() => !kq && kiem()}
              className="pointer-coarse:h-11"
            />
            <Button type="button" variant="outline" onClick={kiem} disabled={dangKiem || !sdt.trim()} className="pointer-coarse:h-11">
              {dangKiem ? <LoaderCircle className="animate-spin" /> : <Search />}
              Kiểm tra
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            CRM kiểm khách đã từng mua ở {tenJob} chưa (mọi hồ sơ cùng số, gồm cả đơn kéo từ Nhanh).
          </p>
        </div>

        {kq?.loai === "loi" && (
          <p className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-700 dark:text-rose-300">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {kq.error}
          </p>
        )}

        {kq?.loai === "da_mua" && (
          <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <p className="flex items-start gap-2 font-medium text-amber-800 dark:text-amber-300">
              <History className="mt-0.5 size-4 shrink-0" aria-hidden />
              Khách CŨ — đã mua {kq.soDon} đơn{kq.donCuoi ? `, gần nhất ${formatDate(kq.donCuoi)}` : ""}.
            </p>
            <p className="text-muted-foreground">
              {kq.ten} không phải khách mới. Lên đơn tái mua ở hồ sơ khách để giữ đúng lịch sử mua và người chăm.
            </p>
            <Link href={`/lead/${kq.leadId}`} className="text-primary inline-block font-medium underline-offset-2 hover:underline">
              Mở hồ sơ {kq.ten} →
            </Link>
          </div>
        )}

        {kq?.loai === "co_ho_so" && (
          <div className="space-y-1 rounded-lg border p-3 text-sm">
            <p className="flex items-start gap-2 font-medium">
              <UserRound className="mt-0.5 size-4 shrink-0" aria-hidden />
              Đã có hồ sơ {kq.ten} nhưng CHƯA từng mua
              {kq.nguoiPhuTrach ? ` · đang do ${kq.nguoiPhuTrach} phụ trách` : ""}.
            </p>
            {kq.cuaNguoiKhac ? (
              <p className="text-rose-600">Khách của người khác — nhờ người phụ trách hoặc QL lên đơn.</p>
            ) : (
              <p className="text-muted-foreground">Tạo đơn sẽ dùng lại hồ sơ này (không tạo trùng).</p>
            )}
          </div>
        )}

        {kq?.loai === "moi" && (
          <p className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-300">
            <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> Khách MỚI — chưa từng mua tại {tenJob}.
          </p>
        )}

        {choTao && (
          <div className="space-y-3 border-t pt-3">
            <p className="text-sm font-medium">Bước 2 · Thông tin khách</p>
            <div className="space-y-1.5">
              <Label htmlFor="ten">Tên khách *</Label>
              <Input id="ten" value={ten} onChange={(e) => setTen(e.target.value)} className="pointer-coarse:h-11" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dc">Địa chỉ (số nhà, đường)</Label>
              <Input id="dc" value={diaChi} onChange={(e) => setDiaChi(e.target.value)} className="pointer-coarse:h-11" />
              <p className="text-muted-foreground text-xs">Tỉnh/Phường, sản phẩm, giá, hãng vận chuyển chọn ở form lên đơn ngay sau đây.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="gc">Ghi chú</Label>
              <Textarea id="gc" rows={2} value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="VD khách giới thiệu bởi…" />
            </div>
            <Button type="button" onClick={tao} disabled={dangTao || !ten.trim()} className="w-full pointer-coarse:h-11">
              {dangTao ? <LoaderCircle className="animate-spin" /> : <Send />}
              Tiếp tục lên đơn
            </Button>
          </div>
        )}
      </section>

      <aside className="hc-panel text-muted-foreground hidden space-y-2 p-4 text-sm lg:block">
        <p className="text-foreground font-medium">Cách dùng</p>
        <ol className="list-decimal space-y-1 pl-4">
          <li>Nhập SĐT, bấm Kiểm tra.</li>
          <li>Khách mới: điền tên, địa chỉ → Tiếp tục lên đơn.</li>
          <li>Form lên đơn Nhanh mở sẵn: chọn sản phẩm, địa chỉ, hãng vận chuyển → gửi.</li>
        </ol>
        <p>Khách đã từng mua sẽ không tạo ở đây — mở hồ sơ khách để lên đơn tái mua.</p>
        <p>Khách bạn tạo thuộc về bạn: đơn tính doanh số cho bạn.</p>
      </aside>
    </div>
  );
}
