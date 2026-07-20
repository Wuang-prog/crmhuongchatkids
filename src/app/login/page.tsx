import { LoginForm } from "./login-form";

// Server wrapper: đọc ?next= (deep-link) rồi truyền xuống form. Việc VALIDATE
// relative-only nằm ở server action login() (safeNext) — đây chỉ chuyển tiếp.
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  return <LoginForm next={next} />;
}
