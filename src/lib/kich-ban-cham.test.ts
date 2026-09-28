import { describe, it, expect } from "vitest";
import { chonKichBan, noiDungMoc, type KichBan } from "@/lib/kich-ban-cham";

const kb = (o: Partial<KichBan>): KichBan => ({
  id: 1, ten: "x", tuKhoa: [], macDinh: false, thuTu: 100, daDuyet: true, theoMoc: {}, ...o,
});
const CANXI = kb({ id: 1, ten: "Canxi", tuKhoa: ["canxi", "calci"], thuTu: 10,
  theoMoc: { "3": { cauHoi: ["Bé dùng chưa?"], tinNhan: "Chào chị {ten}" } } });
const MAC_DINH = kb({ id: 2, ten: "Mặc định", macDinh: true, thuTu: 1000 });

describe("kịch bản chăm theo sản phẩm", () => {
  it("khớp từ khoá không phân biệt dấu/hoa thường", () => {
    expect(chonKichBan([MAC_DINH, CANXI], ["VÁNG SỮA CANXI HỮU CƠ"])?.id).toBe(1);
    expect(chonKichBan([MAC_DINH, CANXI], ["Calci nano"])?.id).toBe(1);
  });
  it("không khớp → mặc định; kịch bản chưa duyệt bị bỏ qua", () => {
    expect(chonKichBan([MAC_DINH, CANXI], ["Vitamin D3K2"])?.id).toBe(2);
    expect(chonKichBan([MAC_DINH, { ...CANXI, daDuyet: false }], ["Canxi"])?.id).toBe(2);
    expect(chonKichBan([{ ...MAC_DINH, daDuyet: false }], ["Canxi"])).toBeNull();
  });
  it("thay {ten}", () => {
    expect(noiDungMoc(CANXI, 3, "Nguyễn Thị Lan")).toEqual({ cauHoi: ["Bé dùng chưa?"], tinNhan: "Chào chị Lan" });
    expect(noiDungMoc(CANXI, 5, "Lan")).toBeNull();
  });
});

describe("tên gọi khách", () => {
  it("bỏ mã import, nhãn nội bộ, lấy tên riêng", async () => {
    const { tenGoi } = await import("@/lib/kich-ban-cham");
    expect(tenGoi("CS07.047.15 CSKH (ưu tiên) Nguyễn Thị Hồng")).toBe("Hồng");
    expect(tenGoi("KT07.222/6 ads mới Trương Phương Ni")).toBe("Ni");
    expect(tenGoi("Mẹ Cao Ngân")).toBe("Ngân");
    expect(tenGoi("0987")).toBe("");
  });
});
