// Màu định danh (project + avatar) — chọn 1 trong 8 token --id-* theo hash ổn định
// của seed (slug project / tên user). KHÔNG hex rải rác: chỉ trả về tên biến token.

const ID_COUNT = 8;

/** Hash chuỗi ổn định (djb2) → số không âm. */
function hashString(seed: string): number {
  let h = 5381;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 33) ^ seed.charCodeAt(i);
  }
  return Math.abs(h);
}

/** Tên biến token màu định danh cho 1 seed, vd "--id-3". */
export function identityVar(seed: string | number): string {
  const s = String(seed);
  return `--id-${(hashString(s) % ID_COUNT) + 1}`;
}

/** Bộ style tint-bg + chữ cùng màu (đạt AA như status badge). */
export function identityTintStyle(seed: string | number): React.CSSProperties {
  const v = identityVar(seed);
  return {
    color: `var(${v})`,
    backgroundColor: `color-mix(in oklab, var(${v}) 16%, var(--card))`,
  };
}

/** Chỉ màu nền đặc (dùng cho chấm tròn nhỏ). */
export function identitySolid(seed: string | number): string {
  return `var(${identityVar(seed)})`;
}
