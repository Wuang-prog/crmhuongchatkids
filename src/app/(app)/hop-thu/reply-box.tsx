"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { BienTinNhan } from "@/lib/tin-nhan-nhanh";
import { TinNhanNhanh, type MauNhanh } from "./tin-nhan-nhanh";

/**
 * Ô trả lời khách — gửi qua page. ENTER là gửi (sếp 15/09/2026: "sửa nút gửi thành
 * Enter thôi"), Shift+Enter xuống dòng — giống Messenger/Zalo mà sale quen tay.
 *
 * 21/09/2026 — thêm TIN NHẮN NHANH: bấm nút tia chớp hoặc gõ "/" khi ô còn trống để
 * chèn câu mẫu của job vào đúng chỗ con trỏ.
 */
export function ReplyBox({
  conversationId,
  projectId,
  mauNhanh,
  bien,
  toiLaAi,
  laQuanLy,
}: {
  conversationId: number;
  projectId: number;
  mauNhanh: MauNhanh[];
  bien: BienTinNhan;
  toiLaAi: number;
  laQuanLy: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [dangGui, setDangGui] = useState(false);
  const [moNhanh, setMoNhanh] = useState(false);
  const oNhap = useRef<HTMLTextAreaElement>(null);

  /**
   * Chèn câu mẫu TẠI CON TRỎ, không đè phần đang gõ: người bán hay gõ nửa câu riêng
   * rồi mới dán bảng giá vào giữa. Thêm dấu cách nếu chèn ngay sau một chữ.
   */
  function chen(noi: string) {
    const el = oNhap.current;
    const dau = el?.selectionStart ?? text.length;
    const cuoi = el?.selectionEnd ?? text.length;
    const truoc = text.slice(0, dau);
    const sau = text.slice(cuoi);
    const dem = truoc && !/\s$/.test(truoc) ? " " : "";
    setText(truoc + dem + noi + sau);
    const viTri = (truoc + dem + noi).length;
    // Đợi React vẽ xong giá trị mới rồi mới đặt con trỏ — đặt sớm thì bị ghi đè.
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(viTri, viTri);
    });
  }

  async function gui() {
    const t = text.trim();
    if (!t) return;
    setDangGui(true);
    try {
      const res = await fetch("/api/fb/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, text: t }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        const loi = String(d?.error ?? res.status);
        // Lỗi từ Pancake/Facebook là mã kỹ thuật — dịch sang việc sale làm được tiếp.
        const cau =
          loi === "qua_24h"
            ? "Ngoài cửa sổ 24 giờ — Facebook không cho gửi tin thường. Chờ khách nhắn lại trước."
            : /pancake_http_5|pancake_han_che|timeout|aborted/i.test(loi)
              ? "Pancake đang lỗi hoặc quá tải — tin CHƯA gửi. Chờ 1–2 phút rồi bấm gửi lại."
              : /not found|khong_thay/i.test(loi)
                ? "Không tìm thấy hội thoại này bên Pancake — khách có thể đã chặn page hoặc hội thoại quá cũ."
                : `Không gửi được — thử lại. (${loi.slice(0, 80)})`;
        toast.error(cau, { duration: 7000 });
        return;
      }
      setText("");
      router.refresh();
    } catch {
      toast.error("Lỗi mạng khi gửi.");
    } finally {
      setDangGui(false);
    }
  }

  return (
    <div className="border-border/75 bg-card/90 flex gap-2 border-t p-2">
      <TinNhanNhanh
        projectId={projectId}
        ds={mauNhanh}
        bien={bien}
        toiLaAi={toiLaAi}
        laQuanLy={laQuanLy}
        mo={moNhanh}
        doiMo={setMoNhanh}
        chen={chen}
      />
      <textarea
        ref={oNhap}
        aria-label="Nội dung trả lời khách"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          // "/" ở ô TRỐNG = mở tin nhắn nhanh (như Pancake). Chỉ khi trống nên không
          // cướp phím của người đang gõ đường dẫn hay "và/hoặc" giữa câu.
          if (e.key === "/" && text === "" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            setMoNhanh(true);
            return;
          }
          // Enter = gửi; Shift+Enter = xuống dòng. Đang gõ tiếng Việt (bộ gõ đang ghép
          // dấu, isComposing) thì Enter là chốt chữ, không gửi.
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void gui();
          }
        }}
        rows={2}
        placeholder="Nhập trả lời… (Enter để gửi, / để chèn tin nhanh)"
        className="border-input bg-card flex-1 resize-none rounded-lg border p-2 text-base shadow-[inset_0_1px_0_oklch(1_0_0/0.75)] outline-none focus:border-ring focus:ring-3 focus:ring-ring/30 md:text-sm"
      />
      <Button onClick={gui} disabled={dangGui} className="self-end">
        {dangGui ? "Đang gửi…" : "Gửi"}
      </Button>
    </div>
  );
}
