"use client";

import { useEffect, useState } from "react";
import { SU_KIEN_TAB } from "./ngan-khach";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Star, ShoppingCart, UserSearch } from "lucide-react";
import { toast } from "sonner";
import { loiTiengViet } from "@/lib/loi-api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { baoPancake } from "./bao-pancake";
import { formatMoney } from "@/lib/format";
import type { HangKhach } from "@/lib/hang-khach";
import { HangKhachBadge } from "@/components/hang-khach-badge";
import {
  ShipOrderDialog,
  type ProductPick,
} from "@/app/(app)/lead/[id]/ship-order-dialog";
import type { GoiYMaSP } from "@/lib/goi-y-ma-sp";
import type { GiaLanTruoc } from "@/lib/gia-lan-truoc-thuan";

// Nhãn dán có sẵn (kiểu Pancake). Nhân viên bật/tắt để phân loại nhanh khi lướt hộp thư.
// Bộ nhãn dùng CHUNG với lead — xem lib/nhan-khach.ts.
import { NHAN_SAN } from "@/lib/nhan-khach";

type GhiChu = {
  id: number;
  noiDung: string;
  tacGia: string | null;
  luc: string;
};

/** Hồ sơ TRÙNG TÊN với khách trong hội thoại — người trả lời bấm để nối (lib/goi-y-ghep-lead). */
export type GoiYNoi = {
  id: number;
  name: string;
  phone: string;
  nguon: string | null;
  soDonGiao: number;
  tongTien: number;
  hang: HangKhach | null;
};

/**
 * Mọi thứ cần để LÊN ĐƠN NHANH ngay trong khung chat. null = hội thoại chưa nối khách,
 * hoặc job chưa cấu hình Nhanh.
 */
export type DonTrongChat = {
  leadId: number;
  ten: string;
  sdt: string;
  diaChi: string;
  cod: number | null;
  soLuong: number | null;
  nhanSanPham: string;
  nguonDon: string;
  /** Nguồn theo page (29/09/2026): tự chọn + 4 biến thể của page để đổi. */
  nguonPage: { chonId: number; bienThe: { id: number; ten: string }[] } | null;
  /** Tổng đã mua (cùng SĐT) — hạng thành viên tự điền chiết khấu (29/09/2026). */
  tongMua: number;
  hangTvGhiDe: string | null;
  laThu: boolean;
  daCoDon: number;
  carriers: { id: number; name: string }[];
  products: ProductPick[];
  goiY?: GoiYMaSP;
  /** Giá khách này mua lần trước theo mã SP (17/11/2026). */
  giaLanTruoc?: Record<string, GiaLanTruoc>;
};

