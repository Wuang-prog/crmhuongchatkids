import { redirect } from "next/navigation";

// Deep-link ngắn cho tin Zalo: /l/{leadId} → /lead/{leadId}.
// Chưa đăng nhập: proxy đá về /login?next=/l/{leadId}, login xong quay lại đây.
export default async function LeadShortLink({
  params,
}: {
  params: Promise<{ leadId: string }>;
}) {
  const { leadId } = await params;
  const id = Number(leadId);
  redirect(Number.isInteger(id) && id > 0 ? `/lead/${id}` : "/");
}
