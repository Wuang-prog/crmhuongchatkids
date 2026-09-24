import { describe, expect, it, vi } from "vitest";

// server-only chặn import ở môi trường test → khử như các lib khác trong dự án.
vi.mock("server-only", () => ({}));

const { dangLocCham, docLocCham, qsLocCham } = await import("./loc-cham-soc");

describe("docLocCham", () => {
  it("đọc đủ 4 thứ chị QL cần lọc", () => {
    const l = docLocCham({
      cdf: "2026-09-01", // lịch sử chia số
      cct: "2026-09-20", // lịch sử chăm sóc (chăm gần nhất đến ngày)
      cnf: "2026-09-10", // ghi chú gần nhất
      chf: "2026-09-25", // lịch chăm sóc (hẹn chăm)
    });
    expect(l.chiaTu?.toISOString()).toBe("2026-08-31T17:00:00.000Z"); // 00:00 giờ VN
    expect(l.chamDen?.toISOString()).toBe("2026-09-20T16:59:59.999Z"); // 23:59:59 VN
    expect(l.ghiChuTu).not.toBeNull();
    expect(l.henTu).not.toBeNull();
    expect(dangLocCham(l)).toBe(true);
  });

  it("không có tham số thì coi như không lọc", () => {
    const l = docLocCham({});
    expect(dangLocCham(l)).toBe(false);
    expect(l.q).toBe("");
    expect(l.thang).toBe("");
    expect(l.henQuaHan).toBe(false);
  });

  it("tháng sai định dạng thì bỏ qua, không làm vỡ truy vấn", () => {
    expect(docLocCham({ cmon: "2026-9" }).thang).toBe("");
    expect(docLocCham({ cmon: "hôm nay" }).thang).toBe("");
    expect(docLocCham({ cmon: "2026-09" }).thang).toBe("2026-09");
  });

  it("thẻ: cắt khoảng trắng, chặn độ dài — giá trị lạ chỉ là thẻ không khớp ai", () => {
    expect(docLocCham({ cnhan: "  Khách sỉ  " }).nhan).toBe("Khách sỉ");
    expect(docLocCham({ cnhan: "x".repeat(200) }).nhan.length).toBeLessThan(200);
    expect(docLocCham({ cnhan: "   " }).nhan).toBe("");
  });

  it("hẹn quá hạn chỉ bật khi =1", () => {
    expect(docLocCham({ chqh: "1" }).henQuaHan).toBe(true);
    expect(docLocCham({ chqh: "0" }).henQuaHan).toBe(false);
  });
});

describe("qsLocCham", () => {
  it("giữ đúng các tham số lọc để link sang trang khách không mất bộ lọc", () => {
    const qs = qsLocCham({ cmon: "2026-09", cq: " 098 ", cnhan: "Khách sỉ" });
    expect(qs).toContain("cmon=2026-09");
    expect(qs).toContain("cq=098");
    expect(new URLSearchParams(qs).get("cnhan")).toBe("Khách sỉ");
  });

  it("bỏ tham số rỗng, không nhận tham số lạ", () => {
    const qs = qsLocCham({ cmon: "", cq: "", ...{ tab: "care" } });
    expect(qs).toBe("");
  });
});
