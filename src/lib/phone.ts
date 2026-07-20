// Chuẩn hóa SĐT từ landing: bỏ khoảng trắng/ngăn cách, +84/84 → 0, giữ số 0 đầu
export function normalizePhone(raw: string): string {
  let p = raw.replace(/[\s.\-()]/g, "");
  if (p.startsWith("+84")) p = "0" + p.slice(3);
  else if (/^84\d{9,10}$/.test(p)) p = "0" + p.slice(2);
  return p;
}

export function isValidPhone(p: string): boolean {
  return /^\+?\d{8,15}$/.test(p);
}
