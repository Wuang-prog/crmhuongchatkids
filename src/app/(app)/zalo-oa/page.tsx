import { TrangHopThu } from "../hop-thu/trang-hop-thu";

export const metadata = { title: "Zalo OA · Hương Chất Kids - CRM" };

// MỤC ZALO OA RIÊNG (02/12/2026 — chủ: "đưa hội thoại Zalo OA thành 1 tab riêng, không ở trong hộp thư; admin set
// quyền cho ai có thể xem"). Cùng giao diện hộp thư, chỉ hội thoại kênh zalo_oa; quyền ở lib/quyen-zalo-oa.ts.
export default function ZaloOAPage(props: { searchParams: Parameters<typeof TrangHopThu>[0]["searchParams"] }) {
  return <TrangHopThu che="zalo" searchParams={props.searchParams} />;
}
