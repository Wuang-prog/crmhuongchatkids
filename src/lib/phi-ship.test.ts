import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * PHÍ SHIP BÁO KHÁCH — test soi chính mã nguồn, không chép lại logic.
 *
 * Vì sao phải khoá bằng test: 26/08/2026, đơn 835270543 của khách Vũ Mộng Huyền ghi
 * COD 1.016.000 trong CRM nhưng Nhanh chỉ thu 986.000 — hụt đúng 30.000 phí ship.
 * Nhanh **bỏ qua im lặng** `customerShipFee` khi đơn không kèm khối `carrier`, mà
 * không kèm khối đó lại là đường DUY NHẤT đi được với hãng ngoài.
 *
 * Không có lỗi, không có cảnh báo. Mỗi đơn hụt đúng số phí ship. Đây là loại lỗi chỉ
 * lộ ra khi có người ngồi đối chiếu từng đơn — nên phải có test giữ.
 */

const NHANH = readFileSync("src/lib/nhanh.ts", "utf8");
const SHIP = readFileSync("src/app/(app)/lead/[id]/ship-actions.ts", "utf8");
const ORDER = readFileSync("src/lib/nhanh-order.ts", "utf8");

describe("đặt phí ship báo khách sau khi tạo đơn", () => {
  it("có hàm riêng để set phí ship", () => {
    expect(NHANH).toContain("export async function datPhiShipBaoKhach");
  });

  it("gọi /order/edit với id ở info.id — ba kiểu kia đều bị từ chối", () => {
    // Đã dò thật: `id`, `orderId`, `ids` đều trả "Bạn chưa truyền id đơn hàng";
    // chỉ `info.id` trả code 1.
    const i = NHANH.indexOf("datPhiShipBaoKhach");
    const than = NHANH.slice(i, i + 1400);
    expect(than).toContain('"/order/edit"');
    expect(than).toContain("info: { id }");
    expect(than).toContain("customerShipFee: phiShip");
  });

  it("phí ship bằng 0 thì không gọi API vô ích", () => {
    const i = NHANH.indexOf("datPhiShipBaoKhach");
    expect(NHANH.slice(i, i + 600)).toContain("if (!(phiShip > 0)) return { ok: true }");
  });

  it("luồng lên đơn PHẢI gọi hàm này khi có phí ship", () => {
    expect(SHIP).toContain("datPhiShipBaoKhach");
    expect(SHIP).toContain("(input.shipFee ?? 0) > 0");
  });

  it("không set được thì phải LA TO trong log, không nuốt lỗi", () => {
    // Nuốt lỗi ở đây = khách bị thu thiếu mà không ai biết.
    // lastIndexOf: chỗ GỌI, không phải dòng import ở đầu file.
    const i = SHIP.lastIndexOf("datPhiShipBaoKhach");
    const than = SHIP.slice(i - 900, i + 900);
    expect(than).toContain("console.error");
    expect(than).toMatch(/thu THIEU|thu thiếu/);
  });

  it("đơn thử (mock) thì không gọi API thật", () => {
    const i = SHIP.lastIndexOf("datPhiShipBaoKhach");
    expect(SHIP.slice(i - 900, i)).toContain("!shipResult.isMock");
  });
});

describe("khối carrier — vì sao phải set phí ship riêng", () => {
  it("hãng ngoài KHÔNG gửi khối carrier (Nhanh từ chối accountId/serviceCode)", () => {
    expect(ORDER).toContain("KHÔNG GỬI KHỐI `carrier` KHI ĐI HÃNG NGOÀI");
  });

  it("Tự vận chuyển (12) vẫn giữ khối carrier như cũ", () => {
    expect(ORDER).toContain("input.carrierId === 12");
  });
});
