"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, LoaderCircle, Rocket } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDate, formatMoney } from "@/lib/format";
import { BIEN_MAU, dienMauTin } from "@/lib/chien-dich-resale-thuan";
import type { KhachChon } from "@/lib/chien-dich-resale";
import { taoChienDichAction, xemTruocKhach } from "../actions";

const MAU_NHANH = [
  { nhan: "Sắp hết hàng (25–40 ngày)", tu: 25, den: 40 },
  { nhan: "Lâu chưa mua (60–120 ngày)", tu: 60, den: 120 },
  { nhan: "Khách ngủ đông (120–365 ngày)", tu: 120, den: 365 },
];

const soNgay = (iso: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000) : null);

/** Form tạo chiến dịch (08/10/2026): lọc → xem trước → mẫu tin → chia người → tạo. */
export function TaoChienDichClient({
  projectId,
  mauMacDinh,
  nguoiGui,
  doi,
}: {
  projectId: number;
  mauMacDinh: string;
  nguoiGui: string;
  doi: { id: number; ten: string; vaiTro: string }[];
}) {
  const router = useRouter();
  const [ten, setTen] = useState("");
  const [tu, setTu] = useState(25);
  const [den, setDen] = useState(40);
  const [sanPham, setSanPham] = useState("");
  const [soDonTu, setSoDonTu] = useState(1);
  const [tongMuaTu, setTongMuaTu] = useState(0);
  const [gioiHan, setGioiHan] = useState(300);
  const [boQua, setBoQua] = useState(true);
  const [mau, setMau] = useState(mauMacDinh);
  const [nguoi, setNguoi] = useState<Set<number>>(new Set());
  const [xem, setXem] = useState<{ tong: number; soLay: number; mau: KhachChon[] } | null>(null);
  const [dangXem, startXem] = useTransition();
  const [dangTao, startTao] = useTransition();

  const loc = { soNgayTu: tu, soNgayDen: den, sanPham, soDonTu, tongMuaTu, gioiHan, boQuaDangTrongCd: boQua };

  function xemTruoc() {
    startXem(async () => {
      const r = await xemTruocKhach(projectId, loc);
      if (!r.ok) return void toast.error(r.error);
      setXem(r);
    });
  }

  function tao() {
    startTao(async () => {
      const r = await taoChienDichAction({ projectId, ten, mauTin: mau, loc, nguoi: [...nguoi] });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Đã tạo chiến dịch với ${r.soKhach} khách`);
      router.push(`/chien-dich/${r.id}`);
    });
  }

  const mauVd = xem?.mau[0];
  const tinVd = dienMauTin(mau, {
    ten: mauVd?.ten ?? "Nguyễn Thị Hoa",
    sanPham: mauVd?.sanPham ?? "Canxi Hàn",
    soNgay: mauVd ? soNgay(mauVd.muaCuoi) : 30,
    nguoiGui,
  });

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="hc-panel space-y-3 p-4">
        <p className="font-heading text-sm font-semibold">1 · Chọn khách cũ</p>
        <div className="flex flex-wrap gap-1.5">
          {MAU_NHANH.map((m) => (
            <button
              key={m.nhan}
              type="button"
              onClick={() => {
                setTu(m.tu);
                setDen(m.den);
                setXem(null);
              }}
              className={
                "rounded-md border px-2 py-1 text-xs " +
                (tu === m.tu && den === m.den ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50")
              }
            >
              {m.nhan}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="tu">Mua lần cuối cách đây ít nhất (ngày)</Label>
            <Input id="tu" type="number" min={0} value={tu} onChange={(e) => (setTu(Number(e.target.value)), setXem(null))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="den">… và nhiều nhất (ngày)</Label>
            <Input id="den" type="number" min={0} value={den} onChange={(e) => (setDen(Number(e.target.value)), setXem(null))} />
          </div>
          <div className="col-span-2 space-y-1">
            <Label htmlFor="sp">Từng mua sản phẩm (tên chứa chữ — bỏ trống = mọi SP)</Label>
            <Input id="sp" placeholder="VD canxi, lotte, gạc hươu" value={sanPham} onChange={(e) => (setSanPham(e.target.value), setXem(null))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sd">Số đơn đã giao từ</Label>
            <Input id="sd" type="number" min={1} value={soDonTu} onChange={(e) => (setSoDonTu(Number(e.target.value)), setXem(null))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="tm">Tổng đã mua từ (₫)</Label>
            <Input id="tm" type="number" min={0} step={100000} value={tongMuaTu} onChange={(e) => (setTongMuaTu(Number(e.target.value)), setXem(null))} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="gh">Tối đa số khách</Label>
            <Input id="gh" type="number" min={1} max={2000} value={gioiHan} onChange={(e) => (setGioiHan(Number(e.target.value)), setXem(null))} />
          </div>
          <label className="flex items-end gap-2 pb-2 text-sm">
            <Checkbox checked={boQua} onCheckedChange={(v: boolean | "indeterminate") => (setBoQua(v === true), setXem(null))} />
            Bỏ khách đang ở chiến dịch khác
          </label>
        </div>
        <p className="text-muted-foreground text-xs">
          Tự loại: khách sỉ, khách đã ẩn, khách đã TỪ CHỐI nhận tin, khách đang có đơn mới chưa giao.
        </p>
        <Button type="button" variant="outline" onClick={xemTruoc} disabled={dangXem}>
          {dangXem ? <LoaderCircle className="animate-spin" /> : <Eye />} Xem trước danh sách
        </Button>

        {xem && (
          <div className="space-y-2 border-t pt-2">
            <p className="text-sm">
              <b>{xem.tong.toLocaleString("vi-VN")}</b> khách khớp
              {xem.tong > xem.soLay ? ` · lấy ${xem.soLay} người mua gần nhất` : ""}.
            </p>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="text-muted-foreground">
                  <tr className="border-b text-left">
                    <th className="py-1 font-medium">Khách</th>
                    <th className="py-1 font-medium">Mua cuối</th>
                    <th className="py-1 font-medium">SP gần nhất</th>
                    <th className="py-1 text-right font-medium">Tổng mua</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {xem.mau.map((k) => (
                    <tr key={k.leadId} className="border-b last:border-0">
                      <td className="py-1">{k.ten}</td>
                      <td className="py-1">{k.muaCuoi ? `${formatDate(k.muaCuoi)} (${soNgay(k.muaCuoi)}n)` : "—"}</td>
                      <td className="max-w-40 truncate py-1">{k.sanPham ?? "—"}</td>
                      <td className="py-1 text-right">{formatMoney(k.tongMua)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className="hc-panel space-y-3 p-4">
        <p className="font-heading text-sm font-semibold">2 · Soạn tin & chia người</p>
        <div className="space-y-1">
          <Label htmlFor="ten">Tên chiến dịch *</Label>
          <Input id="ten" placeholder="VD Nhắc mua lại canxi tháng 10" value={ten} onChange={(e) => setTen(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="mau">Mẫu tin nhắn *</Label>
          <Textarea id="mau" rows={5} value={mau} onChange={(e) => setMau(e.target.value)} />
          <p className="text-muted-foreground text-xs">
            Biến tự điền: {BIEN_MAU.join(" ")} — tên gọi (chữ cuối), sản phẩm đơn gần nhất, số ngày từ lần mua cuối, tên người gửi.
          </p>
        </div>
        <div className="bg-muted/40 rounded-lg p-2 text-sm">
          <p className="text-muted-foreground mb-1 text-xs">Ví dụ tin {mauVd ? `gửi ${mauVd.ten}` : ""}:</p>
          <p className="whitespace-pre-wrap">{tinVd}</p>
        </div>
        <div className="space-y-1">
          <Label>Chia cho (giữ người đang chăm khách nếu có trong danh sách, còn lại chia đều)</Label>
          <div className="grid max-h-48 grid-cols-2 gap-1 overflow-y-auto">
            {doi.map((u) => (
              <label key={u.id} className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-muted/50">
                <Checkbox
                  checked={nguoi.has(u.id)}
                  onCheckedChange={() =>
                    setNguoi((s) => {
                      const n = new Set(s);
                      if (n.has(u.id)) n.delete(u.id);
                      else n.add(u.id);
                      return n;
                    })
                  }
                />
                <span className="truncate">
                  {u.ten} <span className="text-muted-foreground text-xs">· {u.vaiTro}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <Button type="button" className="w-full" onClick={tao} disabled={dangTao || !ten.trim() || !xem || xem.tong === 0}>
          {dangTao ? <LoaderCircle className="animate-spin" /> : <Rocket />}
          Tạo chiến dịch{xem ? ` (${xem.soLay} khách)` : ""}
        </Button>
        {!xem && <p className="text-muted-foreground text-center text-xs">Bấm “Xem trước danh sách” trước khi tạo.</p>}
      </section>
    </div>
  );
}
