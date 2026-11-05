import { describe, expect, it } from "vitest";
import { boKyTuHong } from "@/lib/ai/ban-ghi";
import { cheThongTin, chiPhiBatch, chuanMa, coDiaChi, coSdt, MA_DO_TUOI, MODEL_DOC, MODEL_GOM, uocTinhBatchDoc } from "@/lib/ai/kich-ban-sale-thuan";

describe("che thông tin trước khi gửi AI", () => {
  it("che SĐT các kiểu, email, link, dãy số dài", () => {
    expect(cheThongTin("gọi em 0981 684 404 nhé")).toBe("gọi em [SĐT] nhé");
    expect(cheThongTin("sđt +84981684404")).toBe("sđt [SĐT]");
    expect(cheThongTin("0981.684.404")).toBe("[SĐT]");
    expect(cheThongTin("mail abc@gmail.com")).toBe("mail [email]");
    expect(cheThongTin("xem https://fb.com/abc nha")).toBe("xem [link] nha");
    expect(cheThongTin("stk 19034567890123")).toBe("stk [số]");
  });
  it("tin có địa chỉ che cả tin", () => {
    expect(cheThongTin("Thôn 9 xã Trung Môn huyện Yên Sơn")).toBe("[khách gửi địa chỉ, SĐT]");
    expect(cheThongTin("0987361102 ở quận Cầu Giấy")).toBe("[khách gửi địa chỉ, SĐT]");
  });
  it("giữ tuổi, cân nặng, chiều cao và các từ dễ nhầm với địa chỉ", () => {
    const giu = ["Bé 3 tuổi cao 95cm nặng 14kg", "bé bị rối loạn đường ruột", "bà bị tiểu đường có dùng được không", "giá 390000 nhé", "tinh bột với xã hội"];
    for (const s of giu.slice(0, 4)) expect(cheThongTin(s)).toBe(s);
    expect(coDiaChi(giu[1])).toBe(false);
    expect(coDiaChi(giu[2])).toBe(false);
  });
  it("nhận SĐT, địa chỉ để chọn hội thoại", () => {
    expect(coSdt("sđt 0358447544")).toBe(true);
    expect(coSdt("mua 2 hộp 390000")).toBe(false);
    expect(coDiaChi("Tổ 13 xã Hiệp Thạnh, tỉnh Lâm Đồng")).toBe(true);
    expect(coDiaChi("ở quận 7")).toBe(false);
  });
});

describe("mã và chi phí", () => {
  it("mã lạ về mặc định", () => {
    expect(chuanMa("3_6", MA_DO_TUOI, "khong_ro")).toBe("3_6");
    expect(chuanMa("abc", MA_DO_TUOI, "khong_ro")).toBe("khong_ro");
  });
  it("tính đúng giá batch từng model", () => {
    expect(chiPhiBatch(MODEL_DOC, { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(0.3);
    expect(chiPhiBatch(MODEL_GOM, { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(6);
    expect(uocTinhBatchDoc(2_500_000, 1000)).toBeCloseTo(0.2113, 3);
  });
});

describe("ký tự hỏng khi cắt chuỗi", () => {
  it("bỏ nửa emoji, giữ emoji nguyên vẹn", () => {
    const cat = "mẹ ơi 😀".slice(0, 7);
    expect(boKyTuHong(cat)).toBe("mẹ ơi ");
    expect(boKyTuHong("mẹ ơi 😀 nhé")).toBe("mẹ ơi 😀 nhé");
    expect(() => JSON.parse(JSON.stringify(boKyTuHong(cat)))).not.toThrow();
  });
});
