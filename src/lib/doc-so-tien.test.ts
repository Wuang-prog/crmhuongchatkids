import { describe, expect, it } from "vitest";
import { docSoTien } from "./doc-so-tien";

describe("docSoTien", () => {
  it("số thuần và ngăn nghìn kiểu VN", () => {
    expect(docSoTien("900000000")).toBe(900_000_000);
    expect(docSoTien("900.000.000")).toBe(900_000_000);
    expect(docSoTien(" 900.000.000 đ ")).toBe(900_000_000);
  });
  it("đơn vị tr / tỷ / k, thập phân bằng phẩy hoặc chấm", () => {
    expect(docSoTien("900tr")).toBe(900_000_000);
    expect(docSoTien("900 triệu")).toBe(900_000_000);
    expect(docSoTien("0,9 tỷ")).toBe(900_000_000);
    expect(docSoTien("1.2 tỷ")).toBe(1_200_000_000);
    expect(docSoTien("1,25tỷ")).toBe(1_250_000_000);
    expect(docSoTien("500k")).toBe(500_000);
  });
  it("chuỗi hỏng → null", () => {
    expect(docSoTien("")).toBeNull();
    expect(docSoTien("abc")).toBeNull();
    expect(docSoTien("1.2.3")).toBeNull();
    expect(docSoTien("-5tr")).toBeNull();
  });
});
