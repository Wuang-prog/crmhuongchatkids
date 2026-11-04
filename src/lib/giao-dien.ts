// ════════════════════════════════════════════════════════════════════════════
// GIAO DIỆN THEO TỪNG NGƯỜI (05/11/2026 — chủ: "mỗi cá nhân có thể tuỳ chọn 1 giao diện với màu sắc mong muốn,
// dựa vào chủ đề thiên nhiên: Bầu trời, Hoa anh đào..."). Hàm thuần, test độ tương phản ở giao-dien.test.ts.
// Chỉ đổi màu thương hiệu + nền. Màu MANG NGHĨA (trạng thái lead, đỏ huỷ, xanh lãi) giữ nguyên ở mọi giao diện —
// nhân viên nhận trạng thái bằng màu, đổi theo sở thích thì đọc nhầm.
// Lưu ở users.giao_dien; `null` = Mặc định (token gốc trong app/tokens.css).
// ════════════════════════════════════════════════════════════════════════════

type Mau = { l: number; c: number; h: number };
const mau = (l: number, c: number, h: number): Mau => ({ l, c, h });
const css = (m: Mau) => `oklch(${m.l} ${m.c} ${m.h})`;

export const GIAO_DIEN_MAC_DINH = "mac-dinh";

type DinhNghia = {
  id: string;
  ten: string;
  moTa: string;
  /** Sắc nền trang / viền / chữ phụ. */
  sacNen: number;
  primary: Mau;
  sidebar: Mau;
  /** Sắc phụ: vệt sáng góc trang + biểu đồ thứ hai. */
  sacPhu: number;
  /** Hoạ tiết SVG (đơn sắc, 64×64) rải rất nhạt trên nền. */
  hoaTiet: string;
};

const canhHoa = [0, 72, 144, 216, 288]
  .map((g) => `<ellipse cx='32' cy='17' rx='8' ry='13' transform='rotate(${g} 32 32)'/>`)
  .join("");
const tiaNang = [0, 45, 90, 135, 180, 225, 270, 315]
  .map((g) => `<rect x='30' y='4' width='4' height='11' rx='2' transform='rotate(${g} 32 32)'/>`)
  .join("");
const nuHoa = [14, 22, 30, 38]
  .map((y) => `<ellipse cx='26' cy='${y}' rx='4' ry='3.4'/><ellipse cx='38' cy='${y}' rx='4' ry='3.4'/>`)
  .join("");

const DS: DinhNghia[] = [
  {
    id: "bau-troi", ten: "Bầu trời", moTa: "Xanh trời trong, mây trắng nhẹ",
    sacNen: 222, primary: mau(0.53, 0.14, 240), sidebar: mau(0.25, 0.09, 245), sacPhu: 200,
    hoaTiet: "<path d='M18 46a10 10 0 0 1-1-20 14 14 0 0 1 27-3 11 11 0 0 1 3 23z'/>",
  },
  {
    id: "hoa-anh-dao", ten: "Hoa anh đào", moTa: "Hồng phấn dịu, cánh hoa rơi",
    sacNen: 350, primary: mau(0.56, 0.17, 358), sidebar: mau(0.23, 0.08, 350), sacPhu: 330,
    hoaTiet: canhHoa,
  },
  {
    id: "rung-xanh", ten: "Rừng xanh", moTa: "Xanh lá tươi, mát mắt cả ngày",
    sacNen: 150, primary: mau(0.49, 0.13, 152), sidebar: mau(0.22, 0.055, 158), sacPhu: 120,
    hoaTiet: "<path d='M10 54C10 28 28 12 54 10c0 26-16 42-40 42l-2 4z'/>",
  },
  {
    id: "dai-duong", ten: "Đại dương", moTa: "Xanh ngọc sâu, sóng biển êm",
    sacNen: 200, primary: mau(0.5, 0.1, 205), sidebar: mau(0.22, 0.06, 220), sacPhu: 175,
    hoaTiet: "<path d='M4 28c8-8 16-8 24 0s16 8 24 0 8-6 8-6v9c-8 8-16 8-24 0s-16-8-24 0-8 6-8 6z'/>",
  },
  {
    id: "hoang-hon", ten: "Hoàng hôn", moTa: "Cam san ấm áp cuối ngày",
    sacNen: 55, primary: mau(0.55, 0.17, 38), sidebar: mau(0.23, 0.07, 30), sacPhu: 80,
    hoaTiet: `<circle cx='32' cy='32' r='11'/>${tiaNang}`,
  },
  {
    id: "oai-huong", ten: "Oải hương", moTa: "Tím nhạt thư thái, cánh đồng hoa",
    sacNen: 295, primary: mau(0.52, 0.15, 295), sidebar: mau(0.23, 0.09, 295), sacPhu: 325,
    hoaTiet: `<rect x='31' y='12' width='2' height='46' rx='1'/>${nuHoa}`,
  },
  {
    id: "la-phong", ten: "Lá phong", moTa: "Vàng nâu mùa thu, trầm ấm",
    sacNen: 75, primary: mau(0.5, 0.12, 55), sidebar: mau(0.23, 0.05, 50), sacPhu: 95,
    hoaTiet: "<polygon points='32,6 38,20 50,14 46,28 58,30 46,38 50,50 36,46 33,58 31,58 28,46 14,50 18,38 6,30 18,28 14,14 26,20'/>",
  },
];

