import { TrangHopThu } from "./trang-hop-thu";

export const metadata = { title: "Hộp thư · Hương Chất Kids - CRM" };

// HỘP THƯ PAGE (Facebook / Instagram / Pancake). Zalo OA có mục riêng /zalo-oa (02/12/2026) — cùng giao diện
// `TrangHopThu`, khác kênh và quyền vào.
export default function InboxPage(props: { searchParams: Parameters<typeof TrangHopThu>[0]["searchParams"] }) {
  return <TrangHopThu che="page" searchParams={props.searchParams} />;
}
