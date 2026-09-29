import "server-only";
import { PassThrough } from "node:stream";
import ExcelJS from "exceljs";

/**
 * XUẤT EXCEL (.xlsx) DÙNG CHUNG (29/09/2026 — chủ: "thêm chức năng tải file excel cho các
 * phần: đơn hàng, thông tin khách hàng, doanh thu…"). Trước đây mọi nút xuất ra CSV — mở
 * bằng Excel hay vỡ dấu tiếng Việt, số tiền thành chữ. Giờ ra .xlsx thật:
 *   · dòng tiêu đề in đậm, nền xanh nhạt, CỐ ĐỊNH khi cuộn, có bộ lọc sẵn;
 *   · cột tiền (tiêu đề có "tiền / giá trị / doanh thu / COD / thưởng / trung bình") là SỐ,
 *     định dạng 1.234.567 — cộng/lọc được trong Excel;
 *   · độ rộng cột tự theo nội dung (tối đa 60 ký tự).
 * `?csv=1` vẫn trả CSV như cũ cho ai cần.
 *
 * Chữ bắt đầu bằng = + - @ bị chèn dấu ' (chống chèn công thức — CSV injection).
 */
const LA_COT_TIEN = /tiền|giá trị|doanh thu|doanh số|cod|thưởng|trung bình|đã mua|tổng mua|đơn giá|chiết khấu|phí/i;

type O = string | number | boolean | Date | null | undefined;

function sach(v: O): string | number | Date | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number" || v instanceof Date) return v;
  if (typeof v === "boolean") return v ? "Có" : "Không";
  const s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function csvCell(v: O): string {
  const x = sach(v);
  if (x === null) return "";
  const s = x instanceof Date ? x.toISOString() : String(x);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function taoExcel(
  tenSheet: string,
  header: string[],
  rows: O[][],
): Promise<Buffer> {
  // GHI THEO LUỒNG (29/09/2026): bản thường giữ mọi ô trong bộ nhớ — 23k khách × 16 cột
  // làm app HẾT BỘ NHỚ và sập (đo 13:16). Luồng: mỗi dòng ghi xong là commit, giải phóng.
  const khuc: Buffer[] = [];
  const dich = new PassThrough();
  dich.on("data", (c: Buffer) => khuc.push(c));
  const xong = new Promise<void>((ok, loi) => {
    dich.on("end", () => ok());
    dich.on("error", loi);
  });
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({
    stream: dich,
    useStyles: true,
    useSharedStrings: false,
  });
  wb.creator = "HC CRM";
  const ws = wb.addWorksheet(tenSheet.slice(0, 31) || "Du lieu", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  const laTien = header.map((h) => LA_COT_TIEN.test(h));
  ws.columns = header.map((h, i) => {
    let dai = h.length;
    for (const r of rows.slice(0, 300)) {
      const v = r[i];
      const n = v == null ? 0 : laTien[i] && typeof v === "number" ? v.toLocaleString("vi-VN").length : String(v).length;
      if (n > dai) dai = n;
    }
    return {
      header: h,
      key: `c${i}`,
      width: Math.min(60, Math.max(8, dai + 2)),
      style: laTien[i] ? { numFmt: "#,##0" } : {},
    };
  });
  const dau = ws.getRow(1);
  dau.font = { bold: true };
  dau.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBEAFE" } };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: header.length } };
  dau.commit();
  for (const r of rows) {
    ws.addRow(
      header.map((_, i) => {
        const v = sach(r[i]);
        // Cột tiền mà ô là chuỗi số ("2480000") → đổi ra số để Excel cộng được.
        if (laTien[i] && typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v)) return Number(v);
        return v;
      }),
    ).commit();
  }
  ws.commit();
  await wb.commit();
  await xong;
  return Buffer.concat(khuc);
}

/**
 * Trả file cho trình duyệt tải: .xlsx mặc định, `csv=1` trên URL thì CSV (có BOM).
 * `tenFile` KHÔNG kèm đuôi.
 */
export async function phanHoiBang(opts: {
  req?: Request;
  tenFile: string;
  tenSheet?: string;
  header: string[];
  rows: O[][];
}): Promise<Response> {
  const csv = opts.req ? new URL(opts.req.url).searchParams.get("csv") === "1" : false;
  if (csv) {
    const noiDung =
      "﻿" +
      [opts.header.map((h) => csvCell(h)).join(","), ...opts.rows.map((r) => r.map(csvCell).join(","))].join(
        "\r\n",
      );
    return new Response(noiDung, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${opts.tenFile}.csv"`,
      },
    });
  }
  const buf = await taoExcel(opts.tenSheet ?? "Du lieu", opts.header, opts.rows);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${opts.tenFile}.xlsx"`,
    },
  });
}
