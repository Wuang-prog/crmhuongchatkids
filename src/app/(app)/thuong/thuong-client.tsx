"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Gift, LoaderCircle, Pause, Play, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { docDiem, tienCuaDiem, NHAN_AP_DUNG, NHAN_CHI_TIEU, NHAN_KY, type ApDung, type ChiTieu, type KyNhiemVu } from "@/lib/thuong";
import { doiNhiemVu, taoNhiemVu, tangThuong, traoNhiemVu, xoaThuong } from "./actions";
import { ChonSanPham, type SanPhamChon } from "../lead/[id]/chon-san-pham";

const oNhap =
  "border-input bg-card h-9 w-full rounded-lg border px-2 text-sm outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 pointer-coarse:h-11";

export type NguoiChon = { id: number; ten: string; vaiTro: string };

function QuyDoi({ diem }: { diem: string }) {
  const d = diem.trim() ? docDiem(diem) : null;
  return (
    <span className={`block text-[11px] ${diem.trim() && d == null ? "text-destructive" : "text-muted-foreground"}`}>
      {diem.trim() ? (d == null ? "Điểm phải là số nguyên dương" : `= ${formatMoney(tienCuaDiem(d))}`) : "100 điểm = 100.000₫"}
    </span>
  );
}

export function FormThuong({ projectId, nguoi, chonSan }: { projectId: number; nguoi: NguoiChon[]; chonSan?: number }) {
  const router = useRouter();
  const [userId, setUserId] = useState(chonSan && nguoi.some((n) => n.id === chonSan) ? String(chonSan) : "");
  const [diem, setDiem] = useState("");
  const [lyDo, setLyDo] = useState("");
  const [pending, startTransition] = useTransition();

  function luu(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const r = await tangThuong({ projectId, userId: Number(userId), diem, lyDo });
      if (r.ok) {
        toast.success("Đã thưởng — nhân viên nhận được thông báo");
        setDiem("");
        setLyDo("");
        router.refresh();
      } else toast.error(r.error);
    });
  }

  return (
    <form onSubmit={luu} className="space-y-2" id="thuong">
      <label className="block space-y-1 text-xs">
        <span className="text-muted-foreground font-semibold">Thưởng cho</span>
        <select className={oNhap} value={userId} onChange={(e) => setUserId(e.target.value)} required>
          <option value="">— Chọn nhân viên —</option>
          {nguoi.map((n) => (
            <option key={n.id} value={n.id}>
              {n.ten} · {n.vaiTro}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-xs">
        <span className="text-muted-foreground font-semibold">Số điểm</span>
        <input className={oNhap} value={diem} onChange={(e) => setDiem(e.target.value)} inputMode="numeric" placeholder="vd 100" required />
        <span className="flex flex-wrap gap-1.5 pt-0.5">
          {[50, 100, 200, 500].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDiem(String(d))}
              className="border-border bg-card hover:border-primary rounded-full border px-2.5 py-0.5 text-[11px] font-medium pointer-coarse:min-h-9"
            >
              {d} điểm
            </button>
          ))}
        </span>
        <QuyDoi diem={diem} />
      </label>
      <label className="block space-y-1 text-xs">
        <span className="text-muted-foreground font-semibold">Lý do thưởng</span>
        <textarea
          className={`${oNhap} h-auto min-h-16 py-1.5`}
          value={lyDo}
          onChange={(e) => setLyDo(e.target.value)}
          placeholder="vd Chốt 3 đơn combo trong ngày, khách khen tư vấn nhiệt tình"
          maxLength={300}
          required
        />
      </label>
      <Button type="submit" disabled={pending} className="w-full pointer-coarse:h-11">
        {pending ? <LoaderCircle className="size-4 animate-spin" /> : <Gift className="size-4" />} Thưởng điểm
      </Button>
    </form>
  );
}

