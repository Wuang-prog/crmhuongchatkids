"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { db } from "@/db";
import { adminAudit, nhanhProducts } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getProjectsForUser } from "@/lib/scope";
import { cuaHangCuaJob, jobCungCuaHang } from "@/lib/kho";
import { layMocKho, soLieuKhoCrm, themNhapLo } from "@/lib/kho-crm";
import { docBangNhapKho, type DongFile, type SpDanhMuc } from "@/lib/kho-nhap-file";
import { ghiTonDau } from "@/lib/kho-nhap-dau";
import { loiNgayKho } from "@/lib/kho-nhap-dau-thuan";
import { vnDateString } from "@/lib/format";

// ════════════════════════════════════════════════════════════════════════════
// NHẬP KHO BẰNG FILE EXCEL (19/10/2026 — chủ: "cho phép nhập kho tồn bằng file excel"). Admin / QL /
// kho. Hai bước: XEM TRƯỚC (đọc file, khớp mã, báo lỗi từng dòng — chưa ghi gì) → XÁC NHẬN (máy
// chủ khớp & tính lại, ghi một lô vào kho_nhap). Hai cách:
//   · "cong" — cộng thêm số trong file (lô hàng về);
//   · "dat"  — đặt tồn BẰNG số trong file (kiểm kho): ghi phần chênh = số file − tồn CRM hiện tại.
// Phần chênh âm (giảm tồn) chỉ admin. Không ghi gì sang Nhanh. admin_audit ghi tên file + số dòng.
// ════════════════════════════════════════════════════════════════════════════

export type CheDoNhap = "cong" | "dat" | "ton_dau";
export type DongXemTruoc = DongFile & { tonHienTai: number; ghi: number };
type KetQuaXem = { ok: true; dong: DongXemTruoc[]; tenFile: string } | { ok: false; loi: string };

const TOI_DA_BYTE = 2 * 1024 * 1024;

async function quyen(projectId: number) {
  const u = await requireUser();
  if (!["admin", "ql", "kho"].includes(u.role)) return null;
  if (!(await getProjectsForUser(u)).some((p) => p.id === Number(projectId))) return null;
  const ch = await cuaHangCuaJob(Number(projectId));
  return ch ? { u, ch } : null;
}

/** Giá trị ô exceljs → chữ/số thường (công thức lấy kết quả, chữ định dạng nối lại). */
function oThuong(v: ExcelJS.CellValue): unknown {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if ("result" in v) return (v as { result?: unknown }).result ?? "";
    if ("richText" in v) return (v as { richText: { text: string }[] }).richText.map((t) => t.text).join("");
    if ("text" in v) return (v as { text: string }).text;
    return "";
  }
  return v;
}

async function docFile(file: File): Promise<unknown[][]> {
  const buf = Buffer.from(await file.arrayBuffer());
  if (/\.csv$/i.test(file.name)) {
    const kq = Papa.parse<string[]>(buf.toString("utf8").replace(/^﻿/, ""), { skipEmptyLines: false });
    return kq.data;
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const bang: unknown[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, so) => {
    const r: unknown[] = [];
    row.eachCell({ includeEmpty: true }, (c, cot) => {
      r[cot - 1] = oThuong(c.value);
    });
    bang[so - 1] = r;
  });
  return Array.from(bang, (r) => r ?? []);
}

async function danhMuc(khoa: string): Promise<SpDanhMuc[]> {
  const rows = await db
    .select({ nhanhId: nhanhProducts.nhanhId, ma: nhanhProducts.code, ten: nhanhProducts.name })
    .from(nhanhProducts)
    .where(and(eq(nhanhProducts.businessId, khoa), eq(nhanhProducts.active, true)));
  return rows;
}

