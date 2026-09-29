import type { MauHangTv } from "@/lib/hang-thanh-vien";

/**
 * MÀU NỀN THEO HẠNG THÀNH VIÊN (30/09/2026 — chủ: "hình nền màu sắc phù hợp với từng phân
 * hạng"). Viết nguyên chuỗi class để Tailwind quét được — đừng ghép chuỗi động.
 *  · nhan : nhãn nhỏ trên thẻ khách (nền chuyển sắc như thẻ thành viên)
 *  · chip : chip lọc đang chọn
 *  · the  : nền thẻ khách trong danh sách (nhạt, viền trái đậm)
 */
export const MAU_TV: Record<MauHangTv, { ten: string; nhan: string; chip: string; the: string }> = {
  silver: {
    ten: "Bạc",
    nhan: "bg-gradient-to-r from-slate-300 via-slate-100 to-slate-300 text-slate-800 ring-slate-400/70",
    chip: "border-slate-400 bg-gradient-to-r from-slate-500 via-slate-400 to-slate-500 text-white",
    the: "border-l-4 border-l-slate-400 bg-gradient-to-br from-slate-100/80 via-card to-card dark:from-slate-800/40",
  },
  gold: {
    ten: "Vàng",
    nhan: "bg-gradient-to-r from-amber-300 via-yellow-100 to-amber-300 text-amber-900 ring-amber-500/70",
    chip: "border-amber-500 bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-amber-950",
    the: "border-l-4 border-l-amber-400 bg-gradient-to-br from-amber-50 via-card to-card dark:from-amber-900/30",
  },
  diamond: {
    ten: "Xanh kim cương",
    nhan: "bg-gradient-to-r from-sky-300 via-cyan-100 to-blue-300 text-sky-900 ring-sky-500/70",
    chip: "border-sky-500 bg-gradient-to-r from-sky-500 via-cyan-400 to-blue-500 text-white",
    the: "border-l-4 border-l-sky-500 bg-gradient-to-br from-sky-50 via-card to-card dark:from-sky-900/30",
  },
  platinum: {
    ten: "Bạch kim (tím đen)",
    nhan: "bg-gradient-to-r from-slate-900 via-violet-700 to-slate-900 text-violet-50 ring-violet-400/70",
    chip: "border-violet-700 bg-gradient-to-r from-slate-900 via-violet-700 to-slate-900 text-white",
    the: "border-l-4 border-l-violet-600 bg-gradient-to-br from-violet-100 via-card to-card dark:from-violet-900/40",
  },
  ruby: {
    ten: "Đỏ ruby",
    nhan: "bg-gradient-to-r from-rose-400 via-rose-100 to-rose-400 text-rose-900 ring-rose-500/70",
    chip: "border-rose-600 bg-gradient-to-r from-rose-600 via-rose-500 to-rose-600 text-white",
    the: "border-l-4 border-l-rose-500 bg-gradient-to-br from-rose-50 via-card to-card dark:from-rose-900/30",
  },
  emerald: {
    ten: "Xanh ngọc lục bảo",
    nhan: "bg-gradient-to-r from-emerald-300 via-emerald-100 to-emerald-300 text-emerald-900 ring-emerald-500/70",
    chip: "border-emerald-600 bg-gradient-to-r from-emerald-600 via-emerald-500 to-emerald-600 text-white",
    the: "border-l-4 border-l-emerald-500 bg-gradient-to-br from-emerald-50 via-card to-card dark:from-emerald-900/30",
  },
  bronze: {
    ten: "Đồng",
    nhan: "bg-gradient-to-r from-orange-300 via-orange-100 to-orange-300 text-orange-900 ring-orange-500/70",
    chip: "border-orange-600 bg-gradient-to-r from-orange-600 via-orange-500 to-orange-600 text-white",
    the: "border-l-4 border-l-orange-500 bg-gradient-to-br from-orange-50 via-card to-card dark:from-orange-900/30",
  },
};