export function CustomerPanel({
  conversationId,
  leadId,
  nhan,
  danhGia,
  notes,
  coQuyen,
  goiY = [],
  don = null,
  className,
}: {
  conversationId: number;
  leadId: number | null;
  nhan: string[] | null;
  danhGia: number | null;
  notes: GhiChu[];
  coQuyen: boolean;
  goiY?: GoiYNoi[];
  /** Dữ liệu lên đơn — có thì hiện tab "Tạo đơn" ngay trong hộp thư. */
  don?: DonTrongChat | null;
  /** Cho trang hộp thư ẩn panel này trên điện thoại khi đang xem danh sách hội thoại. */
  className?: string;
}) {
  /**
   * HAI TAB như Pancake (chủ 21/09/2026: "ở phần chat chưa có phần tạo đơn").
   * Trước đây muốn lên đơn cho khách đang nhắn phải mở trang khách ở tab khác, chép
   * SĐT sang — vừa chậm vừa dễ lên nhầm người.
   */
  const [tab, setTab] = useState<"thong-tin" | "tao-don">("thong-tin");
  // Ngăn "Lên đơn / Hẹn gọi" trên điện thoại (ngan-khach.tsx) chọn sẵn tab khi mở.
  useEffect(() => {
    const nghe = (e: Event) => {
      const t = (e as CustomEvent<string>).detail;
      if (t === "thong-tin" || t === "tao-don") setTab(t);
    };
    window.addEventListener(SU_KIEN_TAB, nghe);
    return () => window.removeEventListener(SU_KIEN_TAB, nghe);
  }, []);
  // Biến thể nguồn page nhân viên chọn (null = dùng nguồn tự chọn).
  const [nguonPageId, setNguonPageId] = useState<number | null>(null);
  const router = useRouter();
  const [labels, setLabels] = useState<string[]>(nhan ?? []);
  const [rating, setRating] = useState<number | null>(danhGia);
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);

  async function goi(
    url: string,
    payload: Record<string, unknown>,
  ): Promise<boolean> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, ...payload }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => null);
      toast.error(loiTiengViet(d?.error, res.status));
      return false;
    }
    baoPancake(await res.json().catch(() => null));
    return true;
  }

  async function toggleNhan(l: string) {
    const moi = labels.includes(l)
      ? labels.filter((x) => x !== l)
      : [...labels, l];
    setLabels(moi); // lạc quan
    if (!(await goi("/api/hop-thu/cap-nhat", { nhan: moi }))) setLabels(labels);
  }

  async function chonSao(n: number) {
    const moi = rating === n ? null : n; // bấm lại sao đang chọn = bỏ
    setRating(moi);
    if (!(await goi("/api/hop-thu/cap-nhat", { danhGia: moi })))
      setRating(rating);
  }

  async function themGhiChu() {
    const t = note.trim();
    if (!t) return;
    setBusy(true);
    if (await goi("/api/hop-thu/ghi-chu", { noiDung: t })) {
      setNote("");
      router.refresh();
    }
    setBusy(false);
  }

  async function ganLead(leadIdChon?: number) {
    const p = phone.trim();
    if (!leadIdChon && !p) return;
    setBusy(true);
    const res = await fetch("/api/hop-thu/gan-lead", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        leadIdChon
          ? { conversationId, leadId: leadIdChon }
          : { conversationId, phone: p },
      ),
    });
    const d = await res.json().catch(() => null);
    setBusy(false);
    if (!res.ok) {
      toast.error(loiTiengViet(d?.error, res.status, "Chưa gán được"));
      return;
    }
    if (d?.moi) {
      toast.success(
        "Đã tạo hồ sơ khách từ hộp thư — chốt và lên đơn ở trang khách.",
      );
      router.push(`/lead/${d.leadId}?lenDon=1`);
      return;
    }
    toast.success("Đã nối với hồ sơ khách.");
    router.refresh();
  }

  return (
    <div
      className={cn(
        // Điện thoại: chiếm trọn bề ngang, xếp dưới khung tin nhắn. Máy tính: cột 256px.
        "hc-panel flex w-full min-w-0 flex-col overflow-y-auto",
        className,
      )}
    >
      {/* Hai tab kiểu Pancake — Thông tin | Tạo đơn */}
      <div className="border-border/70 bg-muted/30 sticky top-0 z-10 flex shrink-0 border-b">
        {(
          [
            ["thong-tin", "Thông tin"],
            ["tao-don", "Tạo đơn"],
          ] as const
        ).map(([k, nhan]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            aria-current={tab === k ? "page" : undefined}
            className={cn(
              "flex-1 border-b-2 px-2 py-2 text-sm font-semibold transition-colors pointer-coarse:min-h-11",
              tab === k
                ? "border-primary text-primary bg-card"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {nhan}
            {k === "tao-don" && don && don.daCoDon > 0 && (
              <span className="bg-primary/15 text-primary ml-1 rounded-full px-1.5 text-[10px]">
                {don.daCoDon}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === "tao-don" ? (
        <div className="space-y-3 p-3">
          {don ? (
            <>
              <div className="border-border/70 bg-muted/40 rounded-lg border p-2 text-xs">
                <p className="text-foreground font-semibold">{don.ten}</p>
                <p className="text-muted-foreground tabular-nums">{don.sdt}</p>
                {don.diaChi && (
                  <p className="text-muted-foreground mt-0.5 break-words">
                    {don.diaChi}
                  </p>
                )}
                {don.nguonPage && don.nguonPage.bienThe.length > 1 ? (
                  <label className="text-muted-foreground mt-1 flex items-center gap-1.5">
                    Nguồn đơn:
                    <select
                      value={nguonPageId ?? don.nguonPage.chonId}
                      onChange={(e) => setNguonPageId(Number(e.target.value))}
                      className="border-input bg-card text-foreground h-7 rounded-md border px-1.5 text-xs font-semibold"
                      aria-label="Nguồn đơn Nhanh"
                    >
                      {don.nguonPage.bienThe.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.ten}
                          {n.id === don.nguonPage!.chonId ? " (tự chọn)" : ""}
                        </option>
                      ))}
                    </select>
                    {don.laThu && " · chế độ thử"}
                  </label>
                ) : (
                  <p className="text-muted-foreground mt-1">
                    Nguồn đơn: <b className="text-foreground">{don.nguonDon}</b>
                    {don.laThu && " · chế độ thử"}
                  </p>
                )}
              </div>
              {/* Dùng LẠI đúng hộp thoại lên đơn của trang khách: cùng một đường ghi đơn
                  nên giữ nguyên chống trùng đơn (idempotency), cách tính COD, chiết khấu,
                  chọn Tỉnh/Huyện/Xã và mã SP thật. Viết mới một form thứ hai là sớm muộn
                  hai bên lệch nhau về tiền. */}
              <ShipOrderDialog
                key={`chat-${don.leadId}-${don.cod ?? 0}`}
                leadId={don.leadId}
                tongMua={don.tongMua}
                hangTvGhiDe={don.hangTvGhiDe}
                nguonPageId={nguonPageId ?? don.nguonPage?.chonId ?? null}
                defaultName={don.ten}
                defaultMobile={don.sdt}
                defaultAddress={don.diaChi}
                defaultCod={don.cod}
                defaultQty={don.soLuong}
                productLabel={don.nhanSanPham}
                isMock={don.laThu}
                reship={don.daCoDon > 0}
                carriers={don.carriers}
                defaultSource={
                  don.nguonPage?.bienThe.find((n) => n.id === (nguonPageId ?? don.nguonPage?.chonId))?.ten ??
                  don.nguonDon
                }
                products={don.products}
                goiY={don.goiY}
                giaLanTruoc={don.giaLanTruoc}
                tuHopThu
              />
              <Link
                href={`/lead/${don.leadId}`}
                className="text-primary block text-center text-xs hover:underline"
              >
                Mở hồ sơ khách để xem đơn cũ →
              </Link>
            </>
          ) : leadId ? (
            <p className="text-muted-foreground text-sm">
              Job này chưa cấu hình Nhanh.vn nên chưa lên đơn được từ đây.{" "}
              <Link href={`/lead/${leadId}`} className="text-primary hover:underline">
                Mở hồ sơ khách
              </Link>
            </p>
          ) : (
            <p className="text-muted-foreground text-sm">
              Hội thoại chưa nối với khách nào. Sang tab <b>Thông tin</b>, nhập SĐT rồi
              bấm <b>Nối / tạo</b> — xong là tạo đơn được ngay tại đây.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4 p-3">
      {/* Lên đơn / lead */}
      <section id="ho-so-khach" className="scroll-mt-20">
        <p className="text-muted-foreground mb-1.5 text-[10px] font-semibold uppercase">
          Hồ sơ khách
        </p>
        {leadId ? (
          <div className="space-y-1.5">
            <Link
              href={`/lead/${leadId}`}
              className="bg-primary text-primary-foreground flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold shadow-[0_10px_22px_-16px_color-mix(in_oklab,var(--primary)_90%,black)]"
            >
              <ShoppingCart className="size-4" /> Mở hồ sơ · lên đơn
            </Link>
            <p className="text-muted-foreground text-[11px]">
              Đã nối với khách #{leadId}. Chốt, lên đơn Nhanh ở trang khách.
            </p>
          </div>
        ) : coQuyen ? (
          <div className="space-y-2">
            <div className="flex gap-1.5">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="SĐT khách — có thì nối, chưa có thì tạo hồ sơ"
                className="border-input bg-card min-w-0 flex-1 rounded-lg border px-2 py-1.5 text-base shadow-[inset_0_1px_0_oklch(1_0_0/0.75)] md:text-sm"
              />
              <Button size="sm" onClick={() => ganLead()} disabled={busy}>
                Nối / tạo
              </Button>
            </div>
            {/* GỢI Ý TRÙNG TÊN (18/09/2026): 92% hội thoại chưa nối ai vì chỉ nối được
                khi Pancake bắt được SĐT. Tên trùng thì bày ra kèm số đơn/tiền để người
                trả lời tự quyết — KHÔNG tự nối (tên Việt trùng nhiều, nối sai = gọi nhầm). */}
            {goiY.length > 0 && (
              <div className="border-border/70 bg-muted/40 rounded-lg border p-2">
                <p className="text-muted-foreground mb-1 flex items-center gap-1 text-[11px] font-medium">
                  <UserSearch className="size-3.5" aria-hidden />
                  Trùng tên với hồ sơ đã có — có phải khách này?
                </p>
                <ul className="space-y-1">
                  {goiY.map((g) => (
                    <li
                      key={g.id}
                      className="bg-card border-border/70 flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <Link
                            href={`/lead/${g.id}`}
                            target="_blank"
                            className="font-medium hover:underline"
                          >
                            {g.name}
                          </Link>
                          <HangKhachBadge hang={g.hang} />
                        </span>
                        <span className="text-muted-foreground block truncate">
                          {g.phone}
                          {g.soDonGiao > 0
                            ? ` · ${g.soDonGiao} đơn · ${formatMoney(g.tongTien)}`
                            : " · chưa mua"}
                          {g.nguon ? ` · ${g.nguon}` : ""}
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 shrink-0 px-2 text-xs pointer-coarse:h-10"
                        onClick={() => ganLead(g.id)}
                        disabled={busy}
                      >
                        Nối
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <p className="text-muted-foreground text-xs">
            Chưa nối với hồ sơ khách nào.
          </p>
        )}
      </section>

      {/* Đánh giá */}
      <section>
        <p className="text-muted-foreground mb-1.5 text-[10px] font-semibold uppercase">
          Đánh giá khách
        </p>
        {/* Vùng chạm: sao vốn chỉ 20×20px cách nhau 2px — trên điện thoại bấm là trượt
            sang sao bên cạnh, mà đây là thao tác GHI THẲNG lên server (sai số sao khách).
            Nới đệm + min 44px theo đúng chuẩn chạm dự án đang dùng.
            25/09/2026: màn cảm ứng chia 5 ô LƯỚI đều nhau thay vì ép mỗi sao ≥44px —
            5×44 + khe = 236px tràn cột khách 240px (còn 216px sau đệm) trên iPad ngang,
            ngôi sao thứ 5 bị cắt. Ô lưới ở cột đó vẫn ~43px, ở điện thoại tới ~51px. */}
        <div className="flex gap-1 pointer-coarse:grid pointer-coarse:max-w-[16rem] pointer-coarse:grid-cols-5 pointer-coarse:gap-0">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              onClick={() => coQuyen && chonSao(n)}
              disabled={!coQuyen}
              aria-label={`${n} sao`}
              className="rounded-md p-1.5 disabled:cursor-default pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:justify-center"
            >
              <Star
                className={cn(
                  "size-5 drop-shadow-[0_1px_0_oklch(1_0_0/0.8)]",
                  rating && n <= rating
                    ? "fill-accent-warm text-accent-warm"
                    : "text-muted-foreground/40",
                )}
              />
            </button>
          ))}
        </div>
      </section>

      {/* Nhãn dán */}
      <section>
        <p className="text-muted-foreground mb-1.5 text-[10px] font-semibold uppercase">
          Nhãn
        </p>
        <div className="flex flex-wrap gap-1">
          {NHAN_SAN.map((l) => {
            const on = labels.includes(l);
            return (
              <button
                key={l}
                onClick={() => coQuyen && toggleNhan(l)}
                disabled={!coQuyen}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors pointer-coarse:min-h-9 pointer-coarse:px-3",
                  on
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {l}
              </button>
            );
          })}
        </div>
      </section>

      {/* Ghi chú */}
      <section id="ghi-chu" className="scroll-mt-4">
        <p className="text-muted-foreground mb-1.5 text-[10px] font-semibold uppercase">
          Ghi chú nội bộ
        </p>
        <div className="space-y-1.5">
          {notes.length === 0 && (
            <p className="text-muted-foreground/70 text-xs">Chưa có ghi chú.</p>
          )}
          {notes.map((g) => (
            <div
              key={g.id}
              className="border-border/70 bg-muted/45 rounded-lg border p-2 text-xs"
            >
              <p className="break-words whitespace-pre-wrap">{g.noiDung}</p>
              <p className="text-muted-foreground mt-0.5 text-[10px]">
                {g.tacGia ?? "?"} · {g.luc}
              </p>
            </div>
          ))}
        </div>
        {coQuyen && (
          <div className="mt-2 space-y-1.5">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Thêm ghi chú…"
              className="border-input bg-card w-full resize-none rounded-lg border p-2 text-base shadow-[inset_0_1px_0_oklch(1_0_0/0.75)] md:text-xs"
            />
            <Button
              size="sm"
              onClick={themGhiChu}
              disabled={busy}
              className="w-full"
            >
              Lưu ghi chú
            </Button>
          </div>
        )}
      </section>
        </div>
      )}
    </div>
  );
}