/** Bảng màu đầy đủ của một giao diện — cùng độ sáng với token gốc để mọi màn giữ nguyên độ dễ đọc. */
function bangMau(d: DinhNghia) {
  const h = d.sacNen;
  const s = d.sidebar;
  return {
    background: mau(0.972, 0.018, h),
    foreground: mau(0.16, 0.045, h),
    card: mau(0.995, 0.006, h),
    secondary: mau(0.955, 0.018, h),
    "secondary-foreground": mau(0.235, 0.032, h),
    muted: mau(0.932, 0.018, h),
    "muted-foreground": mau(0.39, 0.035, h),
    accent: mau(0.922, 0.052, h),
    "accent-foreground": mau(0.19, 0.038, h),
    border: mau(0.865, 0.024, h),
    input: mau(0.79, 0.022, h),
    primary: d.primary,
    "primary-foreground": mau(0.995, 0.002, h),
    "chart-1": mau(Math.min(d.primary.l, 0.52), d.primary.c, d.primary.h),
    "chart-2": mau(0.67, 0.15, d.sacPhu),
    sidebar: s,
    "sidebar-foreground": mau(0.965, 0.018, s.h),
    "sidebar-accent": mau(s.l + 0.1, s.c + 0.025, s.h),
    "sidebar-accent-foreground": mau(0.985, 0.006, s.h),
    "sidebar-border": mau(s.l + 0.17, s.c, s.h),
    "nen-tren": mau(0.99, 0.018, h),
    "nen-giua": mau(0.958, 0.024, h),
  } satisfies Record<string, Mau>;
}

export type GiaoDien = {
  id: string;
  ten: string;
  moTa: string;
  xemTruoc: { nen: string; sidebar: string; primary: string; the: string; vien: string };
  hoaTiet: string | null;
};

const urlHoaTiet = (svg: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>${svg}</svg>`)}")`;

export const DS_GIAO_DIEN: GiaoDien[] = [
  {
    id: GIAO_DIEN_MAC_DINH,
    ten: "Mặc định",
    moTa: "Xanh cobalt quen thuộc của phần mềm",
    xemTruoc: {
      nen: "oklch(0.972 0.018 238)",
      sidebar: "oklch(0.155 0.075 258)",
      primary: "oklch(0.55 0.215 258)",
      the: "oklch(0.995 0.006 238)",
      vien: "oklch(0.865 0.024 240)",
    },
    hoaTiet: null,
  },
  ...DS.map((d) => {
    const b = bangMau(d);
    return {
      id: d.id,
      ten: d.ten,
      moTa: d.moTa,
      xemTruoc: { nen: css(b.background), sidebar: css(b.sidebar), primary: css(b.primary), the: css(b.card), vien: css(b.border) },
      hoaTiet: urlHoaTiet(d.hoaTiet),
    };
  }),
];

export function laGiaoDien(v: unknown): v is string {
  return typeof v === "string" && DS_GIAO_DIEN.some((g) => g.id === v);
}

/** Giá trị gắn lên <html data-giao-dien>: null = Mặc định (không gắn). Giá trị lạ cũng coi là Mặc định. */
export function giaoDienHtml(v: string | null | undefined): string | null {
  return laGiaoDien(v) && v !== GIAO_DIEN_MAC_DINH ? v : null;
}

/** Toàn bộ CSS các giao diện — phát một lần ở layout ứng dụng. */
export function cssGiaoDien(): string {
  return DS.map((d) => {
    const dong = Object.entries(bangMau(d)).map(([k, m]) => `--${k}:${css(m)};`);
    dong.push(`--brand-glow:oklch(0.42 0.16 ${d.sacPhu} / 0.34);`);
    dong.push(`--hoa-tiet:${urlHoaTiet(d.hoaTiet)};`);
    return `:root[data-giao-dien="${d.id}"]{${dong.join("")}}`;
  }).join("\n");
}

/** Cho test: các cặp chữ / nền phải đọc được. */
export function capTuongPhan(id: string): { ten: string; chu: Mau; nen: Mau }[] {
  const d = DS.find((x) => x.id === id);
  if (!d) return [];
  const b = bangMau(d);
  return [
    { ten: "chữ / nền", chu: b.foreground, nen: b.background },
    { ten: "chữ phụ / nền", chu: b["muted-foreground"], nen: b.background },
    { ten: "chữ phụ / ô muted", chu: b["muted-foreground"], nen: b.muted },
    { ten: "chữ / accent", chu: b["accent-foreground"], nen: b.accent },
    { ten: "nút chính", chu: b["primary-foreground"], nen: b.primary },
    { ten: "link chính / thẻ", chu: b.primary, nen: b.card },
    { ten: "chữ sidebar", chu: b["sidebar-foreground"], nen: b.sidebar },
    { ten: "mục đang chọn sidebar", chu: b["sidebar-accent-foreground"], nen: b["sidebar-accent"] },
  ];
}

export const ID_GIAO_DIEN_THIEN_NHIEN = DS.map((d) => d.id);
