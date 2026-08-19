import { describe, expect, it } from "vitest";
import {
  MAX_ASSIGN_BATCH,
  RESALE_PAGE_SIZE,
  exceedsAssignBatch,
  monthLabel,
  normalizeLeadIds,
  paginate,
  parseMinOrders,
  parseMinValue,
  parsePage,
  parseResaleSort,
  splitImportCode,
  stripPhoneFromAddress,
  vnDayEndOf,
  vnDayStartOf,
  vnMonthRange,
} from "./resale-queue";

describe("parseResaleSort", () => {
  it("mặc định mua gần nhất trước", () => {
    expect(parseResaleSort(undefined)).toBe("recent");
    expect(parseResaleSort("linh tinh")).toBe("recent");
  });
  it("nhận đúng 3 kiểu sắp xếp", () => {
    expect(parseResaleSort("recent")).toBe("recent");
    expect(parseResaleSort("orders")).toBe("orders");
    expect(parseResaleSort("stale")).toBe("stale");
  });
});

describe("parseMinOrders — lọc theo số đơn đã mua", () => {
  it("mặc định 0 = mọi khách", () => {
    expect(parseMinOrders(undefined)).toBe(0);
    expect(parseMinOrders("")).toBe(0);
    expect(parseMinOrders("abc")).toBe(0);
    expect(parseMinOrders(-5)).toBe(0);
  });
  it("nhận ngưỡng thật", () => {
    expect(parseMinOrders("2")).toBe(2);
    expect(parseMinOrders("3")).toBe(3);
    expect(parseMinOrders(5)).toBe(5);
  });
  it("kẹp trần 50 khi sửa URL tay", () => {
    expect(parseMinOrders("999999")).toBe(50);
  });
});

describe("parseMinValue — lọc giá trị tích luỹ", () => {
  it("0/rỗng/âm → không lọc", () => {
    expect(parseMinValue(undefined)).toBe(0);
    expect(parseMinValue("0")).toBe(0);
    expect(parseMinValue(-1)).toBe(0);
  });
  it("kẹp trần 10 tỷ (gõ thừa số 0 không thành bộ lọc câm)", () => {
    expect(parseMinValue("3000000")).toBe(3_000_000);
    expect(parseMinValue("999999999999")).toBe(10_000_000_000);
  });
});

describe("paginate — 28 thẻ/trang thay vì 300", () => {
  it("page size mặc định là 28", () => {
    expect(RESALE_PAGE_SIZE).toBe(28);
  });
  it("chia đúng số trang", () => {
    expect(paginate(3602, 1).totalPages).toBe(Math.ceil(3602 / 28));
    expect(paginate(3602, 1)).toMatchObject({ page: 1, offset: 0, limit: 28 });
    expect(paginate(3602, 3).offset).toBe(56);
  });
  it("kẹp page ra ngoài biên về trang hợp lệ", () => {
    expect(paginate(50, 999).page).toBe(2);
    expect(paginate(50, 0).page).toBe(1);
    expect(paginate(50, -3).page).toBe(1);
  });
  it("tổng 0 vẫn là 1 trang (không chia cho 0)", () => {
    expect(paginate(0, 1)).toMatchObject({ page: 1, totalPages: 1, offset: 0 });
  });
  it("parsePage bỏ rác", () => {
    expect(parsePage("4")).toBe(4);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage(undefined)).toBe(1);
  });
});

