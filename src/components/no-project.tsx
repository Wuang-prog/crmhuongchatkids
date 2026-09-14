import Link from "next/link";
import { FolderPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";

/**
 * MÀN "CHƯA CÓ JOB" dùng chung cho MỌI trang.
 *
 * Trước đây 19 trang cùng trả về đúng một dòng `<p>Chưa có project nào.</p>` — người mới
 * (hoặc người vừa bị gỡ khỏi job) mở app lên chỉ thấy một câu chữ xám trần giữa trang
 * trống, không biết mình thiếu gì hay phải làm gì, phải đi hỏi. Gom về đây để nói rõ
 * việc cần làm, và sửa một chỗ là cả 19 trang đổi theo.
 *
 * `coTheTao` = admin hệ thống (người duy nhất tạo được job) → cho thẳng nút tạo; còn lại
 * chỉ cần biết phải báo ai.
 */
export function NoProject({ coTheTao }: { coTheTao?: boolean }) {
  return (
    <EmptyState
      icon={FolderPlus}
      title="Chưa có job nào"
      description={
        coTheTao
          ? "Tạo job đầu tiên để bắt đầu nhận data, chia số và lên đơn."
          : "Tài khoản của bạn chưa được thêm vào job nào. Báo quản trị thêm bạn vào job để bắt đầu làm việc."
      }
      action={
        coTheTao ? (
          <Button asChild className="pointer-coarse:h-11">
            <Link href="/projects">Tạo job</Link>
          </Button>
        ) : undefined
      }
    />
  );
}
