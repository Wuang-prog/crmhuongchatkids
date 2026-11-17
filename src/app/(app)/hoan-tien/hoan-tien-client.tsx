"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, LoaderCircle, Plus, Search, Trash2, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { buocDuyet, duocDuyet, duocHuy, TRANG_THAI_HT, type TrangThaiHt } from "@/lib/hoan-tien-thuan";
import type { DonTim, YeuCauHoanTien } from "@/lib/hoan-tien";
import { duyetYeuCau, guiYeuCau, huyYeuCau, timDonAction, tuChoiYeuCau, veChoChiTra } from "./actions";

type Tab = "can_toi" | "dang_xu_ly" | "da_chi_tra" | "dong" | "tat_ca";
const LY_DO_NHANH = ["Hàng lỗi / hỏng", "Giao sai sản phẩm", "Thiếu hàng", "Khách đổi ý", "Hoàn phí ship", "Khách không nhận hàng"];

export function HoanTienClient({
  projectId,
  ds,
  role,
  userId,
  duocGui,
}: {
  projectId: number;
  ds: YeuCauHoanTien[];
  role: string;
  userId: number;
  duocGui: boolean;
}) {
  const laNguoiDuyet = role === "admin" || role === "kho" || role === "ke_toan";
  const [tab, setTab] = useState<Tab>(laNguoiDuyet ? "can_toi" : "dang_xu_ly");

  const dem = useMemo(() => {
    const d = { can_toi: 0, dang_xu_ly: 0, da_chi_tra: 0, dong: 0, tat_ca: ds.length, tienChoChi: 0 };
    for (const y of ds) {
      if (duocDuyet(role, y.trangThai)) d.can_toi++;
      if (buocDuyet(y.trangThai)) d.dang_xu_ly++;
      if (y.trangThai === "da_chi_tra") d.da_chi_tra++;
      if (y.trangThai === "tu_choi" || y.trangThai === "huy") d.dong++;
      if (y.trangThai === "cho_chi_tra") d.tienChoChi += y.tongTien;
    }
    return d;
  }, [ds, role]);

  const loc = ds.filter((y) =>
    tab === "can_toi"
      ? duocDuyet(role, y.trangThai)
      : tab === "dang_xu_ly"
        ? buocDuyet(y.trangThai) != null
        : tab === "da_chi_tra"
          ? y.trangThai === "da_chi_tra"
          : tab === "dong"
            ? y.trangThai === "tu_choi" || y.trangThai === "huy"
            : true,
  );

  const TAB: [Tab, string, number][] = [
    ...(laNguoiDuyet ? ([["can_toi", "Cần tôi xử lý", dem.can_toi]] as [Tab, string, number][]) : []),
    ["dang_xu_ly", "Đang xử lý", dem.dang_xu_ly],
    ["da_chi_tra", "Đã chi trả", dem.da_chi_tra],
    ["dong", "Từ chối / huỷ", dem.dong],
    ["tat_ca", "Tất cả", dem.tat_ca],
  ];

  return (
    <div className="space-y-3">
      <div className="hc-panel flex flex-wrap items-center gap-2 p-2">
        {TAB.map(([v, n, so]) => (
          <button
            key={v}
            type="button"
            onClick={() => setTab(v)}
            className={cn(
              "rounded-md border px-2.5 py-1 text-xs font-medium",
              tab === v ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted/50",
            )}
          >
            {n} ({so})
          </button>
        ))}
        <span className="text-muted-foreground text-xs">
          Chờ chi trả: <b className="text-foreground tabular-nums">{formatMoney(dem.tienChoChi)}</b>
        </span>
        {duocGui && (
          <span className="ml-auto">
            <TaoYeuCau projectId={projectId} />
          </span>
        )}
      </div>

      {loc.length === 0 ? (
        <p className="hc-panel text-muted-foreground p-6 text-center text-sm">Không có yêu cầu nào trong mục này.</p>
      ) : (
        <ul className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(360px,1fr))]">
          {loc.map((y) => (
            <TheYeuCau key={y.id} y={y} role={role} userId={userId} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Buoc({ ten, xong, ai, luc, ghiChu, bo }: { ten: string; xong: boolean; ai?: string | null; luc?: string | null; ghiChu?: string | null; bo?: boolean }) {
  return (
    <li className={cn("flex items-start gap-2 text-xs", bo && "opacity-50")}>
      <span
        className={cn(
          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
          xong ? "border-emerald-500 bg-emerald-500 text-white" : "border-muted-foreground/40",
        )}
      >
        {xong && <Check className="size-3" />}
      </span>
      <span>
        <b>{ten}</b>
        {bo ? " — bỏ qua (chỉ hoàn tiền)" : xong ? ` · ${ai ?? ""}${luc ? ` · ${formatDateTime(luc)}` : ""}` : ""}
        {ghiChu ? <span className="text-muted-foreground"> — {ghiChu}</span> : null}
      </span>
    </li>
  );
}

function TheYeuCau({ y, role, userId }: { y: YeuCauHoanTien; role: string; userId: number }) {
  const router = useRouter();
  const [dang, start] = useTransition();
  const [ghiChu, setGhiChu] = useState("");
  const b = buocDuyet(y.trangThai);
  const coQuyen = duocDuyet(role, y.trangThai);
  const huyDuoc = duocHuy({ trangThai: y.trangThai, taoBoi: y.taoBoi, khoLuc: y.kho.luc, keToanLuc: y.keToan.luc }, userId);

  const chay = (f: () => Promise<{ ok: true } | { ok: false; error: string }>, tb: string) =>
    start(async () => {
      const r = await f();
      if (!r.ok) return void toast.error(r.error);
      toast.success(tb);
      setGhiChu("");
      router.refresh();
    });

  return (
    <li className="hc-panel space-y-2 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            #{y.id} · Đơn <span className="font-mono">{y.maDon}</span>
          </p>
          <p className="text-muted-foreground text-xs">
            {y.leadId ? (
              <Link href={`/khach-hang/${y.leadId}`} className="hover:underline">
                {y.khachTen ?? "Khách"}
              </Link>
            ) : (
              <span>{y.khachTen ?? "Chưa khớp đơn trong CRM"}</span>
            )}
            {y.khachSdt ? ` · ${y.khachSdt}` : ""} · gửi bởi {y.taoBoiTen ?? "—"} · {formatDate(y.taoLuc)}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-heading text-lg font-bold tabular-nums">{formatMoney(y.tongTien)}</p>
          <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-medium", TRANG_THAI_HT[y.trangThai].mau)}>
            {TRANG_THAI_HT[y.trangThai].nhan}
          </span>
        </div>
      </div>

      <div className="space-y-1 text-sm">
        <p>
          <span className="text-muted-foreground">Lý do:</span> {y.lyDo}
        </p>
        <p className="whitespace-pre-wrap">
          <span className="text-muted-foreground">Nội dung:</span> {y.noiDung}
        </p>
        <p>
          <span className="text-muted-foreground">Hàng hoàn:</span>{" "}
          {y.coHangHoan ? y.sanPham.map((s) => `${s.ten} ×${s.sl}`).join(", ") : "Không — chỉ hoàn tiền"}
        </p>
      </div>

      <ol className="space-y-1 border-t pt-2">
        <Buoc ten="Gửi yêu cầu" xong ai={y.taoBoiTen} luc={y.taoLuc} />
        <Buoc ten="Kho nhận hàng hoàn" xong={Boolean(y.kho.luc)} ai={y.kho.ten} luc={y.kho.luc} ghiChu={y.kho.ghiChu} bo={!y.coHangHoan} />
        <Buoc ten="Kế toán xác nhận" xong={Boolean(y.keToan.luc)} ai={y.keToan.ten} luc={y.keToan.luc} ghiChu={y.keToan.ghiChu} />
        <Buoc ten="Admin chi trả" xong={Boolean(y.chi.luc)} ai={y.chi.ten} luc={y.chi.luc} ghiChu={y.chi.ghiChu} />
      </ol>

      {y.trangThai === "tu_choi" && (
        <p className="rounded-md bg-rose-500/10 p-2 text-xs text-rose-700 dark:text-rose-300">
          Từ chối bởi {y.tuChoi.ten ?? "—"}
          {y.tuChoi.luc ? ` · ${formatDateTime(y.tuChoi.luc)}` : ""}
          {y.tuChoi.buoc && y.tuChoi.buoc in TRANG_THAI_HT ? ` (bước ${TRANG_THAI_HT[y.tuChoi.buoc as TrangThaiHt].nhan.toLowerCase()})` : ""}: {y.tuChoi.lyDo}
        </p>
      )}

      {coQuyen && b && (
        <div className="flex flex-wrap items-center gap-1.5 border-t pt-2">
          <input
            value={ghiChu}
            onChange={(e) => setGhiChu(e.target.value)}
            placeholder={b.vaiTro === "admin" ? "Ghi chú chi trả (CK lúc…, mã GD…)" : "Ghi chú (tuỳ chọn; bắt buộc khi từ chối)"}
            className="border-input bg-card h-8 min-w-0 flex-1 rounded-md border px-2 text-xs"
          />
          <Button size="sm" className="h-8" disabled={dang} onClick={() => chay(() => duyetYeuCau(y.id, ghiChu), b.nut)}>
            {dang ? <LoaderCircle className="animate-spin" /> : <Check />} {b.nut}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-rose-600"
            disabled={dang}
            onClick={() => {
              if (!ghiChu.trim()) return void toast.error("Nhập lý do từ chối vào ô ghi chú.");
              chay(() => tuChoiYeuCau(y.id, ghiChu), "Đã từ chối");
            }}
          >
            <X /> Từ chối
          </Button>
        </div>
      )}
      {role === "admin" && y.trangThai === "da_chi_tra" && (
        <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={dang} onClick={() => chay(() => veChoChiTra(y.id), "Đã chuyển về chờ chi trả")}>
          <Undo2 /> Đưa về “Chờ chi trả”
        </Button>
      )}
      {huyDuoc && (
        <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={dang} onClick={() => chay(() => huyYeuCau(y.id), "Đã huỷ yêu cầu")}>
          <Trash2 /> Huỷ yêu cầu
        </Button>
      )}
    </li>
  );
}

type DongSp = { ten: string; ma: string | null; sl: number; donGia: number; toiDa: number | null };

function TaoYeuCau({ projectId }: { projectId: number }) {
  const router = useRouter();
  const [mo, setMo] = useState(false);
  const [maDon, setMaDon] = useState("");
  const [don, setDon] = useState<DonTim | null | undefined>(undefined);
  const [sp, setSp] = useState<DongSp[]>([]);
  const [noiDung, setNoiDung] = useState("");
  const [tongTien, setTongTien] = useState("");
  const [lyDo, setLyDo] = useState("");
  const [dangTim, startTim] = useTransition();
  const [dangGui, startGui] = useTransition();

  const goiY = sp.reduce((t, x) => t + x.sl * x.donGia, 0);

  function tim() {
    if (!maDon.trim()) return;
    startTim(async () => {
      const d = await timDonAction(projectId, maDon);
      setDon(d);
      setSp(d ? d.sanPham.map((x) => ({ ten: x.ten, ma: x.ma, sl: 0, donGia: x.soLuong ? Math.round(x.thanhTien / x.soLuong) : x.donGia, toiDa: x.soLuong })) : []);
    });
  }

  function gui() {
    startGui(async () => {
      const r = await guiYeuCau({
        projectId,
        maDon,
        noiDung,
        sanPham: sp.filter((x) => x.sl > 0).map((x) => ({ ten: x.ten, ma: x.ma, sl: x.sl })),
        tongTien: Number(tongTien.replace(/\D/g, "")),
        lyDo,
      });
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Đã gửi yêu cầu hoàn tiền #${r.id}`);
      setMo(false);
      setMaDon("");
      setDon(undefined);
      setSp([]);
      setNoiDung("");
      setTongTien("");
      setLyDo("");
      router.refresh();
    });
  }

  const coHang = sp.some((x) => x.sl > 0);

  return (
    <Dialog open={mo} onOpenChange={setMo}>
      <DialogTrigger asChild>
        <Button size="sm" className="h-8">
          <Plus /> Gửi yêu cầu hoàn tiền
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Yêu cầu hoàn tiền</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="ma">STT / mã đơn hàng *</Label>
            <div className="flex gap-2">
              <Input id="ma" value={maDon} onChange={(e) => (setMaDon(e.target.value), setDon(undefined))} onKeyDown={(e) => e.key === "Enter" && tim()} placeholder="Mã đơn Nhanh, VD 857247286" />
              <Button type="button" variant="outline" onClick={tim} disabled={dangTim || !maDon.trim()}>
                {dangTim ? <LoaderCircle className="animate-spin" /> : <Search />} Tìm đơn
              </Button>
            </div>
            {don === null && <p className="text-xs text-amber-600">Không thấy đơn này trong CRM — vẫn gửi được, thêm sản phẩm hoàn bằng tay bên dưới.</p>}
            {don && (
              <p className="text-muted-foreground text-xs">
                {don.khachTen} · {don.sdt} · {formatDate(don.ngay)} · tiền hàng {formatMoney(don.tienHang)}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <Label>Sản phẩm hoàn (số lượng) — để 0 hết nếu chỉ hoàn tiền, không có hàng hoàn</Label>
            {sp.map((x, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input
                  value={x.ten}
                  onChange={(e) => setSp((s) => s.map((z, j) => (j === i ? { ...z, ten: e.target.value } : z)))}
                  className="h-8 flex-1 text-xs"
                  placeholder="Tên sản phẩm"
                />
                <Input
                  type="number"
                  min={0}
                  max={x.toiDa ?? undefined}
                  value={x.sl}
                  onChange={(e) => setSp((s) => s.map((z, j) => (j === i ? { ...z, sl: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : z)))}
                  className="h-8 w-20 text-xs"
                  aria-label="Số lượng hoàn"
                />
                {x.toiDa != null && <span className="text-muted-foreground w-12 text-[11px]">/ {x.toiDa}</span>}
                <button type="button" onClick={() => setSp((s) => s.filter((_, j) => j !== i))} aria-label="Bỏ dòng" className="text-muted-foreground">
                  <X className="size-4" />
                </button>
              </div>
            ))}
            <Button type="button" size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setSp((s) => [...s, { ten: "", ma: null, sl: 1, donGia: 0, toiDa: null }])}>
              <Plus /> Thêm sản phẩm
            </Button>
            <p className="text-muted-foreground text-xs">
              {coHang ? "Có hàng hoàn → Kho xác nhận nhận hàng trước, rồi tới Kế toán." : "Chỉ hoàn tiền → bỏ bước Kho, chuyển thẳng Kế toán."}
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="tt">Tổng tiền hoàn (₫) *</Label>
            <Input id="tt" inputMode="numeric" value={tongTien} onChange={(e) => setTongTien(e.target.value.replace(/[^\d.]/g, ""))} placeholder="VD 429000" />
            {goiY > 0 && (
              <button type="button" className="text-primary text-xs underline-offset-2 hover:underline" onClick={() => setTongTien(String(goiY))}>
                Điền theo hàng hoàn: {formatMoney(goiY)}
              </button>
            )}
          </div>

          <div className="space-y-1">
            <Label htmlFor="ld">Lý do hoàn *</Label>
            <div className="flex flex-wrap gap-1">
              {LY_DO_NHANH.map((l) => (
                <button key={l} type="button" onClick={() => setLyDo(l)} className={cn("rounded border px-1.5 py-0.5 text-[11px]", lyDo === l ? "border-primary text-primary" : "hover:bg-muted/50")}>
                  {l}
                </button>
              ))}
            </div>
            <Input id="ld" value={lyDo} onChange={(e) => setLyDo(e.target.value)} placeholder="Hoặc tự ghi lý do" />
          </div>

          <div className="space-y-1">
            <Label htmlFor="nd">Nội dung *</Label>
            <Textarea id="nd" rows={3} value={noiDung} onChange={(e) => setNoiDung(e.target.value)} placeholder="Mô tả chi tiết: tình trạng hàng, khách nói gì, hoàn qua tài khoản nào…" />
          </div>

          <Button type="button" className="w-full" onClick={gui} disabled={dangGui}>
            {dangGui ? <LoaderCircle className="animate-spin" /> : <Check />} Gửi yêu cầu
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