describe("normalizeLeadIds + trần 200 lead / lệnh", () => {
  it("trần là 200", () => {
    expect(MAX_ASSIGN_BATCH).toBe(200);
  });
  it("loại dữ liệu sai", () => {
    expect(normalizeLeadIds(null)).toBeNull();
    expect(normalizeLeadIds([])).toBeNull();
    expect(normalizeLeadIds(["1"])).toBeNull();
    expect(normalizeLeadIds([1, 2.5])).toBeNull();
    expect(normalizeLeadIds([1, 0])).toBeNull();
    expect(normalizeLeadIds([1, -2])).toBeNull();
  });
  it("gộp trùng TRƯỚC khi đếm trần — 400 id trùng nhau không lách được trần", () => {
    const dup = Array.from({ length: 400 }, (_, i) => (i % 100) + 1);
    const ids = normalizeLeadIds(dup)!;
    expect(ids).toHaveLength(100);
    expect(exceedsAssignBatch(ids)).toBe(false);
  });
  it("201 lead khác nhau là vượt trần", () => {
    const ids = normalizeLeadIds(
      Array.from({ length: 201 }, (_, i) => i + 1),
    )!;
    expect(ids).toHaveLength(201);
    expect(exceedsAssignBatch(ids)).toBe(true);
    expect(exceedsAssignBatch(ids.slice(0, 200))).toBe(false);
  });
});

describe("mốc thời gian giờ VN", () => {
  it("vnDayStartOf / vnDayEndOf theo +07:00, không theo giờ máy", () => {
    expect(vnDayStartOf("2026-08-04")!.toISOString()).toBe(
      "2026-08-03T17:00:00.000Z",
    );
    expect(vnDayEndOf("2026-08-04")!.toISOString()).toBe(
      "2026-08-04T16:59:59.999Z",
    );
  });
  it("rỗng/sai → null (không lọc)", () => {
    expect(vnDayStartOf("")).toBeNull();
    expect(vnDayStartOf(undefined)).toBeNull();
    expect(vnDayStartOf("khong-phai-ngay")).toBeNull();
  });
  it("vnMonthRange trọn tháng VN, kể cả tháng 12 vắt năm", () => {
    const r = vnMonthRange("2025-10")!;
    expect(r.from.toISOString()).toBe("2025-09-30T17:00:00.000Z");
    expect(r.to.toISOString()).toBe("2025-10-31T16:59:59.999Z");
    const dec = vnMonthRange("2025-12")!;
    expect(dec.to.toISOString()).toBe("2025-12-31T16:59:59.999Z");
  });
  it("định dạng sai → null", () => {
    expect(vnMonthRange("2025-13")).toBeNull();
    expect(vnMonthRange("2025")).toBeNull();
    expect(vnMonthRange(undefined)).toBeNull();
  });
  it("monthLabel tiếng Việt", () => {
    expect(monthLabel("2026-06")).toBe("Tháng 6/2026");
  });
});

describe("splitImportCode — tách mã import khỏi tên khách", () => {
  it("mã kiểu cs05.40.08.cskh + KH:", () => {
    expect(splitImportCode("cs05.40.08.cskh KH:Quý Tống")).toEqual({
      code: "cs05.40.08.cskh",
      name: "Quý Tống",
    });
  });
  it("mã + nhãn CSKH rời", () => {
    expect(splitImportCode("CS08.14.04 CSKH Trần Thị Hoài")).toEqual({
      code: "CS08.14.04",
      name: "Trần Thị Hoài",
    });
  });
  it("mã + ads cũ / ads mới", () => {
    expect(splitImportCode("KT07.231/6 ads cũ Nguyen Ainguyen")).toEqual({
      code: "KT07.231/6",
      name: "Nguyen Ainguyen",
    });
    expect(splitImportCode("KT06.105/02 ads mới Thanh Hà Nguyễn").name).toBe(
      "Thanh Hà Nguyễn",
    );
  });
  it("mã + 'KH : ' có khoảng trắng", () => {
    expect(splitImportCode("CSM07.39/3 KH : Hồng Ngọc")).toEqual({
      code: "CSM07.39/3",
      name: "Hồng Ngọc",
    });
  });
  it("mã trần, không có tên → GIỮ NGUYÊN chuỗi (không để thẻ trống)", () => {
    expect(splitImportCode("KM08.29/01 CSKH")).toEqual({
      code: null,
      name: "KM08.29/01 CSKH",
    });
    expect(splitImportCode("KT05.104/08 ads cũ")).toEqual({
      code: null,
      name: "KT05.104/08 ads cũ",
    });
  });
  it("tên thường không có mã thì giữ nguyên", () => {
    expect(splitImportCode("Thi Hoc Nguyen")).toEqual({
      code: null,
      name: "Thi Hoc Nguyen",
    });
    expect(splitImportCode("Huy")).toEqual({ code: null, name: "Huy" });
  });
  it("KHÔNG ăn mất tên bắt đầu bằng 'Kh' (Khổng Thu)", () => {
    expect(splitImportCode("cs06.81.03.cskh Kh: Khổng Thu")).toEqual({
      code: "cs06.81.03.cskh",
      name: "Khổng Thu",
    });
    expect(splitImportCode("Khổng Thu")).toEqual({
      code: null,
      name: "Khổng Thu",
    });
  });
  it("chuỗi rỗng / null an toàn", () => {
    expect(splitImportCode(null)).toEqual({ code: null, name: "" });
    expect(splitImportCode("   ")).toEqual({ code: null, name: "" });
  });
});

