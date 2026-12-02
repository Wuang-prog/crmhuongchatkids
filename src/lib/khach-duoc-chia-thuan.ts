/**
 * KHÁCH ĐƯỢC CHIA — phần thuần (đọc tham số). Xem app/(app)/khach-duoc-chia/page.tsx.
 */
export const MOI_TRANG_CHIA = 50;
export const NGAY_LAU_CHUA_CHAM = 30;

export const LOC_CHIA = ["", "chua_cham", "lau", "hen"] as const;
export type LocChia = (typeof LOC_CHIA)[number];
export const XEP_CHIA = ["moi", "lau", "mua", "ten"] as const;
export type XepChia = (typeof XEP_CHIA)[number];

export type ThamSoChia = { q: string; loc: LocChia; xep: XepChia; thang: string; trang: number; nv: string };

export function docThamSoChia(sp: Record<string, string | undefined>): ThamSoChia {
  const l = sp.loc ?? "";
  const loc = (LOC_CHIA as readonly string[]).includes(l) ? (l as LocChia) : "";
  const xep = (XEP_CHIA as readonly string[]).includes(sp.xep ?? "") ? (sp.xep as XepChia) : "moi";
  const thang = /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.thang ?? "") ? (sp.thang as string) : "";
  const trang = Math.max(1, Math.min(10_000, Math.floor(Number(sp.trang) || 1)));
  const nv = sp.nv === "chua" || /^\d{1,9}$/.test(sp.nv ?? "") ? (sp.nv as string) : "";
  return { q: (sp.q ?? "").trim().slice(0, 60), loc, xep, thang, trang, nv };
}

/** Link giữ nguyên bộ lọc, đổi vài tham số; về trang 1 khi đổi lọc. */
export function linkChia(ts: ThamSoChia, doi: Partial<ThamSoChia>): string {
  const g = { ...ts, trang: 1, ...doi };
  const p = new URLSearchParams();
  if (g.q) p.set("q", g.q);
  if (g.loc) p.set("loc", g.loc);
  if (g.xep !== "moi") p.set("xep", g.xep);
  if (g.thang) p.set("thang", g.thang);
  if (g.nv) p.set("nv", g.nv);
  if (g.trang > 1) p.set("trang", String(g.trang));
  const s = p.toString();
  return `/khach-duoc-chia${s ? `?${s}` : ""}`;
}
