"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CloudUpload, LoaderCircle, PackagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DateField } from "@/components/date-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/format";
import { boDau } from "@/lib/ai/hoi-ai-thuan";
import { tinhDongPhieu } from "@/lib/kho-nhap-dau-thuan";
import { boPhieuNhap, boTonDau, chotChuaRo, dayPhieuNhanh, lapPhieuNhap, luuTonDau, nhapGiaPhieu } from "./nhap-dau-actions";

export type SpKho = { nhanhId: number; ten: string; ma: string | null };
type DongTon = { pid: number; ten: string | null; ma: string | null; ngay: string; sl: number; giaTri: number; ghiChu: string | null; boi: string | null };
export type Phieu = {
  id: number;
  soPhieu: string;
  ngay: string;
  ncc: string | null;
  nguoiGiao: string | null;
  nvMua: string | null;
  dienGiai: string | null;
  tongTien: number;
  tienCk: number;
  giaTri: number;
  boi: string | null;
  luc: string;
  nhanhTrangThai: string;
  nhanhBillId: number | null;
  nhanhLoi: string | null;
  thieuGia: boolean;
  dong: { id: number; pid: number; ten: string | null; ma: string | null; dvt: string | null; sl: number; donGia: number; tyLeCk: number; tienCk: number; giaTri: number }[];
};

const ngayVn = (iso: string) => iso.split("-").reverse().join("/");
const chiSo = (s: string) => s.replace(/[^\d]/g, "");
const soNhom = (s: string) => (s ? Number(s).toLocaleString("vi-VN") : "");

