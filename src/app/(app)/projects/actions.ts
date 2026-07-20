"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { requireUser } from "@/lib/auth";

type Result = { ok: true } | { ok: false; error: string };

export async function createProject(input: {
  name: string;
  slug: string;
}): Promise<Result> {
  const actor = await requireUser();
  if (actor.role !== "admin") {
    return { ok: false, error: "Chỉ admin được tạo project." };
  }
  const name = input.name.trim();
  const slug = input.slug.trim().toLowerCase();
  if (!name) return { ok: false, error: "Nhập tên project." };
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) {
    return { ok: false, error: "Slug 2-30 ký tự: a-z, 0-9, dấu gạch." };
  }
  const existing = await db.query.projects.findFirst({
    where: eq(projects.slug, slug),
  });
  if (existing) return { ok: false, error: "Slug đã tồn tại." };

  await db.insert(projects).values({
    name,
    slug,
    webhookSecret: randomBytes(24).toString("hex"),
  });
  revalidatePath("/projects");
  return { ok: true };
}
