import {
  ArrowRightLeft,
  HeartHandshake,
  MessageSquare,
  PenLine,
  Phone,
  Plus,
  Truck,
  Undo2,
  UserRoundPlus,
  type LucideIcon,
  Repeat2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { identityTintStyle } from "@/lib/identity-colors";
// Dịch nội dung máy ghi ("moi → chot", "note: …", ISO UTC) sang câu người đọc — dùng
// chung với card danh sách, xem src/lib/nhat-ky-doc.ts.
import { dichNoiDungNhatKy } from "@/lib/nhat-ky-doc";

const TYPE_META: Record<string, { label: string; Icon: LucideIcon }> = {
  tao: { label: "Tạo", Icon: Plus },
  chia: { label: "Chia", Icon: UserRoundPlus },
  goi: { label: "Gọi", Icon: Phone },
  doi_trang_thai: { label: "Đổi trạng thái", Icon: ArrowRightLeft },
  note: { label: "Ghi chú", Icon: MessageSquare },
  thu_hoi: { label: "Thu hồi", Icon: Undo2 },
  giao_resale: { label: "Giao resale", Icon: HeartHandshake },
  cham_soc: { label: "Chăm sóc", Icon: PenLine },
  len_don: { label: "Lên đơn", Icon: Truck },
  // 03/09/2026 — thiếu nhãn này nên 15 đơn TÁI MUA trong nhật ký bị rơi về nhánh mặc
  // định, hiện thành "Ghi chú" kèm icon bong bóng chat: resale lướt nhật ký đếm số lần
  // khách mua lại thì không phân biệt nổi đâu là đơn, đâu là lời ghi tay.
  tai_mua: { label: "Tái mua", Icon: Repeat2 },
};

export function Timeline({
  items,
}: {
  items: {
    id: number;
    type: string;
    content: string | null;
    userName: string;
    createdAt: string;
  }[];
}) {
  const danhSach = (
    <ol className="space-y-0">
      {items.map((a, i) => {
        const meta = TYPE_META[a.type] ?? TYPE_META.note;
        const isSystem = a.userName === "Hệ thống";
        const noiDung = dichNoiDungNhatKy(a.type, a.content);
        return (
          <li key={a.id} className="relative flex gap-3 pb-3">
            {i < items.length - 1 && (
              <span
                className="bg-border absolute top-6 left-[11px] h-full w-px"
                aria-hidden
              />
            )}
            <span
              className={
                "z-10 flex size-6 shrink-0 items-center justify-center rounded-full" +
                (isSystem ? " bg-muted text-muted-foreground" : "")
              }
              style={isSystem ? undefined : identityTintStyle(a.userName)}
            >
              <meta.Icon className="size-3" aria-hidden />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <p className="text-sm">
                <span className="font-medium">{a.userName}</span>{" "}
                <span className="text-muted-foreground">· {meta.label}</span>
              </p>
              {noiDung && (
                <p className="text-muted-foreground mt-0.5 text-sm break-words">
                  {noiDung}
                </p>
              )}
              <p className="text-muted-foreground/70 mt-0.5 text-xs">
                {formatDateTime(a.createdAt)}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
  return (
    <>
      {/* ĐIỆN THOẠI (soi 390px, 14/09/2026): nhật ký nằm TRÊN khối Xử lý lead trong
          bố cục 1 cột — lead gọi lần 5 có 20 dòng nhật ký là sale cuộn hết màn mới tới
          nút Gọi. Gấp lại thành một dòng "Nhật ký (N)", bấm mở khi cần. Desktop 2 cột
          không có vấn đề này nên giữ thẻ mở như cũ. Hai bản cùng render, chỉ một hiện. */}
      <details className="bg-card text-card-foreground rounded-xl border shadow-sm lg:hidden">
        <summary className="font-heading cursor-pointer px-4 py-3 text-sm font-semibold select-none">
          Nhật ký ({items.length})
        </summary>
        <div className="px-4 pb-4">{danhSach}</div>
      </details>
      <Card className="hidden lg:block">
        <CardHeader>
          <CardTitle className="font-heading text-sm">
            Nhật ký ({items.length})
          </CardTitle>
        </CardHeader>
        <CardContent>{danhSach}</CardContent>
      </Card>
    </>
  );
}
