import { MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * NỐI PAGE BẰNG CHUYỂN HƯỚNG THẲNG — một thẻ liên kết, KHÔNG chạy mã nào của trình duyệt.
 *
 * 26/08/2026 — quay lại cách này sau hai lần đi vòng, vì cả hai lần đều tự chuốc lỗi:
 *
 * 1. Bản dùng SDK của Facebook (`connect.facebook.net/.../sdk.js`) chết ngay ở máy chủ
 *    doanh nghiệp: trình chặn quảng cáo chặn đúng tên miền đó (EasyPrivacy có sẵn luật),
 *    tải không được thì nút vô dụng. Đưa mã của bên thứ ba vào đường đăng nhập nghĩa là
 *    giao cho nó quyền phủ quyết — thứ nó đã dùng.
 *
 * 2. Trước đó em tưởng đường chuyển hướng bị Facebook chặn nên mới bỏ. Sai: người dùng
 *    từng bị đá về `https://localhost:3003/settings/channels?loi=state_khong_hop_le#_=_`
 *    — cái URL đó do CHÍNH mã của mình sinh ra ở `/api/fb/callback`, kèm đuôi `#_=_` là
 *    chữ ký Facebook gắn khi chuyển hướng về. Tức Facebook đã cho qua toàn bộ vòng đăng
 *    nhập; nó chỉ chết vì phiên nối hết hạn 15 phút và vì địa chỉ quay về dựng nhầm từ
 *    `req.url` (sau Caddy là localhost:3003). Cả hai đã vá.
 *
 * Không dùng "use client": thẻ liên kết thường vẫn bấm được kể cả khi mọi mã bị chặn.
 * Đây là lý do chính chọn cách này.
 */
export function FbConnectButton({ projectId }: { projectId: number }) {
  return (
    <Button asChild>
      <a href={`/api/fb/connect?project=${projectId}`}>
        <MessageSquare />
        Đăng nhập Facebook và chọn page
      </a>
    </Button>
  );
}
