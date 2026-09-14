"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * NỐI PAGE BẰNG TOKEN DÁN TAY — lưới đỡ khi cách bấm-nút bị bảng điều khiển Meta chặn.
 *
 * Vì sao cần: cách đăng nhập bằng nút (OAuth redirect) đòi ô "URI chuyển hướng OAuth
 * hợp lệ" trong bảng điều khiển Meta phải được điền, mà ô đó KHÔNG đặt được qua API và
 * đã nhiều lần chặn người dùng. Đường này không đụng tới OAuth: người dùng tự lấy token
 * từ chính phiên Facebook của họ trong Trình khám phá API rồi dán vào đây.
 *
 * Vẫn giữ đúng ràng buộc "mỗi người tự đăng nhập nick của họ": token do CHÍNH họ tạo ra
 * từ tài khoản của họ, hệ thống chỉ nhận và đổi lấy token của các page họ quản lý.
 * Máy chủ vẫn kiểm token có đúng của ứng dụng mình không trước khi lưu.
 */
export function FbTokenPaste({ projectId }: { projectId: number }) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [dangChay, setDangChay] = useState(false);

  async function noi() {
    const t = token.trim();
    if (!t) {
      toast.error("Chưa dán token.");
      return;
    }
    setDangChay(true);
    try {
      const res = await fetch("/api/fb/connect-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, token: t }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        // Dịch vài lỗi hay gặp sang tiếng người, để không phải đoán.
        const loi = String(d?.error ?? res.status);
        const nghia = loi.startsWith("token_khong_hop_le")
          ? "Token không đúng của ứng dụng này, hoặc đã hết hạn. Tạo lại token và nhớ chọn đúng ứng dụng Đại Quân Media."
          : loi === "khong_co_page"
            ? "Token hợp lệ nhưng tài khoản này không quản lý page nào — hoặc chưa cấp quyền pages_show_list khi tạo token."
            : loi === "khong_du_quyen"
              ? "Chỉ quản trị job hoặc QL mới nối được page cho job."
              : `Không nối được: ${loi}`;
        toast.error(nghia, { duration: 9000 });
        return;
      }
      toast.success(
        `Đã nối ${d.them} page vào job này` +
          (d.boQua > 0 ? ` · bỏ qua ${d.boQua} page đã thuộc job khác` : ""),
      );
      setToken("");
      router.refresh();
    } catch {
      toast.error("Lỗi mạng khi gửi token.");
    } finally {
      setDangChay(false);
    }
  }

  return (
    <details className="border-border rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        Cách khác: dán token (khi nút trên bị Facebook chặn)
      </summary>
      <ol className="text-muted-foreground mt-2 space-y-1.5 pl-4 [list-style:decimal]">
        <li>
          Mở <b>Trình khám phá API đồ họa</b>:{" "}
          <span className="font-mono text-xs break-all">
            developers.facebook.com/tools/explorer
          </span>
        </li>
        <li>
          Góc phải, mục <b>Ứng dụng Meta</b> chọn <b>Đại Quân Media</b>.
        </li>
        <li>
          Bấm <b>Thêm quyền</b>, tích đủ 4 quyền:{" "}
          <span className="font-mono text-xs">
            pages_show_list, pages_messaging, pages_manage_metadata,
            pages_read_engagement
          </span>
          .
        </li>
        <li>
          Bấm <b>Tạo mã truy cập</b>, đăng nhập và đồng ý. Chép chuỗi ở ô <b>Mã truy cập</b>.
        </li>
        <li>Dán vào đây rồi bấm Nối:</li>
      </ol>
      <textarea
        aria-label="Mã truy cập (token) Facebook"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="Dán mã truy cập (token) vào đây…"
        rows={3}
        className="border-border bg-background mt-2 w-full rounded-md border p-2 font-mono text-xs"
      />
      <Button onClick={noi} disabled={dangChay} className="mt-2">
        {dangChay ? "Đang nối…" : "Nối page từ token"}
      </Button>
    </details>
  );
}
