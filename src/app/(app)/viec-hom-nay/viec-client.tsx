"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Copy,
  ExternalLink,
  LoaderCircle,
  IdCard,
  MessageCircle,
  Phone,
  ShoppingBag,
  UserRoundPlus,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { loiTiengViet } from "@/lib/loi-api";
import { cn } from "@/lib/utils";
import type { ChiTietViec, TrangThaiViec, ViecCham } from "@/lib/viec-hom-nay";
import { layChiTietViec, layLichSuMua } from "./actions";
import { LichSuMuaView } from "@/components/lich-su-mua-view";
import { CallButton } from "@/components/call-button";
import { NutZalo } from "@/components/nut-zalo";
import { GhiChuNhanh } from "@/components/ghi-chu-nhanh";
import { GhiNhanhMenu } from "@/components/ghi-nhanh-menu";
import { NutCopySdt } from "@/components/nut-copy-sdt";
import type { LichSuMua } from "@/lib/lich-su-mua";
import { MOC_CHAM } from "@/lib/viec-cham";
import { NGUONG_KHONG_PHAN_HOI, type LocKhongPhanHoi } from "@/lib/khong-phan-hoi";

const TEN_TT: Record<TrangThaiViec, string> = {
  cho: "Chưa làm",
  da_lien_he: "Đã liên hệ, chờ phản hồi",
  xong: "Hoàn thành",
};
const MAU_TT: Record<TrangThaiViec, string> = {
  cho: "bg-muted text-muted-foreground",
  da_lien_he: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  xong: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
};

