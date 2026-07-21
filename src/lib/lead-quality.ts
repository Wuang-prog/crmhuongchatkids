// Chất lượng dữ liệu lead — CHỈ cảnh báo, không tự sửa, không chặn.

/** SĐT VN hợp lệ: 10 số, bắt đầu 0 + đầu số 3/5/7/8/9 (di động sau quy hoạch). */
export function isValidVnPhone(raw: string | null | undefined): boolean {
  const d = (raw || "").replace(/\D/g, "");
  return /^0(3|5|7|8|9)\d{8}$/.test(d);
}

function normName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Khoảng cách Levenshtein (bounded) — cho chuỗi số ngắn nên rẻ. */
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99; // lệch độ dài > 2 → chắc chắn không phải typo
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[n];
}

const WINDOW_MS = 30 * 60 * 1000; // 30 phút

export type DupSuspect = { id: number; phone: string };

/**
 * Tìm lead NGHI TRÙNG trong 1 lô: cùng tên (chuẩn hóa) + SĐT lệch 1-2 ký tự + tạo
 * cách nhau ≤ 30 phút. Trả Map<leadId, {lead kia}>. Chỉ so trong lô truyền vào.
 */
export function findDuplicateSuspects(
  leads: { id: number; name: string; phone: string; createdAt: string }[],
): Map<number, DupSuspect> {
  const out = new Map<number, DupSuspect>();
  const byName = new Map<string, typeof leads>();
  for (const l of leads) {
    const key = normName(l.name);
    if (!key) continue;
    const g = byName.get(key);
    if (g) g.push(l);
    else byName.set(key, [l]);
  }
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        const pa = a.phone.replace(/\D/g, "");
        const pb = b.phone.replace(/\D/g, "");
        if (pa === pb) continue; // trùng hệt = đã dedupe ở webhook, không phải typo
        const dist = levenshtein(pa, pb);
        if (dist < 1 || dist > 2) continue;
        const dt = Math.abs(
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        );
        if (dt > WINDOW_MS) continue;
        if (!out.has(a.id)) out.set(a.id, { id: b.id, phone: b.phone });
        if (!out.has(b.id)) out.set(b.id, { id: a.id, phone: a.phone });
      }
    }
  }
  return out;
}
