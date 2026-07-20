"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { getProjectsForUser, PROJECT_COOKIE } from "@/lib/scope";

export async function selectProject(projectId: number) {
  const user = await requireUser();
  const list = await getProjectsForUser(user);
  if (!list.some((p) => p.id === projectId)) return;
  const cookieStore = await cookies();
  cookieStore.set(PROJECT_COOKIE, String(projectId), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
}