/** Tính số ghi vào sổ cho từng dòng hợp lệ theo cách nhập; gắn lỗi quyền giảm tồn. */
async function tinhGhi(
  khoa: string,
  mocLuc: string,
  jobIds: number[],
  dong: DongFile[],
  cheDo: CheDoNhap,
  laAdmin: boolean,
): Promise<DongXemTruoc[]> {
  const crm = await soLieuKhoCrm(khoa, jobIds, mocLuc);
  return dong.map((d) => {
    const x = d.nhanhId ? crm.get(String(d.nhanhId)) : undefined;
    const tonHienTai = x ? x.nhap - x.daGiao : 0;
    if (d.loi || d.sl == null) return { ...d, tonHienTai, ghi: 0 };
    const ghi = cheDo === "dat" ? d.sl - tonHienTai : d.sl;
    let loi: string | null = null;
    if (cheDo === "ton_dau") return { ...d, tonHienTai, ghi: d.sl < 0 ? 0 : d.sl, loi: d.sl < 0 ? "Tồn đầu không được âm" : null };
    if (cheDo === "cong" && d.sl <= 0) loi = "Cộng thêm phải là số dương";
    else if (ghi < 0 && !laAdmin) loi = "Giảm tồn — chỉ admin được làm";
    return { ...d, tonHienTai, ghi: loi ? 0 : ghi, loi };
  });
}

export async function xemTruocNhapFile(fd: FormData): Promise<KetQuaXem> {
  const projectId = Number(fd.get("projectId"));
  const cheDoGui = fd.get("cheDo");
  const cheDo: CheDoNhap = cheDoGui === "dat" || cheDoGui === "ton_dau" ? cheDoGui : "cong";
  const file = fd.get("file");
  const q = await quyen(projectId);
  if (!q) return { ok: false, loi: "Bạn không có quyền nhập kho job này." };
  const moc = await layMocKho(q.ch.khoa);
  if (!moc) return { ok: false, loi: "Cửa hàng chưa reset tồn kho — admin bấm “Reset tồn về 0” trước." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, loi: "Chọn file Excel (.xlsx) hoặc .csv." };
  if (file.size > TOI_DA_BYTE) return { ok: false, loi: "File quá lớn (tối đa 2 MB)." };
  if (!/\.(xlsx|csv)$/i.test(file.name)) return { ok: false, loi: "Chỉ nhận file .xlsx hoặc .csv (file .xls cũ: mở bằng Excel rồi Lưu thành .xlsx)." };
  let bang: unknown[][];
  try {
    bang = await docFile(file);
  } catch {
    return { ok: false, loi: "Không đọc được file — kiểm tra lại có đúng file Excel không." };
  }
  const kq = docBangNhapKho(bang, await danhMuc(q.ch.khoa));
  if (kq.loiChung) return { ok: false, loi: kq.loiChung };
  if (kq.dong.length > 2000) return { ok: false, loi: "Tối đa 2.000 dòng một lần." };
  const dong = await tinhGhi(q.ch.khoa, moc.mocLuc, await jobCungCuaHang(q.ch.khoa), kq.dong, cheDo, q.u.role === "admin");
  return { ok: true, dong, tenFile: file.name };
}

