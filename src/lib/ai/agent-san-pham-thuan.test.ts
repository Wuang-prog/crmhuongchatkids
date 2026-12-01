import { describe, expect, it } from "vitest";
import { chuanNhan, diemKhop, khopTenKho, layMau, MA_NHU_CAU, trungVi } from "@/lib/ai/agent-san-pham-thuan";

const KHO = [
  { id: 5, ten: "Vitamin D3K2 Pure Vitality 30ml" },
  { id: 11, ten: "Váng sữa canxi hữu cơ Calciumore" },
  { id: 13, ten: "Nước ép hữu cơ Lotte Táo & Củ dền (xanh)" },
  { id: 19, ten: "Nước ép hữu cơ Lotte Nho & Mận (hồng)" },
];

describe("khớp tên sản phẩm SIMI đọc được với kho", () => {
  it("khớp nguyên văn, bỏ dấu / hoa thường", () => {
    expect(khopTenKho("vitamin d3k2 pure vitality 30ml", KHO)).toBe(5);
    expect(khopTenKho("VÁNG SỮA CANXI HỮU CƠ CALCIUMORE", KHO)).toBe(11);
  });
  it("tên ngắn nằm trọn trong tên kho, chỉ khi duy nhất", () => {
    expect(khopTenKho("Váng sữa canxi hữu cơ", KHO)).toBe(11);
    expect(khopTenKho("Nước ép hữu cơ Lotte", KHO)).toBeNull(); // 2 vị → không đoán
    expect(khopTenKho("Lotte", KHO)).toBeNull();
  });
});

it("trung vị", () => {
  expect(trungVi([30, 10, 20])).toBe(20);
  expect(trungVi([10, 20])).toBe(15);
  expect(trungVi([])).toBeNull();
});

it("lấy mẫu: có đơn trước, bỏ trùng, có trần", () => {
  const r = layMau(
    [
      { coDon: false, cau: ["A", "B"] },
      { coDon: true, cau: ["C", "a"] },
    ],
    3,
  );
  expect(r).toEqual(["C", "a", "B"]);
});

it("nhãn hợp lệ", () => {
  expect(chuanNhan(["be_thap_coi", "linh_tinh", "be_thap_coi"], MA_NHU_CAU)).toEqual(["be_thap_coi"]);
});

describe("điểm khớp nhu cầu", () => {
  const a = { ten: "Váng sữa canxi Calciumore", nhuCau: ["be_thap_coi", "vi_chat"], doTuoi: ["1_3", "3_6"], kichBan: "canxi hữu cơ" };
  it("đúng nhu cầu + đúng tuổi cao hơn sai tuổi", () => {
    const dung = diemKhop(a, { nhuCau: ["be_thap_coi"], doTuoi: "3_6", tuKhoa: "" });
    const sai = diemKhop(a, { nhuCau: ["be_thap_coi"], doTuoi: "tren_12", tuKhoa: "" });
    expect(dung).toBeGreaterThan(sai);
  });
  it("hỏi nhu cầu khác hẳn → 0", () => {
    expect(diemKhop(a, { nhuCau: ["lam_dep"], doTuoi: null, tuKhoa: "canxi" })).toBe(0);
  });
  it("chỉ từ khoá", () => {
    expect(diemKhop(a, { nhuCau: [], doTuoi: null, tuKhoa: "canxi" })).toBeGreaterThan(0);
  });
});
