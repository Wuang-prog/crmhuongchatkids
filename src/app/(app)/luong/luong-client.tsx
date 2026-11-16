"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, PencilLine, Plus, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NHAN_THANH_PHAN, thanhPhanMoi, type LoaiThanhPhan, type ThanhPhan } from "@/lib/luong-thuan";
import { luuNhanSuLuong, luuNhapThang, xoaNhanSuLuong } from "./actions";

type NhanSu = {
  id: number;
  ten: string;
  viTri: string;
  userId: number | null;
  projectIds: number[];
  congThuc: ThanhPhan[];
  thuTu: number;
  active: boolean;
  ghiChu: string | null;
};
type TaiKhoan = { id: number; ten: string; role: string };
type Job = { id: number; ten: string };

const o = "border-input bg-card h-9 w-full rounded-md border px-2 text-sm max-md:text-base";

function OSo({ value, onChange, dv }: { value: number; onChange: (n: number) => void; dv: string }) {
  return (
    <label className="flex items-center gap-1.5">
      <Input inputMode="decimal" value={String(value)} onChange={(e) => onChange(Number(e.target.value.replace(/[^\d.]/g, "")) || 0)} className="h-9 w-32 text-right tabular-nums max-md:text-base" />
      <span className="text-muted-foreground text-xs">{dv}</span>
    </label>
  );
}

function SuaThanhPhan({ t, onChange }: { t: ThanhPhan; onChange: (t: ThanhPhan) => void }) {
  switch (t.loai) {
    case "co_dinh":
      return <OSo value={t.tien} onChange={(n) => onChange({ ...t, tien: n })} dv="đ / tháng" />;
    case "pt_doanh_thu":
    case "pt_san":
    case "pt_ads":
    case "pt_upsale":
      return <OSo value={t.pt} onChange={(n) => onChange({ ...t, pt: n })} dv="%" />;
    case "pt_doanh_thu_nguon":
    case "pt_loi_nhuan_nguon":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <OSo value={t.pt} onChange={(n) => onChange({ ...t, pt: n })} dv="%" />
          <label className="flex items-center gap-1.5 text-xs">
            nguồn
            <Input value={t.nguon} onChange={(e) => onChange({ ...t, nguon: e.target.value })} className="h-9 w-28 max-md:text-base" />
          </label>
        </div>
      );
    case "don_van_chuyen":
      return (
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="flex items-center gap-1">nội <OSo value={t.noi} onChange={(n) => onChange({ ...t, noi: n })} dv="đ" /></span>
          <span className="flex items-center gap-1">tỉnh <OSo value={t.tinh} onChange={(n) => onChange({ ...t, tinh: n })} dv="đ" /></span>
          <span className="flex items-center gap-1">sàn <OSo value={t.san} onChange={(n) => onChange({ ...t, san: n })} dv="đ" /></span>
        </div>
      );
    case "theo_bai":
      return <OSo value={t.donGia} onChange={(n) => onChange({ ...t, donGia: n })} dv="đ / bài" />;
    case "lieu_trinh":
      return <OSo value={t.donGia} onChange={(n) => onChange({ ...t, donGia: n })} dv="đ / liệu trình" />;
  }
}