describe("stripPhoneFromAddress — bỏ SĐT lặp trong địa chỉ", () => {
  it("SĐT dính đuôi sau dấu gạch", () => {
    expect(
      stripPhoneFromAddress(
        "Võ thị sáu, phường Trường Thi, Tp. Vinh, Nghệ An - 0971577268",
        "0971577268",
      ),
    ).toBe("Võ thị sáu, phường Trường Thi, Tp. Vinh, Nghệ An");
  });
  it("SĐT trong ngoặc", () => {
    expect(
      stripPhoneFromAddress(
        "Khu A Trung tâm Hành chính Bắc Sông Cấm, Tân Dương, Thuỷ Nguyên, Hải Phòng(0933162225)",
        "0933162225",
      ),
    ).toBe(
      "Khu A Trung tâm Hành chính Bắc Sông Cấm, Tân Dương, Thuỷ Nguyên, Hải Phòng",
    );
  });
  it("SĐT nằm trên dòng riêng", () => {
    expect(
      stripPhoneFromAddress(
        "85 nguyễn phúc nguyên phường nhiêu lộc hồ chí minh.\n0909670139",
        "0909670139",
      ),
    ).toBe("85 nguyễn phúc nguyên phường nhiêu lộc hồ chí minh.");
    expect(
      stripPhoneFromAddress(
        "0941409715\nĐịa chỉ: 7 hàn thuyên Thanh Hóa Thanh Hóa Ba Đình",
        "0941409715",
      ),
    ).toBe("Địa chỉ: 7 hàn thuyên Thanh Hóa Thanh Hóa Ba Đình");
  });
  it("khớp cả dạng +84 / có khoảng trắng", () => {
    expect(stripPhoneFromAddress("Số 5 Cầu Giấy +84 971 577 268", "0971577268")).toBe(
      "Số 5 Cầu Giấy",
    );
  });
  it("KHÔNG cắt số nhà / số đường", () => {
    const a = "Ship địa chỉ 1181/2/5 lê văn lương xã phước kiển nhà bè. Tphcm";
    expect(stripPhoneFromAddress(a, "0933100202")).toBe(a);
    const b = "234 Nguyễn Chơn, Hoà Khánh Nam, Liên Chiểu, Đà Nẵng";
    expect(stripPhoneFromAddress(b, "0905222325")).toBe(b);
  });
  it("KHÔNG cắt số điện thoại KHÁC với số của lead", () => {
    const a = "126 ngô quyền quang trung hà đông hà nội 0982547603";
    expect(stripPhoneFromAddress(a, "0900000000")).toBe(a);
  });
  it("địa chỉ rỗng / SĐT rỗng an toàn", () => {
    expect(stripPhoneFromAddress(null, "0971577268")).toBe("");
    expect(stripPhoneFromAddress("Hà Nội", null)).toBe("Hà Nội");
    expect(stripPhoneFromAddress("Hà Nội", "")).toBe("Hà Nội");
  });
});
