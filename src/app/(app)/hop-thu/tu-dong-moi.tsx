"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

/**
 * HỘP THƯ TỰ HIỆN TIN MỚI — không phải F5 nữa (21/09/2026, chủ báo).
 *
 * Đo ngày 21/09: tin khách gửi tới lúc CRM lưu chỉ 5–7 giây (webhook Pancake chạy tốt),
 * nhưng trang là server component nên trình duyệt giữ nguyên màn cũ mãi. Người trả lời
 * tin phải tự bấm F5 mới biết khách đã nhắn — nhắn xong 10 phút không ai trả lời.
 *
 * Cách làm nhẹ tay: hỏi `/api/hop-thu/moi` (hai truy vấn chỉ mục, trả hai mốc thời gian)
 * mỗi `giay` giây; CHỈ khi mốc đổi mới gọi `router.refresh()` để Next dựng lại trang.
 * Refresh vô điều kiện theo nhịp sẽ dựng lại cả danh sách 100 hội thoại + danh mục SP
 * mỗi vài giây — nặng máy chủ mà đa số lần chẳng có gì mới.
 *
 * Ba chi tiết nhỏ nhưng quan trọng:
 *  • Tab ẩn thì NGỪNG hỏi — 14 máy mở sẵn cả ngày là 14 lượt/6 giây vô ích.
 *  • Quay lại tab thì hỏi NGAY, không đợi hết nhịp.
 *  • Lần hỏi đầu chỉ ghi nhận mốc, không refresh (nếu không sẽ refresh thừa ngay khi mở).
 */
export function TuDongMoi({
  conversationId,
  giay = 6,
}: {
  conversationId?: number;
  giay?: number;
}) {
  const router = useRouter();
  const mocRef = useRef<{ moc: string | null; tin: string | null } | null>(null);
  const dangHoi = useRef(false);
  const [loi, setLoi] = useState(false);

  useEffect(() => {
    let song = true;
    // Đổi hội thoại = mốc cũ không còn nghĩa gì.
    mocRef.current = null;

    async function hoi() {
      if (!song || dangHoi.current) return;
      if (document.visibilityState !== "visible") return;
      dangHoi.current = true;
      try {
        const q = conversationId ? `?c=${conversationId}` : "";
        const r = await fetch(`/api/hop-thu/moi${q}`, { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const d = (await r.json()) as { moc: string | null; tin: string | null };
        setLoi(false);
        const truoc = mocRef.current;
        mocRef.current = d;
        // Lần đầu: chỉ ghi mốc.
        if (!truoc) return;
        if (truoc.moc !== d.moc || truoc.tin !== d.tin) router.refresh();
      } catch {
        // Mạng chập chờn là chuyện thường — im lặng, lần sau hỏi lại. Chỉ đánh dấu để
        // hiện một chấm nhỏ cho người dùng biết đang không theo dõi được.
        setLoi(true);
      } finally {
        dangHoi.current = false;
      }
    }

    const id = setInterval(hoi, Math.max(3, giay) * 1000);
    const khiHien = () => {
      if (document.visibilityState === "visible") void hoi();
    };
    document.addEventListener("visibilitychange", khiHien);
    window.addEventListener("focus", khiHien);
    void hoi();

    return () => {
      song = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", khiHien);
      window.removeEventListener("focus", khiHien);
    };
  }, [router, conversationId, giay]);

  if (!loi) return null;
  return (
    <span
      title="Đang không theo dõi được tin mới — kiểm tra mạng"
      className="bg-accent-warm/15 text-accent-warm rounded-full px-2 py-0.5 text-[10px] font-semibold"
    >
      mất kết nối
    </span>
  );
}
