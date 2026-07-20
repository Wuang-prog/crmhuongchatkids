import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { homePathForRole } from "@/lib/scope";

export default async function HomePage() {
  const user = await requireUser();
  redirect(homePathForRole(user.role));
}