export async function xacNhanNhapFile(input: {
  projectId: number;
  cheDo: CheDoNhap;
  /** Chỉ dùng khi cheDo = ton_dau. */
  ngay?: string;
  tenFile: string;
  dong: { dong: number; nhanhId: number; sl: number; ghiChu: string; giaTri?: number | null }[];
}): Promise<{ ok: true; soDong: number } | { ok: false; loi: string }> {
  const q = await quyen(input.projectId);
  if (!q) return { ok: false, loi: "Bạn không có quyền nhập kho job này." };
  const moc = await layMocKho(q.ch.khoa);
  if (!moc) return { ok: false, loi: "Cửa hàng chưa reset tồn kho." };
  const cheDo: CheDoNhap = input.cheDo === "dat" || input.cheDo === "ton_dau" ? input.cheDo : "cong";
  // Khớp lại với danh mục ở máy chủ — không tin dữ liệu trình duyệt gửi lên.
  const dm = new Map((await danhMuc(q.ch.khoa)).map((s) => [s.nhanhId, s]));
  const dong: DongFile[] = (input.dong ?? []).slice(0, 2000).map((d) => {
    const sp = dm.get(Number(d.nhanhId));
    const sl = Math.trunc(Number(d.sl));
    return {
      dong: Number(d.dong) || 0,
      ma: sp?.ma ?? "",
      ten: sp?.ten ?? "",
      sl: Number.isFinite(sl) ? sl : null,
      ghiChu: String(d.ghiChu ?? "").slice(0, 300),
      giaTri: d.giaTri == null || !Number.isFinite(Number(d.giaTri)) || Number(d.giaTri) < 0 || Number(d.giaTri) > 100_000_000_000 ? null : Math.round(Number(d.giaTri)),
      nhanhId: sp ? sp.nhanhId : null,
      tenSp: sp?.ten ?? null,
      loi: !sp ? "Mã không còn trong danh mục" : !Number.isFinite(sl) || Math.abs(sl) > 100_000 ? "Số lượng không hợp lệ" : null,
    };
  });
  const tinh = await tinhGhi(q.ch.khoa, moc.mocLuc, await jobCungCuaHang(q.ch.khoa), dong, cheDo, q.u.role === "admin");
  if (cheDo === "ton_dau") {
    const ngay = String(input.ngay ?? "");
    const loiNgay = loiNgayKho(ngay, vnDateString(new Date(moc.mocLuc)), vnDateString());
    if (loiNgay) return { ok: false, loi: loiNgay };
    const hop = tinh.filter((d) => !d.loi && d.nhanhId && d.sl != null);
    if (!hop.length) return { ok: false, loi: "Không có dòng hợp lệ." };
    const tepTen = String(input.tenFile ?? "").slice(0, 120);
    const soDong = await ghiTonDau(q.ch.khoa, hop.map((d) => ({ pid: d.nhanhId!, ngay, sl: d.sl!, giaTri: q.u.role === "admin" ? d.giaTri : null, ghiChu: `Từ file ${tepTen}${d.ghiChu ? ` — ${d.ghiChu}` : ""}` })), q.u.id);
    await db.insert(adminAudit).values({
      actorUserId: q.u.id,
      action: "ton_dau_file",
      targetType: "project",
      targetId: Number(input.projectId),
      detail: { cuaHang: q.ch.khoa || "chung", tenFile: tepTen, ngay, soDong },
    });
    revalidatePath("/kho");
    return { ok: true, soDong };
  }
  const ghi = tinh.filter((d) => !d.loi && d.ghi !== 0 && d.nhanhId);
  if (!ghi.length) return { ok: false, loi: "Không có dòng nào cần ghi (đã đúng tồn hoặc đều lỗi)." };
  const tenFile = String(input.tenFile ?? "").slice(0, 120);
  const lo = `${Date.now()}-${q.u.id}`;
  const nhan = cheDo === "dat" ? "Kiểm kho (đặt tồn) từ file" : "Nhập kho từ file";
  const soDong = await themNhapLo(
    q.ch.khoa,
    ghi.map((d) => ({
      pid: d.nhanhId!,
      sl: d.ghi,
      ghiChu: `${nhan} ${tenFile}${cheDo === "dat" ? ` · đặt ${d.sl} (trước ${d.tonHienTai})` : ""}${d.ghiChu ? ` — ${d.ghiChu}` : ""}`.slice(0, 300),
    })),
    q.u.id,
    lo,
  );
  await db.insert(adminAudit).values({
    actorUserId: q.u.id,
    action: "nhap_kho_file",
    targetType: "project",
    targetId: Number(input.projectId),
    detail: {
      cuaHang: q.ch.khoa || "chung",
      cheDo,
      tenFile,
      lo,
      soDong,
      tongCong: ghi.filter((d) => d.ghi > 0).reduce((t, d) => t + d.ghi, 0),
      tongGiam: ghi.filter((d) => d.ghi < 0).reduce((t, d) => t + d.ghi, 0),
    },
  });
  revalidatePath("/kho");
  return { ok: true, soDong };
}
