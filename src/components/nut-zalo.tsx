import { isValidVnPhone } from "@/lib/lead-quality";
import { cn } from "@/lib/utils";

/**
 * NÚT NHẮN ZALO (clone từ CRM Phạm Mộc Trang 05/10/2026, khối D0 ở Việc cần làm hôm nay):
 * mở zalo.me/<SĐT> — app Zalo trên điện thoại / Zalo PC — để kết bạn & nhắn khách.
 * HC chưa có Hộp thư Zalo nên bỏ nhánh mở hội thoại Zalo trong CRM của bản gốc.
 */
export function NutZalo({ phone, className }: { phone: string; className?: string }) {
  if (!isValidVnPhone(phone)) return null;
  return (
    <a
      href={`https://zalo.me/${phone.replace(/\D/g, "")}`}
      target="_blank"
      rel="noreferrer"
      title={`Nhắn Zalo ${phone} (mở app Zalo)`}
      aria-label={`Nhắn Zalo cho ${phone}`}
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-sky-500/30 bg-sky-500/10 text-[11px] font-bold tracking-tight text-sky-700 transition-colors hover:bg-sky-500/15 pointer-coarse:size-12",
        className,
      )}
    >
      Zalo
    </a>
  );
}
