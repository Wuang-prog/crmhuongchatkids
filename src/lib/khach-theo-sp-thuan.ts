// ════════════════════════════════════════════════════════════════════════════
// KHÁCH ĐÃ MUA SẢN PHẨM — phần THUẦN (30/10/2026 — chủ: "đánh tên sản phẩm bất kì và hiện ra hết tất cả các
// khách hàng đã mua sản phẩm này"). Đọc bộ lọc từ URL + khớp tên SP không dấu. Test: khach-theo-sp-thuan.test.ts.
// Truy vấn ở lib/khach-theo-sp.ts; trang /khach-theo-san-pham; nhóm "Sản phẩm" ở /search.
// ════════════════════════════════════════════════════════════════════════════

/** Bỏ dấu + thường hoá để "men sysy" khớp "Men Sysy", "lotte hong" khớp "Lotte hồng". */
export function boDau(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Mọi từ của câu tìm đều có trong tên hoặc mã (không cần đúng thứ tự). */
export function khopSanPham(sp: { ten: string; ma: string | null }, q: string): boolean {
  const tu = boDau(q).split(" ").filter(Boolean);
  if (!tu.length) return false;
  const chu = `${boDau(sp.ten)} ${boDau(sp.ma ?? "")}`;
  return tu.every((t) => chu.includes(t));
}

export type XepKhach = "gan" | "nhieu" | "lau";
export type BoLocKhachSp = {
  /** Mã SP Nhanh đã chọn (mua BẤT KỲ mã nào trong số này). */
  sp: number[];
  /** "Chưa mua" — loại khách đã từng mua một trong các mã này. */
  tru: number[];
  /** Chỉ tính lần mua trong N ngày gần đây (null = mọi lúc). */
  ky: number | null;
  /** Lần mua gần nhất cách đây ít nhất N ngày — khách lâu chưa quay lại (null = không lọc). */
  lau: number | null;
  /** true = gồm đơn đang xử lý; mặc định chỉ đơn ĐÃ GIAO. */
  dangXuLy: boolean;
  xep: XepKhach;
};

const KY = [30, 90, 180, 365];
const LAU = [30, 45, 60, 90, 180];

function dsSo(v: string | undefined, toiDa = 20): number[] {
  return [...new Set(String(v ?? "").split(",").map((x) => Math.trunc(Number(x))).filter((x) => Number.isInteger(x) && x > 0))].slice(0, toiDa);
}

export function docBoLoc(sp: Record<string, string | undefined>): BoLocKhachSp {
  const ky = Number(sp.ky);
  const lau = Number(sp.lau);
  const chon = dsSo(sp.sp);
  return {
    sp: chon,
    tru: dsSo(sp.tru).filter((x) => !chon.includes(x)),
    ky: KY.includes(ky) ? ky : null,
    lau: LAU.includes(lau) ? lau : null,
    dangXuLy: sp.tt === "ca",
    xep: sp.xep === "nhieu" || sp.xep === "lau" ? sp.xep : "gan",
  };
}

/** Bộ lọc → query string (bỏ giá trị mặc định cho URL gọn). */
export function chuoiBoLoc(b: BoLocKhachSp, them: Record<string, string> = {}): string {
  const p = new URLSearchParams();
  if (b.sp.length) p.set("sp", b.sp.join(","));
  if (b.tru.length) p.set("tru", b.tru.join(","));
  if (b.ky) p.set("ky", String(b.ky));
  if (b.lau) p.set("lau", String(b.lau));
  if (b.dangXuLy) p.set("tt", "ca");
  if (b.xep !== "gan") p.set("xep", b.xep);
  for (const [k, v] of Object.entries(them)) {
    if (v) p.set(k, v);
    else p.delete(k);
  }
  return p.toString();
}

export const LUA_CHON_KY = KY;
export const LUA_CHON_LAU = LAU;
