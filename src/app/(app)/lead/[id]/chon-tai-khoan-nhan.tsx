"use client";

import { useEffect, useState } from "react";
import { Landmark, LoaderCircle } from "lucide-react";
import { Label } from "@/components/ui/label";
import type { TaiKhoanNhan } from "@/lib/tai-khoan-nhan";

/**
 * Ô TÀI KHOẢN NHẬN TIỀN CỌC / CK trong hộp lên đơn (02/10/2026 — chủ: "thêm ô Tài khoản
 * ngân hàng (TK nhận tiền cọc/ck)"). Hiện khi ô "Đã cọc/CK" > 0. Nhanh BẮT BUỘC tài khoản
 * này — thiếu là cả đơn bị từ chối ("Bạn chưa chọn tài khoản đặt cọc").
 *
 * Danh sách lấy từ Nhanh qua /api/nhanh/tai-khoan (nhớ tạm theo khách trong trang). Nhớ
 * tài khoản vừa chọn trên máy này để lần sau tự chọn sẵn — sale thường nhận về 1-2 TK.
 */
const NHO_KHOA = "hc-tk-nhan";
const daTai = new Map<number, Promise<TaiKhoanNhan[]>>();

function taiDs(leadId: number): Promise<TaiKhoanNhan[]> {
  let p = daTai.get(leadId);
  if (!p) {
    p = fetch(`/api/nhanh/tai-khoan?lead=${leadId}`)
      .then(async (r) => {
        const d = (await r.json().catch(() => null)) as { taiKhoan?: TaiKhoanNhan[]; message?: string } | null;
        if (!r.ok) throw new Error(d?.message || `Lỗi ${r.status}`);
        return Array.isArray(d?.taiKhoan) ? d.taiKhoan : [];
      })
      .catch((e) => {
        daTai.delete(leadId);
        throw e;
      });
    daTai.set(leadId, p);
  }
  return p;
}

function docNho(): string {
  try {
    return localStorage.getItem(NHO_KHOA) ?? "";
  } catch {
    return "";
  }
}

export function ChonTaiKhoanNhan({
  leadId,
  hinhThuc,
  onHinhThuc,
  taiKhoanId,
  onTaiKhoan,
}: {
  leadId: number;
  hinhThuc: "ck" | "coc";
  onHinhThuc: (v: "ck" | "coc") => void;
  taiKhoanId: string;
  onTaiKhoan: (v: string) => void;
}) {
  const [ds, setDs] = useState<TaiKhoanNhan[] | null>(null);
  const [loi, setLoi] = useState<string | null>(null);

  useEffect(() => {
    let huy = false;
    taiDs(leadId).then(
      (x) => {
        if (huy) return;
        setDs(x);
        setLoi(null);
        // Chưa chọn → lấy TK lần trước (nếu vẫn còn), chỉ có 1 TK thì chọn luôn.
        if (!taiKhoanId) {
          const nho = docNho();
          if (nho && x.some((t) => String(t.id) === nho)) onTaiKhoan(nho);
          else if (x.length === 1) onTaiKhoan(String(x[0].id));
        }
      },
      (e: Error) => {
        if (!huy) setLoi(e.message);
      },
    );
    return () => {
      huy = true;
    };
    // Chỉ tải khi đổi khách; taiKhoanId/onTaiKhoan cố ý không theo dõi (chỉ điền lần đầu).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId]);

  function chon(v: string) {
    onTaiKhoan(v);
    try {
      if (v) localStorage.setItem(NHO_KHOA, v);
    } catch {
      /* trình duyệt chặn lưu — bỏ qua */
    }
  }

  return (
    <div className="bg-muted/40 space-y-2 rounded-lg border p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted-foreground text-xs font-medium">Khách trả trước bằng</span>
        <div role="radiogroup" aria-label="Hình thức trả trước" className="bg-muted inline-flex rounded-lg p-0.5">
          {(
            [
              ["ck", "Chuyển khoản"],
              ["coc", "Đặt cọc"],
            ] as const
          ).map(([k, nhan]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={hinhThuc === k}
              onClick={() => onHinhThuc(k)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium pointer-coarse:min-h-9 ${
                hinhThuc === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
              }`}
            >
              {nhan}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <Label htmlFor="ship-tk-nhan" className="flex items-center gap-1.5">
          <Landmark className="size-3.5" aria-hidden /> Tài khoản nhận tiền
        </Label>
        {ds == null && !loi ? (
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Đang lấy danh sách tài khoản từ Nhanh…
          </p>
        ) : loi ? (
          <p className="text-destructive text-xs">Không lấy được tài khoản: {loi}</p>
        ) : (
          <select
            id="ship-tk-nhan"
            value={taiKhoanId}
            onChange={(e) => chon(e.target.value)}
            aria-invalid={!taiKhoanId}
            className="border-input bg-card focus-visible:border-ring focus-visible:ring-ring/30 aria-invalid:border-destructive h-9 w-full min-w-0 truncate rounded-lg border px-2 text-sm outline-none focus-visible:ring-3 pointer-coarse:min-h-11"
          >
            <option value="">— Chọn tài khoản khách đã chuyển vào —</option>
            {ds!.map((t) => (
              <option key={t.id} value={t.id}>
                {t.ten}
                {t.loai === "tien_mat" ? " (tiền mặt)" : ""}
              </option>
            ))}
          </select>
        )}
        {ds != null && !taiKhoanId && <p className="text-destructive text-xs">Bắt buộc — Nhanh từ chối đơn có cọc/CK mà không có tài khoản nhận.</p>}
      </div>
    </div>
  );
}