/** Ô chọn sản phẩm: gõ tên hoặc mã, không dấu cũng tìm được. */
function ChonSp({ ds, chon, onChon, id }: { ds: SpKho[]; chon: SpKho | null; onChon: (s: SpKho | null) => void; id: string }) {
  const [tim, setTim] = useState("");
  const goiY = useMemo(() => {
    const t = boDau(tim.trim());
    if (!t) return [];
    return ds.filter((s) => boDau(s.ten).includes(t) || boDau(s.ma ?? "").includes(t)).slice(0, 8);
  }, [tim, ds]);
  if (chon) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1 text-sm">
        <span className="min-w-0">
          {chon.ten}
          {chon.ma && <span className="text-muted-foreground ml-1.5 font-mono text-xs">{chon.ma}</span>}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={() => { setTim(""); onChon(null); }}>
          Đổi
        </Button>
      </div>
    );
  }
  return (
    <div>
      <Input id={id} value={tim} onChange={(e) => setTim(e.target.value)} placeholder="Gõ tên hoặc mã sản phẩm…" autoComplete="off" />
      {goiY.length > 0 && (
        <ul className="mt-1 max-h-48 overflow-y-auto rounded-md border text-sm">
          {goiY.map((s) => (
            <li key={s.nhanhId}>
              <button type="button" className="hover:bg-muted w-full px-2.5 py-1.5 text-left" onClick={() => onChon(s)}>
                {s.ten}
                {s.ma && <span className="text-muted-foreground ml-1.5 font-mono text-xs">{s.ma}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FormTonDau({
  projectId,
  sanPham,
  xemTien,
  mocNgay,
  homNay,
  sua,
  open,
  onOpenChange,
}: {
  projectId: number;
  sanPham: SpKho[];
  xemTien: boolean;
  mocNgay: string;
  homNay: string;
  sua: DongTon | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const router = useRouter();
  const [chon, setChon] = useState<SpKho | null>(sua ? { nhanhId: sua.pid, ten: sua.ten ?? `SP #${sua.pid}`, ma: sua.ma } : null);
  const [ngay, setNgay] = useState(sua?.ngay ?? homNay);
  const [sl, setSl] = useState(sua ? String(sua.sl) : "");
  const [giaTri, setGiaTri] = useState(sua?.giaTri ? String(sua.giaTri) : "");
  const [ghiChu, setGhiChu] = useState(sua?.ghiChu ?? "");
  const [dang, start] = useTransition();
  // Cất và Thêm: giữ nguyên ngày, xoá phần còn lại để nhập mã tiếp theo.
  const luu = (themTiep: boolean) => {
    if (!chon) return void toast.error("Chọn hàng hoá.");
    if (sl === "") return void toast.error("Nhập số lượng tồn (hết hàng thì nhập 0).");
    if (!ngay) return void toast.error("Chọn ngày tồn đầu.");
    start(async () => {
      const r = await luuTonDau({ projectId, nhanhId: chon.nhanhId, ngay, sl: Number(sl), giaTri: Number(giaTri || 0), ghiChu });
      if (!r.ok) return void toast.error(r.loi);
      toast.success(`Đã lưu tồn đầu ${ngayVn(ngay)}: ${chon.ten}`);
      router.refresh();
      if (themTiep) {
        setChon(null);
        setSl("");
        setGiaTri("");
        setGhiChu("");
      } else onOpenChange(false);
    });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading">Nhập chi tiết tồn đầu</DialogTitle>
          <DialogDescription>
            Tồn được tính từ <b>ngày tồn đầu</b>, không phải ngày nhập phiếu: nhập xuất từ ngày đó đến nay được tính tiếp. Mỗi mã có một dòng, nhập lại sẽ thay dòng cũ.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="td-sp">Hàng hoá</Label>
            {sua ? <p className="rounded-md border px-2.5 py-1.5 text-sm">{chon?.ten}</p> : <ChonSp id="td-sp" ds={sanPham} chon={chon} onChon={setChon} />}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="td-ngay">Ngày tồn đầu</Label>
              <DateField id="td-ngay" value={ngay} onChange={setNgay} min={mocNgay} max={homNay} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="td-sl">Số lượng tồn</Label>
              <Input id="td-sl" inputMode="numeric" value={soNhom(sl)} onChange={(e) => setSl(chiSo(e.target.value))} placeholder="0" />
            </div>
            {xemTien && (
              <div className="space-y-1.5">
                <Label htmlFor="td-gt">Giá trị tồn</Label>
                <Input id="td-gt" inputMode="numeric" value={soNhom(giaTri)} onChange={(e) => setGiaTri(chiSo(e.target.value))} placeholder="0" />
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="td-gc">Ghi chú</Label>
            <Input id="td-gc" value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} maxLength={300} placeholder="vd kiểm kho đầu tháng 11" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Đóng
          </Button>
          <Button variant="outline" disabled={dang} onClick={() => luu(false)}>
            Cất
          </Button>
          {!sua && (
            <Button disabled={dang} onClick={() => luu(true)}>
              {dang && <LoaderCircle className="animate-spin" />} Cất và Thêm
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function TonDauPanel({
  projectId,
  ds,
  sanPham,
  xemTien,
  laAdmin,
  mocNgay,
  homNay,
}: {
  projectId: number;
  ds: DongTon[];
  sanPham: SpKho[];
  xemTien: boolean;
  laAdmin: boolean;
  mocNgay: string;
  homNay: string;
}) {
  const router = useRouter();
  const [mo, setMo] = useState<{ khoa: string; sua: DongTon | null } | null>(null);
  const [tim, setTim] = useState("");
  const [dang, start] = useTransition();
  const hien = useMemo(() => {
    const t = boDau(tim.trim());
    return t ? ds.filter((d) => boDau(d.ten ?? "").includes(t) || boDau(d.ma ?? "").includes(t)) : ds;
  }, [ds, tim]);
  return (
    <section className="hc-panel space-y-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-heading mr-auto text-sm font-semibold">Tồn đầu ({ds.length} mã)</h2>
        <Input value={tim} onChange={(e) => setTim(e.target.value)} placeholder="Tìm kiếm" aria-label="Tìm trong tồn đầu" className="h-9 w-44 pointer-coarse:h-11" />
        <Button size="sm" className="pointer-coarse:h-11" onClick={() => setMo({ khoa: `moi-${Date.now()}`, sua: null })}>
          <PackagePlus className="size-4" /> Nhập tồn đầu
        </Button>
      </div>
      {hien.length === 0 ? (
        <p className="text-muted-foreground py-4 text-center text-sm">{ds.length ? "Không có mã nào khớp." : "Chưa có tồn đầu. Mã chưa nhập vẫn tính tồn như hiện tại."}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground border-b text-left text-xs">
              <tr>
                <th className="py-1.5 pr-2 font-medium">Mã hàng</th>
                <th className="py-1.5 pr-2 font-medium">Tên hàng</th>
                <th className="py-1.5 pr-2 font-medium">Ngày tồn đầu</th>
                <th className="py-1.5 pr-2 text-right font-medium">Số lượng tồn</th>
                {xemTien && <th className="py-1.5 pr-2 text-right font-medium">Giá trị tồn</th>}
                <th className="py-1.5 pr-2 font-medium max-sm:hidden">Người nhập</th>
                <th className="py-1.5 text-right font-medium">Chức năng</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {hien.map((d) => (
                <tr key={d.pid} className="border-border/60 border-b last:border-0">
                  <td className="py-1.5 pr-2 font-mono text-xs">{d.ma ?? "—"}</td>
                  <td className="py-1.5 pr-2">
                    {d.ten ?? `SP #${d.pid}`}
                    {d.ghiChu && <span className="text-muted-foreground block text-xs">{d.ghiChu}</span>}
                  </td>
                  <td className="py-1.5 pr-2 whitespace-nowrap">{ngayVn(d.ngay)}</td>
                  <td className="py-1.5 pr-2 text-right font-semibold">{d.sl.toLocaleString("vi-VN")}</td>
                  {xemTien && <td className="py-1.5 pr-2 text-right">{formatMoney(d.giaTri)}</td>}
                  <td className="text-muted-foreground py-1.5 pr-2 text-xs max-sm:hidden">{d.boi ?? "—"}</td>
                  <td className="py-1.5 text-right whitespace-nowrap">
                    <Button size="icon" variant="ghost" aria-label={`Sửa tồn đầu ${d.ten ?? ""}`} onClick={() => setMo({ khoa: `sua-${d.pid}-${Date.now()}`, sua: d })}>
                      <Pencil className="size-4" />
                    </Button>
                    {laAdmin && (
                      <Button
                        size="icon"
                        variant="ghost"
                        disabled={dang}
                        aria-label={`Xoá tồn đầu ${d.ten ?? ""}`}
                        className="text-destructive"
                        onClick={() => {
                          if (!window.confirm(`Xoá tồn đầu của ${d.ten ?? "mã này"}? Tồn của mã sẽ tính lại như chưa nhập tồn đầu.`)) return;
                          start(async () => {
                            const r = await boTonDau(projectId, d.pid);
                            if (!r.ok) return void toast.error(r.loi);
                            toast.success("Đã xoá tồn đầu");
                            router.refresh();
                          });
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {mo && <FormTonDau key={mo.khoa} open projectId={projectId} sanPham={sanPham} xemTien={xemTien} mocNgay={mocNgay} homNay={homNay} sua={mo.sua} onOpenChange={(o) => !o && setMo(null)} />}
    </section>
  );
}

type DongNhap = { k: number; sp: SpKho | null; sl: string; donGia: string; ck: string };

function FormPhieu({ projectId, sanPham, xemTien, mocNgay, homNay, onDong }: { projectId: number; sanPham: SpKho[]; xemTien: boolean; mocNgay: string; homNay: string; onDong: () => void }) {
  const router = useRouter();
  const [ngay, setNgay] = useState(homNay);
  const [ncc, setNcc] = useState("");
  const [nguoiGiao, setNguoiGiao] = useState("");
  const [nvMua, setNvMua] = useState("");
  const [dienGiai, setDienGiai] = useState("Mua hàng");
  const [dong, setDong] = useState<DongNhap[]>([{ k: 1, sp: null, sl: "", donGia: "", ck: "" }]);
  const [dang, start] = useTransition();
  const doi = (k: number, o: Partial<DongNhap>) => setDong((d) => d.map((x) => (x.k === k ? { ...x, ...o } : x)));
  const tinh = dong.map((d) => tinhDongPhieu(Number(d.sl || 0), Number(d.donGia || 0), Number(d.ck || 0)));
  const tong = tinh.reduce((t, x) => ({ tien: t.tien + x.thanhTien, ck: t.ck + x.tienCk, tri: t.tri + x.giaTri }), { tien: 0, ck: 0, tri: 0 });
  const tongSl = dong.reduce((t, d) => t + Number(d.sl || 0), 0);
  const luu = () => {
    const hop = dong.filter((d) => d.sp);
    if (!hop.length) return void toast.error("Chọn ít nhất một hàng hoá.");
    if (hop.some((d) => !Number(d.sl))) return void toast.error("Dòng hàng nào cũng cần số lượng lớn hơn 0.");
    if (!ngay) return void toast.error("Chọn ngày hạch toán.");
    start(async () => {
      const r = await lapPhieuNhap({
        projectId,
        ngay,
        ncc,
        nguoiGiao,
        nvMua,
        dienGiai,
        dong: hop.map((d) => ({ nhanhId: d.sp!.nhanhId, sl: Number(d.sl), donGia: Number(d.donGia || 0), tyLeCk: Number(d.ck || 0) })),
      });
      if (!r.ok) return void toast.error(r.loi);
      toast.success(r.tinNhan ?? "Đã lập phiếu");
      router.refresh();
      onDong();
    });
  };
  return (
    <Dialog open onOpenChange={(o: boolean) => !o && onDong()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="font-heading">Phiếu nhập kho</DialogTitle>
          <DialogDescription>
            Hàng được cộng vào tồn từ ngày hạch toán. <b>Từ 05/11/2026, hàng nhập về lập phiếu tại đây để có giá vốn, không lập tay thêm trên Nhanh</b>, vì lập cả hai nơi sẽ bị tính hai lần. Muốn Nhanh có số, admin bấm Đẩy sang Nhanh trên phiếu sau khi lưu.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="pn-ncc">Nhà cung cấp</Label>
            <Input id="pn-ncc" value={ncc} onChange={(e) => setNcc(e.target.value)} maxLength={200} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pn-giao">Người giao hàng</Label>
            <Input id="pn-giao" value={nguoiGiao} onChange={(e) => setNguoiGiao(e.target.value)} maxLength={200} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pn-ngay">Ngày hạch toán</Label>
            <DateField id="pn-ngay" value={ngay} onChange={setNgay} min={mocNgay} max={homNay} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pn-nv">Nhân viên mua hàng</Label>
            <Input id="pn-nv" value={nvMua} onChange={(e) => setNvMua(e.target.value)} maxLength={200} />
          </div>
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="pn-dg">Diễn giải</Label>
            <Input id="pn-dg" value={dienGiai} onChange={(e) => setDienGiai(e.target.value)} maxLength={200} />
          </div>
        </div>
        <div className="space-y-3">
          {dong.map((d, i) => (
            <div key={d.k} className="bg-muted/30 grid items-start gap-2 rounded-lg border p-2 sm:grid-cols-12">
              <div className="space-y-1 sm:col-span-5">
                <Label htmlFor={`pn-sp-${d.k}`} className="text-xs">
                  Hàng {i + 1}
                </Label>
                <ChonSp id={`pn-sp-${d.k}`} ds={sanPham} chon={d.sp} onChon={(s) => doi(d.k, { sp: s })} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={`pn-sl-${d.k}`} className="text-xs">
                  Số lượng
                </Label>
                <Input id={`pn-sl-${d.k}`} inputMode="numeric" value={soNhom(d.sl)} onChange={(e) => doi(d.k, { sl: chiSo(e.target.value) })} />
              </div>
              {xemTien && (
                <>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor={`pn-gia-${d.k}`} className="text-xs">
                      Đơn giá
                    </Label>
                    <Input id={`pn-gia-${d.k}`} inputMode="numeric" value={soNhom(d.donGia)} onChange={(e) => doi(d.k, { donGia: chiSo(e.target.value) })} />
                  </div>
                  <div className="space-y-1 sm:col-span-1">
                    <Label htmlFor={`pn-ck-${d.k}`} className="text-xs">
                      CK %
                    </Label>
                    <Input id={`pn-ck-${d.k}`} inputMode="decimal" value={d.ck} onChange={(e) => doi(d.k, { ck: e.target.value.replace(/[^\d.]/g, "") })} />
                  </div>
                  <div className="space-y-1 sm:col-span-1">
                    <p className="text-xs font-medium">Giá trị</p>
                    <p className="py-1.5 text-sm font-semibold tabular-nums">{tinh[i].giaTri.toLocaleString("vi-VN")}</p>
                  </div>
                </>
              )}
              <div className="flex justify-end sm:col-span-1 sm:pt-5">
                <Button type="button" size="icon" variant="ghost" className="text-destructive" aria-label={`Xoá dòng hàng ${i + 1}`} disabled={dong.length === 1} onClick={() => setDong((x) => x.filter((y) => y.k !== d.k))}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setDong((d) => [...d, { k: Math.max(...d.map((x) => x.k)) + 1, sp: null, sl: "", donGia: "", ck: "" }])}>
            <Plus className="size-4" /> Thêm dòng
          </Button>
          <div className="ml-auto max-w-xs space-y-0.5 text-sm tabular-nums">
            <p className="flex justify-between gap-4">
              <span className="text-muted-foreground">Tổng số lượng</span> {tongSl.toLocaleString("vi-VN")}
            </p>
            {xemTien && (
              <>
                <p className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Tổng tiền hàng</span> {tong.tien.toLocaleString("vi-VN")}
                </p>
                <p className="flex justify-between gap-4">
                  <span className="text-muted-foreground">Tiền chiết khấu</span> {tong.ck.toLocaleString("vi-VN")}
                </p>
                <p className="flex justify-between gap-4 font-semibold">
                  <span>Giá trị nhập kho</span> {tong.tri.toLocaleString("vi-VN")}
                </p>
              </>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onDong}>
            Huỷ
          </Button>
          <Button disabled={dang} onClick={luu}>
            {dang && <LoaderCircle className="animate-spin" />} Cất và Đóng
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Nhập đơn giá cho phiếu chưa đẩy, gồm phiếu do tài khoản kho lập. */
function FormGia({ projectId, phieu, onDong }: { projectId: number; phieu: Phieu; onDong: () => void }) {
  const router = useRouter();
  const [gia, setGia] = useState(phieu.dong.map((d) => ({ id: d.id, donGia: d.donGia ? String(d.donGia) : "", ck: d.tyLeCk ? String(d.tyLeCk) : "" })));
  const [dang, start] = useTransition();
  const doi = (i: number, o: { donGia?: string; ck?: string }) => setGia((g) => g.map((x, k) => (k === i ? { ...x, ...o } : x)));
  const tong = phieu.dong.reduce((t, d, i) => t + tinhDongPhieu(d.sl, Number(gia[i].donGia || 0), Number(gia[i].ck || 0)).giaTri, 0);
  return (
    <Dialog open onOpenChange={(o: boolean) => !o && onDong()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-heading">Nhập giá phiếu {phieu.soPhieu}</DialogTitle>
          <DialogDescription>Giá này dùng để tính giá vốn bình quân và gửi sang Nhanh khi đẩy phiếu.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {phieu.dong.map((d, i) => (
            <div key={d.id} className="grid items-end gap-2 rounded-lg border p-2 sm:grid-cols-6">
              <p className="text-sm sm:col-span-3">
                {d.ten ?? `SP #${d.pid}`} <span className="text-muted-foreground">× {d.sl.toLocaleString("vi-VN")}</span>
              </p>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={`g-gia-${d.id}`} className="text-xs">Đơn giá</Label>
                <Input id={`g-gia-${d.id}`} inputMode="numeric" value={soNhom(gia[i].donGia)} onChange={(e) => doi(i, { donGia: chiSo(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`g-ck-${d.id}`} className="text-xs">CK %</Label>
                <Input id={`g-ck-${d.id}`} inputMode="decimal" value={gia[i].ck} onChange={(e) => doi(i, { ck: e.target.value.replace(/[^\d.]/g, "") })} />
              </div>
            </div>
          ))}
          <p className="text-right text-sm font-semibold tabular-nums">Giá trị nhập kho: {tong.toLocaleString("vi-VN")}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onDong}>Huỷ</Button>
          <Button
            disabled={dang}
            onClick={() =>
              start(async () => {
                const r = await nhapGiaPhieu(projectId, phieu.id, gia.map((g) => ({ id: g.id, donGia: Number(g.donGia || 0), tyLeCk: Number(g.ck || 0) })));
                if (!r.ok) return void toast.error(r.loi);
                toast.success("Đã lưu giá");
                router.refresh();
                onDong();
              })
            }
          >
            {dang && <LoaderCircle className="animate-spin" />} Lưu giá
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const NHAN_NHANH: Record<string, { nhan: string; mau: string }> = {
  chua: { nhan: "Chưa đẩy sang Nhanh", mau: "bg-muted text-muted-foreground" },
  dang_day: { nhan: "Chưa rõ, cần kiểm tra", mau: "bg-amber-500/15 text-amber-700" },
  chua_ro: { nhan: "Chưa rõ, cần kiểm tra", mau: "bg-amber-500/15 text-amber-700" },
  loi: { nhan: "Nhanh từ chối", mau: "bg-destructive/10 text-destructive" },
  da_day: { nhan: "Đã đẩy sang Nhanh", mau: "bg-emerald-500/15 text-emerald-700" },
};

/** Nút thao tác của một phiếu (nhập / sửa giá, đẩy Nhanh, xoá, chốt phiếu chưa rõ) — dùng ở trang chi tiết phiếu. */
export function ThaoTacPhieu({ projectId, phieu: p, laAdmin, sauKhiXoa }: { projectId: number; phieu: Phieu; laAdmin: boolean; sauKhiXoa?: string }) {
  const router = useRouter();
  const [suaGia, setSuaGia] = useState(false);
  const [dang, start] = useTransition();
  const chay = (viec: () => Promise<{ ok: true; tinNhan?: string } | { ok: false; loi: string }>, bao: string) =>
    start(async () => {
      const r = await viec();
      if (!r.ok) toast.error(r.loi, { duration: 12000 });
      else toast.success(r.tinNhan ?? bao);
      router.refresh();
    });
  if (!laAdmin) return null;
  const chuaDay = ["chua", "loi"].includes(p.nhanhTrangThai);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {chuaDay && (
        <Button size="sm" variant="outline" disabled={dang} onClick={() => setSuaGia(true)}>
          <Pencil className="size-4" /> {p.thieuGia ? "Nhập giá" : "Sửa giá"}
        </Button>
      )}
      {chuaDay && (
        <Button
          size="sm"
          disabled={dang || p.thieuGia}
          title={p.thieuGia ? "Nhập đủ đơn giá trước khi đẩy" : undefined}
          onClick={() => {
            if (!window.confirm(`Đẩy phiếu ${p.soPhieu} sang Nhanh? Tồn trên Nhanh sẽ tăng. Sau khi đẩy, muốn sửa hay xoá phải làm tay trên Nhanh.`)) return;
            chay(() => dayPhieuNhanh(projectId, p.id), "Đã đẩy");
          }}
        >
          {dang ? <LoaderCircle className="size-4 animate-spin" /> : <CloudUpload className="size-4" />} Đẩy sang Nhanh
        </Button>
      )}
      {["chua_ro", "dang_day"].includes(p.nhanhTrangThai) && (
        <>
          <span className="text-muted-foreground text-xs">Đã kiểm tra trên Nhanh theo dấu [CRM:{p.soPhieu}]:</span>
          <Button size="sm" variant="outline" disabled={dang} onClick={() => chay(() => chotChuaRo(projectId, p.id, true), "Đã ghi: phiếu có trên Nhanh")}>
            Có phiếu trên Nhanh
          </Button>
          <Button size="sm" variant="outline" disabled={dang} onClick={() => chay(() => chotChuaRo(projectId, p.id, false), "Đã ghi: chưa có, có thể đẩy lại")}>
            Chưa có, cho đẩy lại
          </Button>
        </>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={dang}
        className="text-destructive"
        onClick={() => {
          if (!window.confirm(`Xoá phiếu ${p.soPhieu}? Số đã cộng vào tồn CRM sẽ bị bỏ.${chuaDay ? "" : " Phiếu trên Nhanh KHÔNG bị xoá, phải xoá tay trên Nhanh."}`)) return;
          start(async () => {
            const r = await boPhieuNhap(projectId, p.id);
            if (!r.ok) return void toast.error(r.loi);
            toast.success("Đã xoá phiếu");
            if (sauKhiXoa) router.push(sauKhiXoa);
            else router.refresh();
          });
        }}
      >
        <Trash2 className="size-4" /> Xoá phiếu
      </Button>
      {suaGia && <FormGia key={p.id} projectId={projectId} phieu={p} onDong={() => setSuaGia(false)} />}
    </div>
  );
}

export function NhanNhanh({ p }: { p: Pick<Phieu, "nhanhTrangThai" | "nhanhBillId"> }) {
  const n = NHAN_NHANH[p.nhanhTrangThai] ?? NHAN_NHANH.chua;
  return (
    <span className={`rounded px-1.5 py-0.5 text-xs whitespace-nowrap ${n.mau}`}>
      {n.nhan}
      {p.nhanhBillId ? ` #${p.nhanhBillId}` : ""}
    </span>
  );
}

/**
 * DANH SÁCH PHIẾU NHẬP (10/11/2026 — chủ gửi mẫu "Mua hàng" của phần mềm kế toán): bảng một phiếu một dòng, bấm số phiếu ra
 * phiếu đầy đủ (/kho/phieu-nhap/[id]). Thao tác (giá, đẩy Nhanh, xoá) chuyển vào trang phiếu.
 */
export function PhieuNhapPanel({
  projectId,
  ds,
  sanPham,
  xemTien,
  mocNgay,
  homNay,
  boLoc,
}: {
  projectId: number;
  ds: Phieu[];
  sanPham: SpKho[];
  xemTien: boolean;
  laAdmin: boolean;
  mocNgay: string;
  homNay: string;
  boLoc?: React.ReactNode;
}) {
  const [mo, setMo] = useState(false);
  const slPhieu = (p: Phieu) => p.dong.reduce((a, d) => a + d.sl, 0);
  const tong = ds.reduce((t, p) => ({ tien: t.tien + p.tongTien, ck: t.ck + p.tienCk, tri: t.tri + p.giaTri, sl: t.sl + slPhieu(p) }), { tien: 0, ck: 0, tri: 0, sl: 0 });
  const so = (n: number) => n.toLocaleString("vi-VN");
  return (
    <section className="hc-panel space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-heading mr-auto text-sm font-semibold">Phiếu nhập kho ({ds.length})</h2>
        <Button size="sm" className="pointer-coarse:h-11" onClick={() => setMo(true)}>
          <Plus className="size-4" /> Lập phiếu nhập
        </Button>
      </div>
      {boLoc}
      {ds.length === 0 ? (
        <p className="text-muted-foreground py-4 text-center text-sm">Không có phiếu nhập nào trong kỳ này.</p>
      ) : (
        <div className="max-h-[70vh] overflow-auto rounded-md border">
          <table className="w-full min-w-[820px] border-collapse text-sm tabular-nums">
            <thead className="bg-muted sticky top-0 z-10 text-xs">
              <tr className="[&>th]:border [&>th]:px-2 [&>th]:py-2 [&>th]:font-semibold">
                <th className="text-left">Ngày hạch toán</th>
                <th className="text-left">Số chứng từ</th>
                <th className="text-left">Nhà cung cấp</th>
                <th className="text-left">Diễn giải</th>
                <th className="text-right">Số lượng</th>
                {xemTien && <th className="text-right">Tổng tiền hàng</th>}
                {xemTien && <th className="text-right">Tiền chiết khấu</th>}
                {xemTien && <th className="text-right">Giá trị nhập kho</th>}
                <th className="text-left">Người lập</th>
                <th className="text-left">Nhanh</th>
              </tr>
            </thead>
            <tbody>
              {ds.map((p) => (
                <tr key={p.id} className="hover:bg-muted/50 [&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                  <td className="whitespace-nowrap">{ngayVn(p.ngay)}</td>
                  <td className="whitespace-nowrap">
                    <Link href={`/kho/phieu-nhap/${p.id}`} className="text-primary font-mono font-semibold hover:underline">
                      {p.soPhieu}
                    </Link>
                    {xemTien && p.thieuGia && <span className="ml-1.5 rounded bg-amber-500/15 px-1 text-[10px] text-amber-700">thiếu giá</span>}
                  </td>
                  <td>{p.ncc ?? <span className="text-muted-foreground">—</span>}</td>
                  <td className="max-w-[320px]">
                    <span className="line-clamp-2">{p.dienGiai || p.dong.map((d) => d.ten ?? `SP #${d.pid}`).join(", ")}</span>
                  </td>
                  <td className="text-right">{so(slPhieu(p))}</td>
                  {xemTien && <td className="text-right">{so(p.tongTien)}</td>}
                  {xemTien && <td className="text-right">{so(p.tienCk)}</td>}
                  {xemTien && <td className="text-right font-semibold">{so(p.giaTri)}</td>}
                  <td className="text-muted-foreground text-xs">{p.boi ?? ""}</td>
                  <td>
                    <NhanNhanh p={p} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-muted sticky bottom-0 font-semibold">
              <tr className="[&>td]:border [&>td]:px-2 [&>td]:py-1.5">
                <td colSpan={4}>Tổng</td>
                <td className="text-right">{so(tong.sl)}</td>
                {xemTien && <td className="text-right">{so(tong.tien)}</td>}
                {xemTien && <td className="text-right">{so(tong.ck)}</td>}
                {xemTien && <td className="text-right">{so(tong.tri)}</td>}
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {mo && <FormPhieu projectId={projectId} sanPham={sanPham} xemTien={xemTien} mocNgay={mocNgay} homNay={homNay} onDong={() => setMo(false)} />}
    </section>
  );
}