function ngay(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(new Date(iso).getTime() + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

/** Nhãn mốc: "Chăm sóc ngày 3" hoặc "Chăm sóc ngày 3 – Quá hạn 2 ngày". */
export function nhanMoc(v: Pick<ViecCham, "moc" | "treNgay">): string {
  return v.treNgay > 0 ? `Chăm sóc ngày ${v.moc} – Quá hạn ${v.treNgay} ngày` : `Chăm sóc ngày ${v.moc}`;
}

/** Một dòng việc — bấm mở chi tiết. */
function DongViec({ v, onMo, choPhanCong }: { v: ViecCham; onMo: (id: number) => void; choPhanCong?: React.ReactNode }) {
  return (
    <li className="border-border/60 flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2.5 last:border-b-0">
      {/* Điện thoại: chiếm cả dòng, ô "Giao cho…" xuống dưới (không ép tên khách 3 dòng). */}
      <button type="button" onClick={() => onMo(v.id)} className="min-w-0 grow basis-full text-left sm:basis-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{v.ten}</span>
          <span className="text-muted-foreground inline-flex items-center gap-0.5 font-mono text-xs">
            {v.sdt}
            <NutCopySdt sdt={v.sdt} />
          </span>
          <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold", MAU_TT[v.trangThai])}>
            {TEN_TT[v.trangThai]}
          </span>
          {v.khongPhanHoi ? (
            <span className="inline-flex items-center gap-0.5 rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-950/50 dark:text-red-300">
              <UserX className="size-3" aria-hidden /> Không phản hồi
            </span>
          ) : (
            v.soThatBai >= NGUONG_KHONG_PHAN_HOI && (
              <span className="rounded border border-red-300 px-1.5 py-0.5 text-[11px] text-red-700 dark:border-red-800 dark:text-red-300">
                {v.soThatBai} lần không liên lạc được
              </span>
            )
          )}
        </div>
        <div className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 text-xs">
          <span className={cn(v.treNgay > 0 && "font-semibold text-red-600")}>{nhanMoc(v)}</span>
          <span>Giao: {ngay(v.giaoLuc)}</span>
          {v.treNgay > 0 && <span>Đến hạn: {ngay(v.hanLuc)}</span>}
          <span>Phụ trách: {v.nguoiPhuTrach ?? "—"}</span>
        </div>
        {v.sanPham && v.sanPham.length > 0 && (
          <p className="mt-0.5 truncate text-xs">SP: {v.sanPham.join(", ")}</p>
        )}
        {v.phanHoi && <p className="text-muted-foreground mt-0.5 truncate text-xs italic">Phản hồi: {v.phanHoi}</p>}
      </button>
      {/* Gọi · Zalo · ghi chú ngay trên dòng (15/10/2026, như CRM Trang Mộc) — không phải mở chi tiết. */}
      <span className="flex shrink-0 items-center gap-1.5">
        <CallButton leadId={v.leadId} phone={v.sdt} size="icon" className="size-10 rounded-full pointer-coarse:size-12" />
        <NutZalo phone={v.sdt} />
        <GhiChuNhanh leadId={v.leadId} iconOnly className="size-10 rounded-full pointer-coarse:size-12" />
        <GhiNhanhMenu leadId={v.leadId} ngu="cham" iconOnly khongPhanHoi={v.khongPhanHoi} />
      </span>
      {choPhanCong}
    </li>
  );
}

function Nhom({ tieuDe, ds, onMo, rong }: { tieuDe: string; ds: ViecCham[]; onMo: (id: number) => void; rong?: string }) {
  return (
    <section className="hc-panel overflow-hidden">
      <h3 className="border-border/60 flex items-center justify-between border-b px-3 py-2 text-sm font-semibold">
        {tieuDe}
        <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-xs tabular-nums">{ds.length}</span>
      </h3>
      {ds.length === 0 ? (
        <p className="text-muted-foreground px-3 py-3 text-xs">{rong ?? "Không có khách."}</p>
      ) : (
        <ul>{ds.map((v) => <DongViec key={v.id} v={v} onMo={onMo} />)}</ul>
      )}
    </section>
  );
}

/** Ô giao nhanh cho khách chưa có người phụ trách (QL/admin). */
function GiaoNhanh({ leadId, nhanVien }: { leadId: number; nhanVien: { id: number; ten: string }[] }) {
  const router = useRouter();
  const [chon, setChon] = useState("");
  const [dang, batDau] = useTransition();
  return (
    <span className="flex items-center gap-1.5">
      <select
        value={chon}
        onChange={(e) => setChon(e.target.value)}
        aria-label="Chọn nhân viên CSKH"
        className="border-input bg-card h-8 rounded-md border px-1.5 text-xs"
      >
        <option value="">Giao cho…</option>
        {nhanVien.map((n) => (
          <option key={n.id} value={n.id}>
            {n.ten}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        variant="outline"
        disabled={!chon || dang}
        onClick={() =>
          batDau(async () => {
            const res = await fetch("/api/leads/assign-resale", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ leadIds: [leadId], resaleUserId: Number(chon) }),
            });
            const d = await res.json().catch(() => null);
            if (!res.ok) {
              toast.error(d?.message ?? loiTiengViet(d?.error, res.status, "Chưa giao được"));
              return;
            }
            toast.success("Đã giao khách cho nhân viên");
            router.refresh();
          })
        }
      >
        {dang ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <UserRoundPlus className="size-3.5" aria-hidden />}
        Giao
      </Button>
    </span>
  );
}

export function ViecHomNayClient({
  denHan,
  quaHan,
  quaHanTong,
  choPhanCong,
  laQuanLy,
  nhanVien,
  mocQuaHan,
  kph = "",
}: {
  denHan: Record<number, ViecCham[]>;
  quaHan: ViecCham[];
  quaHanTong: number;
  choPhanCong: ViecCham[];
  laQuanLy: boolean;
  nhanVien: { id: number; ten: string }[];
  mocQuaHan: number | null;
  kph?: LocKhongPhanHoi;
}) {
  const [moId, setMoId] = useState<number | null>(null);
  const dongChiTiet = useCallback(() => setMoId(null), []);
  const tongHomNay = Object.values(denHan).reduce((t, a) => t + a.length, 0);
  const link = (m: number | null, k: LocKhongPhanHoi) => {
    const q = new URLSearchParams();
    if (m) q.set("moc", String(m));
    if (k) q.set("kph", k);
    const s = q.toString();
    return s ? `/viec-hom-nay?${s}` : "/viec-hom-nay";
  };
  return (
    <div className="space-y-5">
      {/* Thẻ "Không phản hồi" (02/12/2026): khách chăm nhiều lần không được — ẩn đi để tập trung khách còn tương tác. */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-muted-foreground inline-flex items-center gap-1">
          <UserX className="size-3.5" aria-hidden /> Khách &ldquo;Không phản hồi&rdquo;:
        </span>
        {(
          [
            ["", "Hiện tất cả"],
            ["an", "Ẩn đi"],
            ["chi", "Chỉ xem nhóm này"],
          ] as const
        ).map(([k, nhan]) => (
          <Link
            key={k}
            href={link(mocQuaHan, k)}
            className={cn(
              "rounded-md border px-2 py-1 font-medium pointer-coarse:py-2",
              kph === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground",
            )}
          >
            {nhan}
          </Link>
        ))}
      </div>
      <div>
        <h2 className="font-heading mb-2 flex items-center gap-2 text-base font-semibold">
          <CalendarClock className="text-primary size-4" aria-hidden /> Đến hạn hôm nay ({tongHomNay})
        </h2>
        <div className="grid gap-3 lg:grid-cols-2">
          {MOC_CHAM.map((m) => (
            <Nhom key={m} tieuDe={`D${m} · chăm sóc sau ${m} ngày`} ds={denHan[m] ?? []} onMo={setMoId} />
          ))}
        </div>
      </div>

      <div>
        <h2 className="font-heading mb-2 text-base font-semibold text-red-700 dark:text-red-400">
          Quá hạn chưa hoàn thành ({quaHanTong.toLocaleString("vi-VN")})
        </h2>
        <div className="mb-2 flex flex-wrap gap-1.5 text-xs">
          {[null, ...MOC_CHAM].map((m) => (
            <Link
              key={String(m)}
              href={link(m, kph)}
              className={cn(
                "rounded-md border px-2 py-1 font-medium",
                mocQuaHan === m ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground",
              )}
            >
              {m ? `D${m}` : "Tất cả mốc"}
            </Link>
          ))}
        </div>
        <section className="hc-panel overflow-hidden">
          {quaHan.length === 0 ? (
            <p className="text-muted-foreground px-3 py-3 text-xs">Không có việc quá hạn. 👍</p>
          ) : (
            <DanhSachThuGon ds={quaHan} dauTien={5} key={mocQuaHan ?? "tat-ca"}>
              {(v) => <DongViec key={v.id} v={v} onMo={setMoId} />}
            </DanhSachThuGon>
          )}
          {quaHanTong > quaHan.length && (
            <p className="text-muted-foreground border-border/60 border-t px-3 py-2 text-xs">
              Tải sẵn {quaHan.length} việc gần nhất / {quaHanTong.toLocaleString("vi-VN")} — lọc theo mốc để xem tiếp.
            </p>
          )}
        </section>
      </div>

      {laQuanLy && (
        <div>
          <h2 className="font-heading mb-2 text-base font-semibold">Chờ phân công ({choPhanCong.length})</h2>
          <section className="hc-panel overflow-hidden">
            {choPhanCong.length === 0 ? (
              <p className="text-muted-foreground px-3 py-3 text-xs">Mọi khách đến hạn đều đã có người phụ trách.</p>
            ) : (
              <DanhSachThuGon ds={choPhanCong} dauTien={10}>
                {(v) => (
                  <DongViec key={v.id} v={v} onMo={setMoId} choPhanCong={<GiaoNhanh leadId={v.leadId} nhanVien={nhanVien} />} />
                )}
              </DanhSachThuGon>
            )}
          </section>
        </div>
      )}

      <ChiTiet id={moId} dong={dongChiTiet} />
    </div>
  );
}

/**
 * DANH SÁCH THU GỌN (28/09/2026 — chủ: "thu gọn nhóm quá hạn, bấm Xem thêm mới mở ra"). Nhóm
 * quá hạn có tới 2.152 việc: dựng hết là trang dài 40.000px trên điện thoại. Mặc định hiện
 * `dauTien` dòng; "Xem thêm" mở thêm 20; "Thu gọn" về như cũ.
 */
function DanhSachThuGon({
  ds,
  dauTien,
  children,
}: {
  ds: ViecCham[];
  dauTien: number;
  children: (v: ViecCham) => React.ReactNode;
}) {
  const [soHien, setSoHien] = useState(dauTien);
  const con = ds.length - soHien;
  return (
    <>
      <ul>{ds.slice(0, soHien).map(children)}</ul>
      {(con > 0 || soHien > dauTien) && (
        <div className="border-border/60 flex items-center justify-center gap-2 border-t px-3 py-2">
          {con > 0 && (
            <button
              type="button"
              onClick={() => setSoHien((n) => n + 20)}
              className="text-primary hover:bg-primary/10 rounded-lg px-3 py-1.5 text-sm font-semibold pointer-coarse:min-h-11"
            >
              Xem thêm {Math.min(20, con)} việc (còn {con.toLocaleString("vi-VN")})
            </button>
          )}
          {soHien > dauTien && (
            <button
              type="button"
              onClick={() => setSoHien(dauTien)}
              className="text-muted-foreground hover:bg-muted rounded-lg px-3 py-1.5 text-sm font-medium pointer-coarse:min-h-11"
            >
              Thu gọn
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Bảng chi tiết khi mở một khách: mốc hôm nay, câu hỏi theo sản phẩm, tin gợi ý, lịch sử, cập nhật. */
function ChiTiet({ id, dong }: { id: number | null; dong: () => void }) {
  const laDt = useIsMobile();
  const router = useRouter();
  const [ct, setCt] = useState<ChiTietViec | null>(null);
  const [tin, setTin] = useState("");
  const [tt, setTt] = useState<TrangThaiViec>("cho");
  const [phanHoi, setPhanHoi] = useState("");
  const [dangLuu, batDau] = useTransition();
  // Đang tải = đã chọn một việc mà dữ liệu trong tay chưa phải của việc đó.
  const dangTai = id != null && ct?.viec.id !== id;
  // LỊCH SỬ MUA (01/10/2026): tải song song với chi tiết việc, hiện ở tab riêng để form
  // "Cập nhật công việc" vẫn gần tay trên điện thoại.
  // Tab theo TỪNG việc — mở khách khác là về "Chăm hôm nay".
  const [tabTheo, setTabTheo] = useState<{ id: number | null; tab: "cham" | "mua" }>({ id: null, tab: "cham" });
  const tab = tabTheo.id === id ? tabTheo.tab : "cham";
  const setTab = (t: "cham" | "mua") => setTabTheo({ id, tab: t });
  const [ls, setLs] = useState<{ taskId: number; data: LichSuMua | null; luc: number } | null>(null);
  const lsDangTai = id != null && ls?.taskId !== id;

  useEffect(() => {
    if (id == null) return;
    let huy = false;
    layLichSuMua(id)
      .then((d) => {
        if (!huy) setLs({ taskId: id, data: d, luc: Date.now() });
      })
      .catch(() => {
        if (!huy) setLs({ taskId: id, data: null, luc: Date.now() });
      });
    layChiTietViec(id).then((r) => {
      if (huy) return;
      if (!r) {
        toast.error("Không mở được việc này (không thuộc phạm vi của bạn).");
        dong();
        return;
      }
      setCt(r);
      setTin(r.noiDung?.tinNhan ?? "");
      setTt(r.viec.trangThai);
      setPhanHoi(r.viec.phanHoi ?? "");
    });
    return () => {
      huy = true;
    };
  }, [id, dong]);

  async function luu() {
    if (!ct) return;
    const res = await fetch(`/api/care-tasks/${ct.viec.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: tt, phanHoi }),
    });
    const d = await res.json().catch(() => null);
    if (!res.ok) {
      toast.error(d?.message ?? loiTiengViet(d?.error, res.status, "Chưa lưu được"));
      return;
    }
    toast.success("Đã cập nhật");
    dong();
    router.refresh();
  }

  const v = ct?.viec;
  return (
    <Sheet open={id != null} onOpenChange={(o: boolean) => !o && dong()}>
      <SheetContent
        side={laDt ? "bottom" : "right"}
        className={cn("gap-0 overflow-y-auto p-0", laDt ? "max-h-[92dvh] rounded-t-2xl" : "data-[side=right]:w-[38rem] data-[side=right]:sm:max-w-[38rem]")}
      >
        <SheetTitle className="border-border/60 border-b px-4 py-3 text-base">
          {v ? v.ten : "Đang mở…"}
        </SheetTitle>
        {dangTai || !v || !ct ? (
          <div className="text-muted-foreground flex items-center gap-2 p-4 text-sm">
            {dangTai && <LoaderCircle className="size-4 animate-spin" aria-hidden />} {dangTai ? "Đang tải…" : ""}
          </div>
        ) : (
          <div className="space-y-4 p-4 text-sm">
            <div className="rounded-lg bg-violet-50 p-3 dark:bg-violet-950/30">
              <p className="font-semibold">Hôm nay: {nhanMoc(v)}</p>
              <p className="text-muted-foreground text-xs">
                Giao thành công {ngay(v.giaoLuc)} · đến hạn {ngay(v.hanLuc)} · phụ trách {v.nguoiPhuTrach ?? "chưa có"}
              </p>
              {v.sanPham && v.sanPham.length > 0 && <p className="mt-1 text-xs">Sản phẩm: {v.sanPham.join(", ")}</p>}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <a href={`tel:${v.sdt}`}>
                  <Phone className="size-4" aria-hidden /> {v.sdt}
                </a>
              </Button>
              {ct.hoiThoaiId && (
                <Button asChild size="sm" variant="outline">
                  <Link href={`/hop-thu?c=${ct.hoiThoaiId}`}>
                    <MessageCircle className="size-4" aria-hidden /> Mở hội thoại page
                  </Link>
                </Button>
              )}
              <Button asChild size="sm" variant="outline">
                <a href={`https://zalo.me/${v.sdt.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">
                  Zalo
                </a>
              </Button>
              <Button asChild size="sm" variant="ghost">
                <Link href={`/lead/${v.leadId}`}>
                  <ExternalLink className="size-4" aria-hidden /> Trang lead
                </Link>
              </Button>
            </div>
            {/* TRA CỨU CHI TIẾT KHÁCH (01/10/2026) — hồ sơ 360 của chính khách này. */}
            <Button asChild className="w-full pointer-coarse:h-11">
              <Link href={`/khach-hang/${v.leadId}`}>
                <IdCard className="size-4" aria-hidden /> Tra cứu thông tin khách hàng chi tiết
              </Link>
            </Button>

            <div role="tablist" aria-label="Nội dung" className="bg-muted grid grid-cols-2 rounded-lg p-1">
              {(
                [
                  ["cham", "Chăm hôm nay"],
                  ["mua", `Lịch sử mua${ls?.taskId === id && ls.data ? ` (${ls.data.tong.soDon})` : ""}`],
                ] as const
              ).map(([k, nhan]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  onClick={() => setTab(k)}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium pointer-coarse:min-h-11",
                    tab === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground",
                  )}
                >
                  {k === "mua" && <ShoppingBag className="size-4" aria-hidden />}
                  {nhan}
                </button>
              ))}
            </div>

            {tab === "mua" ? (
              lsDangTai ? (
                <p className="text-muted-foreground flex items-center gap-2 text-sm">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden /> Đang tải lịch sử mua…
                </p>
              ) : ls?.data ? (
                <LichSuMuaView ls={ls.data} now={ls.luc} />
              ) : (
                <p className="text-muted-foreground text-sm">Không tải được lịch sử mua.</p>
              )
            ) : (
            <>

            <div>
              <p className="text-muted-foreground text-[11px] font-semibold uppercase">
                Câu hỏi cần hỏi {ct.kichBan ? `· ${ct.kichBan}` : ""}
              </p>
              {ct.noiDung?.cauHoi.length ? (
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {ct.noiDung.cauHoi.map((c, i) => (
                    <li key={i}>{c}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground mt-1 text-xs">Chưa có kịch bản đã duyệt cho mốc này.</p>
              )}
            </div>

            <div>
              <p className="text-muted-foreground text-[11px] font-semibold uppercase">Tin nhắn gợi ý (sửa được)</p>
              <textarea
                value={tin}
                onChange={(e) => setTin(e.target.value)}
                rows={4}
                className="border-input bg-card mt-1 w-full rounded-md border p-2 text-base md:text-sm"
              />
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(tin);
                    toast.success("Đã sao chép tin nhắn");
                  } catch {
                    toast.error("Trình duyệt không cho sao chép — bôi đen rồi sao chép tay.");
                  }
                }}
              >
                <Copy className="size-4" aria-hidden /> Sao chép
              </Button>
            </div>

            <div className="border-border/60 space-y-2 rounded-lg border p-3">
              <p className="text-[11px] font-semibold uppercase">Cập nhật công việc</p>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(TEN_TT) as TrangThaiViec[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setTt(k)}
                    aria-pressed={tt === k}
                    className={cn(
                      "rounded-md border px-2.5 py-1.5 text-xs font-medium",
                      tt === k ? "border-primary bg-primary text-primary-foreground" : "border-border",
                    )}
                  >
                    {TEN_TT[k]}
                  </button>
                ))}
              </div>
              <textarea
                value={phanHoi}
                onChange={(e) => setPhanHoi(e.target.value)}
                rows={3}
                placeholder="Khách phản hồi gì? (bé uống được chưa, có vấn đề gì…)"
                className="border-input bg-card w-full rounded-md border p-2 text-base md:text-sm"
              />
              <Button size="sm" disabled={dangLuu} onClick={() => batDau(luu)}>
                {dangLuu && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                Lưu
              </Button>
            </div>

            <div>
              <p className="text-muted-foreground text-[11px] font-semibold uppercase">Phản hồi & ghi chú các lần trước</p>
              {ct.lichSu.length === 0 ? (
                <p className="text-muted-foreground mt-1 text-xs">Chưa có.</p>
              ) : (
                <ul className="mt-1 space-y-1.5">
                  {ct.lichSu.map((h, i) => (
                    <li key={i} className="bg-muted/40 rounded-md px-2.5 py-1.5">
                      <p className="text-muted-foreground text-[11px]">
                        {ngay(h.luc)} · {h.boi ?? "—"}
                        {h.moc ? ` · mốc ${h.moc} ngày` : ""}
                        {h.trangThai && h.trangThai in TEN_TT ? ` · ${TEN_TT[h.trangThai as TrangThaiViec]}` : ""}
                      </p>
                      <p className="whitespace-pre-wrap">{h.noiDung}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            </>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