export function FormNhiemVu({
  projectId,
  nguoi,
  homNay,
  sanPham,
}: {
  projectId: number;
  nguoi: NguoiChon[];
  homNay: string;
  /** Danh mục SP của cửa hàng job — chỉ tiêu "Sản phẩm (số lượng)". */
  sanPham: SanPhamChon[];
}) {
  const router = useRouter();
  const [ten, setTen] = useState("");
  const [moTa, setMoTa] = useState("");
  const [diem, setDiem] = useState("");
  const [chiTieu, setChiTieu] = useState<ChiTieu>("doanh_thu");
  const [mucTieu, setMucTieu] = useState("");
  const [sanPhamId, setSanPhamId] = useState("");
  const [ky, setKy] = useState<KyNhiemVu>("ngay");
  const [tuNgay, setTuNgay] = useState(homNay);
  const [denNgay, setDenNgay] = useState(homNay);
  const [apDung, setApDung] = useState<ApDung>("tat_ca");
  const [chon, setChon] = useState<Set<number>>(new Set());
  const [pending, startTransition] = useTransition();

  function luu(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      if (chiTieu === "san_pham" && !sanPhamId) {
        toast.error("Chọn sản phẩm.");
        return;
      }
      const r = await taoNhiemVu({ projectId, ten, moTa, diem, chiTieu, mucTieu, sanPhamId, ky, tuNgay, denNgay, apDung, userIds: [...chon] });
      if (r.ok) {
        toast.success("Đã đặt nhiệm vụ");
        setTen("");
        setMoTa("");
        setDiem("");
        setMucTieu("");
        router.refresh();
      } else toast.error(r.error);
    });
  }

  const nhanMuc =
    chiTieu === "doanh_thu"
      ? "Doanh thu tối thiểu (₫)"
      : chiTieu === "so_don"
        ? "Số đơn tối thiểu"
        : chiTieu === "san_pham"
          ? "Số lượng bán tối thiểu"
          : "Số khách tối thiểu";
  const mucDoc = chiTieu === "doanh_thu" && mucTieu.trim() ? docDiem(mucTieu) : null;

  return (
    <form onSubmit={luu} className="space-y-2">
      <label className="block space-y-1 text-xs">
        <span className="text-muted-foreground font-semibold">Tên nhiệm vụ</span>
        <input className={oNhap} value={ten} onChange={(e) => setTen(e.target.value)} placeholder="vd Doanh thu 10 triệu trong ngày" maxLength={120} required />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Chỉ tiêu</span>
          <select className={oNhap} value={chiTieu} onChange={(e) => setChiTieu(e.target.value as ChiTieu)}>
            {(Object.keys(NHAN_CHI_TIEU) as ChiTieu[]).map((k) => (
              <option key={k} value={k}>{NHAN_CHI_TIEU[k]}</option>
            ))}
          </select>
        </label>
        {chiTieu !== "tay" ? (
          <label className="space-y-1 text-xs">
            <span className="text-muted-foreground font-semibold">{nhanMuc}</span>
            <input className={oNhap} value={mucTieu} onChange={(e) => setMucTieu(e.target.value)} inputMode="numeric" placeholder={chiTieu === "doanh_thu" ? "10000000" : "5"} required />
            {mucDoc != null && <span className="text-muted-foreground block text-[11px]">= {formatMoney(mucDoc)}</span>}
          </label>
        ) : (
          <p className="text-muted-foreground self-end pb-2 text-[11px]">Admin tự bấm trao khi nhân viên hoàn thành.</p>
        )}
      </div>
      {chiTieu === "san_pham" && (
        <div className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Sản phẩm</span>
          {sanPham.length > 0 ? (
            <ChonSanPham ds={sanPham} value={sanPhamId} onChange={setSanPhamId} />
          ) : (
            <p className="text-destructive">Job chưa có danh mục sản phẩm Nhanh.</p>
          )}
          <span className="text-muted-foreground block text-[11px]">Đếm số lượng bán trong kỳ (đơn không huỷ/hoàn), không tính dòng quà tặng giá 0.</span>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Kỳ</span>
          <select className={oNhap} value={ky} onChange={(e) => setKy(e.target.value as KyNhiemVu)}>
            {(Object.keys(NHAN_KY) as KyNhiemVu[]).map((k) => (
              <option key={k} value={k}>{NHAN_KY[k]}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="text-muted-foreground font-semibold">Điểm thưởng</span>
          <input className={oNhap} value={diem} onChange={(e) => setDiem(e.target.value)} inputMode="numeric" placeholder="vd 200" required />
          <QuyDoi diem={diem} />
        </label>
      </div>
      {ky === "khoang" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 text-xs">
            <span className="text-muted-foreground font-semibold">Từ ngày</span>
            <input type="date" className={oNhap} value={tuNgay} onChange={(e) => setTuNgay(e.target.value)} required />
          </label>
          <label className="space-y-1 text-xs">
            <span className="text-muted-foreground font-semibold">Đến ngày</span>
            <input type="date" className={oNhap} value={denNgay} onChange={(e) => setDenNgay(e.target.value)} required />
          </label>
        </div>
      )}
      <label className="block space-y-1 text-xs">
        <span className="text-muted-foreground font-semibold">Áp dụng cho</span>
        <select className={oNhap} value={apDung} onChange={(e) => setApDung(e.target.value as ApDung)}>
          {(Object.keys(NHAN_AP_DUNG) as ApDung[]).map((k) => (
            <option key={k} value={k}>{NHAN_AP_DUNG[k]}</option>
          ))}
        </select>
      </label>
      {apDung === "chon" && (
        <div className="border-border flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-lg border p-2">
          {nguoi.map((n) => {
            const co = chon.has(n.id);
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => setChon((s) => { const m = new Set(s); if (co) m.delete(n.id); else m.add(n.id); return m; })}
                className={`rounded-full border px-2.5 py-1 text-xs pointer-coarse:min-h-9 ${co ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
              >
                {n.ten}
              </button>
            );
          })}
        </div>
      )}
      <label className="block space-y-1 text-xs">
        <span className="text-muted-foreground font-semibold">Ghi chú cho nhân viên (tuỳ chọn)</span>
        <input className={oNhap} value={moTa} onChange={(e) => setMoTa(e.target.value)} placeholder="vd Tính đơn không huỷ/hoàn" maxLength={300} />
      </label>
      <Button type="submit" disabled={pending} className="w-full pointer-coarse:h-11">
        {pending && <LoaderCircle className="size-4 animate-spin" />} Đặt nhiệm vụ
      </Button>
    </form>
  );
}

export function NutTrao({ projectId, nhiemVuId, userId, ngay, diem }: { projectId: number; nhiemVuId: number; userId: number; ngay: string; diem: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      disabled={pending}
      className="h-7 px-2.5 text-xs pointer-coarse:h-9"
      onClick={() =>
        startTransition(async () => {
          const r = await traoNhiemVu({ projectId, nhiemVuId, userId, ngay });
          if (r.ok) {
            toast.success(r.thongBao ?? "Đã trao thưởng");
            router.refresh();
          } else toast.error(r.error);
        })
      }
    >
      {pending ? <LoaderCircle className="size-3.5 animate-spin" /> : <Gift className="size-3.5" />} Trao {diem.toLocaleString("vi-VN")} điểm
    </Button>
  );
}

export function NutNhiemVu({ projectId, id, dangChay }: { projectId: number; id: number; dangChay: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const lam = (o: { dangChay?: boolean; xoa?: boolean }) =>
    startTransition(async () => {
      const r = await doiNhiemVu({ projectId, id, ...o });
      if (r.ok) router.refresh();
      else toast.error(r.error);
    });
  return (
    <span className="flex shrink-0 gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => lam({ dangChay: !dangChay })}
        className="text-muted-foreground hover:text-foreground rounded-md p-1.5"
        aria-label={dangChay ? "Tạm dừng" : "Chạy lại"}
        title={dangChay ? "Tạm dừng" : "Chạy lại"}
      >
        {dangChay ? <Pause className="size-4" /> : <Play className="size-4" />}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (confirm("Xoá nhiệm vụ? Điểm đã trao vẫn giữ nguyên.")) lam({ xoa: true });
        }}
        className="text-muted-foreground hover:text-destructive rounded-md p-1.5"
        aria-label="Xoá nhiệm vụ"
        title="Xoá nhiệm vụ"
      >
        <Trash2 className="size-4" />
      </button>
    </span>
  );
}

export function NutXoaThuong({ projectId, id }: { projectId: number; id: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!confirm("Xoá khoản thưởng này (ghi nhầm)?")) return;
        startTransition(async () => {
          const r = await xoaThuong({ projectId, id });
          if (r.ok) router.refresh();
          else toast.error(r.error);
        });
      }}
      className="text-muted-foreground hover:text-destructive rounded-md p-1"
      aria-label="Xoá khoản thưởng"
    >
      <Trash2 className="size-3.5" />
    </button>
  );
}