/** THÊM / SỬA NHÂN SỰ LƯƠNG — chỉ admin. */
export function SuaNhanSuLuong({ ns, taiKhoan, jobs }: { ns: NhanSu | null; taiKhoan: TaiKhoan[]; jobs: Job[] }) {
  const router = useRouter();
  const goc = (): NhanSu => ns ?? { id: 0, ten: "", viTri: "", userId: null, projectIds: [1, 2].filter((j) => jobs.some((x) => x.id === j)), congThuc: [], thuTu: 99, active: true, ghiChu: null };
  const [mo, setMo] = useState(false);
  const [f, setF] = useState<NhanSu>(goc);
  const [them, setThem] = useState<LoaiThanhPhan>("co_dinh");
  const [dang, start] = useTransition();
  const doi = (p: Partial<NhanSu>) => setF((x) => ({ ...x, ...p }));

  return (
    <Dialog
      open={mo}
      onOpenChange={(v: boolean) => {
        setMo(v);
        if (v) setF(goc());
      }}
    >
      <DialogTrigger asChild>
        {ns ? (
          <Button size="sm" variant="ghost" title="Sửa công thức" className="pointer-coarse:h-11">
            <Settings2 className="size-4" aria-hidden />
          </Button>
        ) : (
          <Button size="sm" className="pointer-coarse:h-11">
            <Plus className="size-4" aria-hidden /> Thêm nhân sự
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading">{ns ? `Công thức lương · ${ns.ten}` : "Thêm nhân sự vào bảng lương"}</DialogTitle>
          <DialogDescription>Lương = tổng các thành phần + thưởng khác − trừ khác (nhập theo tháng).</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ls-ten">Tên</Label>
              <Input id="ls-ten" value={f.ten} onChange={(e) => doi({ ten: e.target.value })} maxLength={80} className="h-9 max-md:text-base" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ls-vt">Vị trí</Label>
              <Input id="ls-vt" value={f.viTri} onChange={(e) => doi({ viTri: e.target.value })} maxLength={60} placeholder="vd CSKH, Kho, Content" className="h-9 max-md:text-base" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ls-tk">Tài khoản CRM (để tự lấy doanh thu)</Label>
              <select id="ls-tk" value={f.userId ?? ""} onChange={(e) => doi({ userId: e.target.value ? Number(e.target.value) : null })} className={o}>
                <option value="">— không gắn —</option>
                {taiKhoan.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.ten} ({t.role})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <span className="text-sm font-medium">Tính số liệu ở job</span>
              <div className="flex flex-wrap gap-3 pt-1.5">
                {jobs.map((j) => (
                  <label key={j.id} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={f.projectIds.includes(j.id)}
                      onChange={(e) => doi({ projectIds: e.target.checked ? [...f.projectIds, j.id] : f.projectIds.filter((x) => x !== j.id) })}
                    />
                    {j.ten}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-sm font-medium">Thành phần lương</span>
            {f.congThuc.length === 0 && <p className="text-muted-foreground text-xs">Chưa có thành phần nào.</p>}
            {f.congThuc.map((t, i) => (
              <div key={i} className="bg-muted/40 flex flex-wrap items-center gap-2 rounded-md p-2">
                <span className="min-w-0 basis-full text-xs font-medium sm:basis-56">{NHAN_THANH_PHAN[t.loai]}</span>
                <div className="min-w-0 flex-1">
                  <SuaThanhPhan t={t} onChange={(m) => doi({ congThuc: f.congThuc.map((x, j) => (j === i ? m : x)) })} />
                </div>
                <button type="button" title="Bỏ" className="text-muted-foreground hover:text-destructive rounded p-1.5" onClick={() => doi({ congThuc: f.congThuc.filter((_, j) => j !== i) })}>
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </div>
            ))}
            <div className="flex gap-2">
              <select value={them} onChange={(e) => setThem(e.target.value as LoaiThanhPhan)} className={o}>
                {(Object.keys(NHAN_THANH_PHAN) as LoaiThanhPhan[]).map((k) => (
                  <option key={k} value={k}>
                    {NHAN_THANH_PHAN[k]}
                  </option>
                ))}
              </select>
              <Button type="button" variant="outline" size="sm" className="h-9 shrink-0" onClick={() => doi({ congThuc: [...f.congThuc, thanhPhanMoi(them)] })}>
                <Plus className="size-4" aria-hidden /> Thêm
              </Button>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <Input value={f.ghiChu ?? ""} onChange={(e) => doi({ ghiChu: e.target.value })} maxLength={300} placeholder="Ghi chú" className="h-9 max-md:text-base" />
            <label className="flex items-center gap-1.5 text-xs">
              Thứ tự
              <Input inputMode="numeric" value={String(f.thuTu)} onChange={(e) => doi({ thuTu: Number(e.target.value.replace(/\D/g, "")) || 0 })} className="h-9 w-16 max-md:text-base" />
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={f.active} onChange={(e) => doi({ active: e.target.checked })} /> Đang làm
            </label>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {ns ? (
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={dang}
              onClick={() => {
                if (!confirm(`Xoá ${ns.ten} khỏi bảng lương (cả số đã nhập các tháng)?`)) return;
                start(async () => {
                  const r = await xoaNhanSuLuong(ns.id);
                  if (!r.ok) return void toast.error(r.loi);
                  toast.success("Đã xoá");
                  setMo(false);
                  router.refresh();
                });
              }}
            >
              <Trash2 className="size-4" aria-hidden /> Xoá
            </Button>
          ) : (
            <span />
          )}
          <Button
            disabled={dang || !f.ten.trim()}
            onClick={() =>
              start(async () => {
                const r = await luuNhanSuLuong({ ...f, id: ns?.id ?? null, ghiChu: f.ghiChu ?? "" });
                if (!r.ok) return void toast.error(r.loi);
                toast.success("Đã lưu");
                setMo(false);
                router.refresh();
              })
            }
          >
            {dang && <LoaderCircle className="animate-spin" />} Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type ChiSoHien = { khoa: string; nhan: string; tien: boolean; tuDong: number | null; tuyChon?: "bang0" | "sua_de" };

/** NHẬP SỐ THÁNG — admin + kế toán. Ô trống = dùng số CRM tự tính. */
export function NhapSoThang({ nhanSuId, ten, thang, chiSo, nhap }: { nhanSuId: number; ten: string; thang: string; chiSo: ChiSoHien[]; nhap: Record<string, unknown> }) {
  const router = useRouter();
  const goc = () => {
    const x: Record<string, string> = {};
    for (const k of [...chiSo.map((c) => c.khoa), "thuongKhac", "truKhac", "ghiChu"]) x[k] = nhap[k] == null ? "" : String(nhap[k]);
    return x;
  };
  const [mo, setMo] = useState(false);
  const [f, setF] = useState<Record<string, string>>(goc);
  const [dang, start] = useTransition();
  const o = (k: string, nhan: string, goiY?: string) => (
    <div key={k} className="space-y-1">
      <Label htmlFor={`lt-${k}`} className="text-xs">
        {nhan}
      </Label>
      <Input
        id={`lt-${k}`}
        inputMode="numeric"
        value={f[k] ?? ""}
        placeholder={goiY ?? ""}
        onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value.replace(/[^\d]/g, "") }))}
        className="h-9 text-right tabular-nums max-md:text-base"
      />
    </div>
  );
  return (
    <Dialog
      open={mo}
      onOpenChange={(v: boolean) => {
        setMo(v);
        if (v) setF(goc());
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="pointer-coarse:h-11">
          <PencilLine className="size-4" aria-hidden /> Nhập số
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading">
            {ten} · tháng {thang.slice(5)}/{thang.slice(0, 4)}
          </DialogTitle>
          <DialogDescription>Ô để trống = dùng số CRM tự tính (hiện mờ trong ô). Gõ số để sửa đè.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 sm:grid-cols-2">
          {chiSo.map((c) => o(c.khoa, c.nhan, c.tuyChon === "bang0" ? "bỏ trống = 0" : c.tuyChon === "sua_de" ? "bỏ trống = CRM tự tính theo công thức" : c.tuDong == null ? "CRM chưa tính — nhập tay" : c.tuDong.toLocaleString("vi-VN")))}
          {o("thuongKhac", "Thưởng khác (đ)")}
          {o("truKhac", "Trừ khác / tạm ứng (đ)")}
        </div>
        <Input value={f.ghiChu ?? ""} onChange={(e) => setF((x) => ({ ...x, ghiChu: e.target.value }))} maxLength={300} placeholder="Ghi chú tháng" className="h-9 max-md:text-base" />
        <DialogFooter>
          <Button variant="outline" onClick={() => setMo(false)}>
            Thôi
          </Button>
          <Button
            disabled={dang}
            onClick={() =>
              start(async () => {
                const r = await luuNhapThang({ nhanSuId, thang, nhap: f });
                if (!r.ok) return void toast.error(r.loi);
                toast.success("Đã lưu số tháng");
                setMo(false);
                router.refresh();
              })
            }
          >
            {dang && <LoaderCircle className="animate-spin" />} Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
