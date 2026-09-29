import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { taoExcel } from "@/lib/xuat-excel";

describe("xuất Excel", () => {
  it("30.000 dòng không phình bộ nhớ; tiêu đề đậm, cột tiền là số", async () => {
    const header = ["ID", "Tên khách", "SĐT", "Tổng đã mua", "Ghi chú"];
    const rows = Array.from({ length: 30_000 }, (_, i) => [
      i,
      `Khách hàng thứ ${i} Nguyễn Thị Hằng`,
      `09${String(i).padStart(8, "0")}`,
      String(i * 1000),
      "=HYPERLINK(\"x\")",
    ]);
    const truoc = process.memoryUsage().heapUsed;
    const t0 = Date.now();
    const buf = await taoExcel("Khach hang", header, rows);
    const tangMb = (process.memoryUsage().heapUsed - truoc) / 1e6;
    console.log(`30k dòng: ${buf.length} byte, ${Date.now() - t0}ms, heap +${tangMb.toFixed(0)}MB`);
    expect(buf.subarray(0, 2).toString()).toBe("PK");
    expect(tangMb).toBeLessThan(400);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    expect(ws.getRow(1).getCell(2).value).toBe("Tên khách");
    expect(ws.getRow(1).font?.bold).toBe(true);
    expect(ws.getRow(3).getCell(4).value).toBe(1000); // chuỗi số → số
    expect(ws.getRow(2).getCell(5).value).toBe("'=HYPERLINK(\"x\")"); // chống chèn công thức
    expect(ws.rowCount).toBe(30_001);
  }, 60_000);
});
