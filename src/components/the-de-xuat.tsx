"use client";

import { useState } from "react";
import { CalendarClock, Check, LoaderCircle, NotebookPen, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { chuoiGioVn, isoTuGioVn, type DeXuat } from "@/lib/ai/de-xuat-thuan";

/**
 * THẺ ĐỀ XUẤT CỦA SIMI (agent giai đoạn 2, 01/12/2026). SIMI chỉ soạn nháp; người dùng sửa rồi bấm
 * "Đồng ý" — thẻ gọi ĐÚNG API mà màn thường dùng, nên quyền / nhật ký / luật trạng thái y như bấm tay.
 */
const LOI: Record<string, string> = {
  forbidden: "Bạn không có quyền với khách này.",
  not_your_lead: "Khách này không do bạn phụ trách.",
  hen_lai_time_in_past: "Giờ hẹn đã qua, chọn giờ khác.",
  telesale_invalid_or_inactive: "Người nhận không hợp lệ hoặc đã khoá.",
};

async function goi(url: string, method: string, body: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (r.ok) return null;
    const j = await r.json().catch(() => null);
    const ma = j?.error ?? "";
    return LOI[ma] ?? j?.message ?? `Không lưu được (${ma || r.status}).`;
  } catch {
    return "Không kết nối được, thử lại.";
  }
}

export function TheDeXuat({ dx }: { dx: DeXuat }) {
  const [trangThai, setTrangThai] = useState<"cho" | "dang" | "xong" | "bo">("cho");
  const [noiDung, setNoiDung] = useState(dx.loai === "ghi_chu" ? dx.noiDung : dx.loai === "hen" ? dx.ghiChu : "");
  const [gio, setGio] = useState(dx.loai === "hen" ? chuoiGioVn(dx.luc) : "");
  const [ketQua, setKetQua] = useState("");

  async function dongY() {
    setTrangThai("dang");
    let loi: string | null = null;
    let motPhan = false;
    if (dx.loai === "ghi_chu") {
      if (!noiDung.trim()) loi = "Ghi chú trống.";
      else loi = await goi(`/api/leads/${dx.leadId}/notes`, "POST", { content: noiDung.trim() });
      if (!loi) setKetQua("Đã lưu ghi chú.");
    } else if (dx.loai === "hen") {
      const iso = isoTuGioVn(gio);
      if (!iso) loi = "Chọn giờ hẹn.";
      else if (dx.cach === "cham") {
        loi = await goi(`/api/leads/${dx.leadId}/resale`, "PATCH", { resaleNextAt: iso });
        if (!loi && noiDung.trim()) loi = await goi(`/api/leads/${dx.leadId}/notes`, "POST", { content: `Hẹn chăm: ${noiDung.trim()}` });
      } else {
        loi = await goi(`/api/leads/${dx.leadId}/status`, "PATCH", { status: "hen_lai", henLaiAt: iso, ...(noiDung.trim() ? { note: noiDung.trim() } : {}) });
      }
      if (!loi) setKetQua("Đã đặt hẹn.");
    } else {
      let daChia = 0;
      for (const p of dx.phuongAn) {
        try {
          const r = await fetch("/api/leads/assign", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ leadIds: p.leadIds, telesaleId: p.userId, chiHangCho: true }),
          });
          const j = await r.json().catch(() => null);
          if (!r.ok) {
            loi = `${p.ten}: ${LOI[j?.error] ?? j?.message ?? j?.error ?? r.status}`;
            break;
          }
          daChia += Number(j?.assigned ?? 0);
        } catch {
          loi = "Không kết nối được, thử lại.";
          break;
        }
      }
      motPhan = daChia > 0;
      setKetQua(`Đã chia ${daChia}/${dx.tong} khách${daChia < dx.tong && !loi ? " (số còn lại đã được người khác chia trước)" : ""}.`);
    }
    if (loi) {
      toast.error(loi);
      // Chia được một phần rồi mới lỗi: khoá thẻ (bấm lại sẽ chia trùng người đầu), kết quả vẫn hiện.
      setTrangThai(motPhan ? "xong" : "cho");
      return;
    }
    toast.success("SIMI: đã áp dụng.");
    setTrangThai("xong");
  }

  const Icon = dx.loai === "ghi_chu" ? NotebookPen : dx.loai === "hen" ? CalendarClock : Users;
  const tieuDe =
    dx.loai === "ghi_chu"
      ? `Ghi chú cho ${dx.tenKhach}`
      : dx.loai === "hen"
        ? `${dx.cach === "cham" ? "Hẹn chăm" : "Hẹn gọi lại"} ${dx.tenKhach}`
        : `Chia ${dx.tong} khách hàng chờ`;
  const khoa = trangThai !== "cho";

  return (
    <div className="border-primary/40 bg-primary/5 space-y-1.5 rounded-lg border p-2 text-xs">
      <p className="flex items-center gap-1.5 font-semibold">
        <Icon className="size-3.5" aria-hidden /> {tieuDe}
        {dx.loai !== "chia_hang_cho" && (
          <a href={`/khach-hang/${dx.leadId}`} className="text-primary ml-auto font-normal underline">
            mở hồ sơ
          </a>
        )}
      </p>
      {dx.loai === "hen" && (
        <input
          type="datetime-local"
          value={gio}
          onChange={(e) => setGio(e.target.value)}
          disabled={khoa}
          aria-label="Giờ hẹn"
          className="bg-background w-full rounded border px-2 py-1"
        />
      )}
      {dx.loai !== "chia_hang_cho" ? (
        <Textarea
          value={noiDung}
          onChange={(e) => setNoiDung(e.target.value)}
          disabled={khoa}
          rows={2}
          maxLength={2000}
          aria-label={dx.loai === "ghi_chu" ? "Nội dung ghi chú" : "Ghi chú kèm hẹn"}
          placeholder={dx.loai === "hen" ? "Ghi chú kèm hẹn (không bắt buộc)" : ""}
          className="min-h-12 text-xs"
        />
      ) : (
        <ul className="space-y-0.5">
          {dx.phuongAn.map((p) => (
            <li key={p.userId} className="flex justify-between gap-2">
              <span>{p.ten}</span>
              <span className="text-muted-foreground tabular-nums">
                đang giữ {p.dangGiu} · <b className="text-foreground">+{p.leadIds.length}</b>
              </span>
            </li>
          ))}
          {dx.conLai > 0 && <li className="text-muted-foreground">Hàng chờ còn {dx.conLai} khách sau đợt này.</li>}
        </ul>
      )}
      {trangThai === "xong" ? (
        <p className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
          <Check className="size-3.5" aria-hidden /> {ketQua}
        </p>
      ) : trangThai === "bo" ? (
        <p className="text-muted-foreground">Đã bỏ qua.</p>
      ) : (
        <div className="flex gap-1.5">
          <Button type="button" size="sm" className="h-8" onClick={dongY} disabled={khoa}>
            {trangThai === "dang" ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : <Check className="size-3.5" aria-hidden />}
            {dx.loai === "chia_hang_cho" ? "Áp dụng" : "Đồng ý"}
          </Button>
          <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => setTrangThai("bo")} disabled={khoa}>
            <X className="size-3.5" aria-hidden /> Bỏ qua
          </Button>
        </div>
      )}
    </div>
  );
}
