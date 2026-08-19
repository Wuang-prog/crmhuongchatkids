import { describe, expect, it } from "vitest";
import { goiYMaSP, tachTenSanPham, type MaSP } from "./goi-y-ma-sp";

// Danh mục rút gọn từ dữ liệu THẬT trên Nhanh (05/08/2026) — giữ nguyên tên/giá thật vì
// cả bài toán nằm ở chỗ tên trên Nhanh khác tên trên landing.
const DANH_MUC: MaSP[] = [
  { nhanhId: 25, code: "TPCN00025", name: "Canxi Hàn", price: 2480000 },
  { nhanhId: 26, code: "TPCN00025.G", name: "Canxi hàn gói lẻ", price: 21000 },
  { nhanhId: 203, code: "TPCN00203", name: "VITAMIN D3K2 DROP", price: 390000 },
  { nhanhId: 9, code: "TP00009", name: "Gạc hươu canxi 30g", price: 1390000 },
  // Hai mã CÙNG GIÁ 1.490.000 — bẫy: không được đoán bừa mã nào.
  { nhanhId: 51, code: "TPCN00051", name: "Thùng nước ép Lotte Tăng cao (xanh)", price: 1490000 },
  { nhanhId: 24, code: "TP00024", name: "Gạc hươu non 40g", price: 1490000 },
  // Mã rác Nhanh tự đẻ từ đơn CRM cũ (không code, KL 0).
  { nhanhId: 334, code: null, name: "dk3 | 1 lọ 30ml × 2", price: 780000 },
  // BẪY THẬT: son môi cũng đúng 780.000đ = giá 2 lọ D3K2. Danh mục trộn cả thực phẩm
  // chức năng lẫn mỹ phẩm nên dò bằng giá TỔNG (chưa chia số lượng) là giao nhầm hàng.
  { nhanhId: 105, code: "MP000105", name: "Son Filler", price: 780000 },
  // MẶT NẠ (sản phẩm thứ 3 đang chạy): BỐN mã cùng giá 790.000đ — chỉ có tên trang
  // "mat-na-lo-hoi" mới tách ra được đúng mã.
  {
    nhanhId: 326,
    code: "MP-3D1",
    name: "Hộp Mặt nạ thạch lô hội chống lão hóa LA SENSE LOE CURE REALOE PHYTO GREEN AMPOULE MASK (40ml),10 miếng/hộp",
    price: 790000,
  },
  { nhanhId: 269, code: "MP00029", name: "Cao trắng da lisse", price: 790000 },
  { nhanhId: 206, code: "TP00131", name: "Sữa trái cây lotte dâu (24h/ thùng)", price: 790000 },
  { nhanhId: 207, code: "TP00131.C", name: "Sữa trái cây lotte chuối ( 24h/ thùng)", price: 790000 },
  { nhanhId: 323, code: "MP-3D1LE", name: "Mặt nạ thạch lô hội chống lão hóa 40ml miếng", price: 79000 },
];

describe("tachTenSanPham", () => {
  it("lấy tên gói ở vế sau dấu | rồi mới tới slug", () => {
    expect(tachTenSanPham("vang-sua | 1 hộp 90 gói (1 liệu trình ~3 tháng)")).toEqual([
      "1 hộp 90 gói (1 liệu trình ~3 tháng)",
      "vang-sua",
    ]);
  });
  it("lead nạp từ Nhanh chỉ có một vế", () => {
    expect(tachTenSanPham("Canxi Hàn")).toEqual(["Canxi Hàn"]);
  });
  it("bỏ phần quà tặng ghép bằng dấu ·", () => {
    expect(tachTenSanPham("gấu bông tặng · Gạc hươu non 40g")).toEqual([
      "Gạc hươu non 40g",
    ]);
  });
  it("rỗng thì trả mảng rỗng", () => {
    expect(tachTenSanPham(null)).toEqual([]);
    expect(tachTenSanPham("   ")).toEqual([]);
  });
});

describe("goiYMaSP", () => {
  it("lead nạp từ Nhanh: khớp thẳng theo tên", () => {
    const r = goiYMaSP("Canxi Hàn", null, null, DANH_MUC);
    expect(r.nhanhId).toBe(25);
    expect(r.lyDo).toBe("ten-trung-khop");
  });

  it("khớp tên KHÔNG phân biệt hoa thường và dấu", () => {
    expect(goiYMaSP("canxi han", null, null, DANH_MUC).nhanhId).toBe(25);
    expect(goiYMaSP("VITAMIN d3k2 drop", null, null, DANH_MUC).nhanhId).toBe(203);
  });

  it("lead từ landing: tên không khớp nhưng GIÁ khớp duy nhất", () => {
    // Đây chính là ca "Váng sữa canxi KJM" ↔ "Canxi Hàn": không chữ nào giống nhau.
    const r = goiYMaSP("vang-sua | 1 hộp 90 gói (1 liệu trình ~3 tháng)", 2480000, null, DANH_MUC);
    expect(r.nhanhId).toBe(25);
    expect(r.lyDo).toBe("gia-trung-khop");
  });

  it("D3K2 từ landing khớp theo giá 390k", () => {
    const r = goiYMaSP("dk3 | 1 lọ 30ml", 390000, null, DANH_MUC);
    expect(r.nhanhId).toBe(203);
    expect(r.lyDo).toBe("gia-trung-khop");
  });

  it("HAI mã cùng giá → KHÔNG chọn bừa (giao nhầm hàng)", () => {
    const r = goiYMaSP("Thùng gì đó", 1490000, null, DANH_MUC);
    expect(r.nhanhId).toBeNull();
    expect(r.lyDo).toBe("khong-chac");
  });

  it("combo (giá không có mã đơn lẻ nào khớp) → để sale tự ghép 2 dòng", () => {
    const r = goiYMaSP("vang-sua | Combo Canxi + D3K2", 2870000, null, DANH_MUC);
    expect(r.nhanhId).toBeNull();
  });

  it("KHÔNG điền ô tìm bằng chữ không khớp mã nào (sale sẽ thấy danh sách rỗng)", () => {
    // Không mã nào tên "Combo Canxi + D3K2" → phải để trống cho sale thấy đủ danh mục.
    expect(goiYMaSP("vang-sua | Combo Canxi + D3K2", 2870000, null, DANH_MUC).tuKhoa).toBe("");
  });

  it("có điền ô tìm khi chữ đó lọc ra được mã", () => {
    // "Canxi Hàn" khớp cả TPCN00025 lẫn TPCN00025.G → không chọn sẵn theo tên được,
    // nhưng vẫn nên thu hẹp danh sách cho sale.
    const r = goiYMaSP("Canxi hàn", null, null, DANH_MUC);
    expect(r.tuKhoa).toBe("Canxi hàn");
  });

  it("không có product và không có giá → không gợi ý gì", () => {
    const r = goiYMaSP(null, null, null, DANH_MUC);
    expect(r.nhanhId).toBeNull();
    expect(r.tuKhoa).toBe("");
  });

  it("giá 0 hoặc âm không được dùng để dò", () => {
    expect(goiYMaSP("gì đó", 0, null, DANH_MUC).nhanhId).toBeNull();
    expect(goiYMaSP("gì đó", -5, null, DANH_MUC).nhanhId).toBeNull();
  });

  it("tên trùng khớp được ưu tiên hơn giá", () => {
    // "Canxi hàn gói lẻ" khớp tên (21k) dù truyền vào giá của mã khác.
    const r = goiYMaSP("Canxi hàn gói lẻ", 2480000, null, DANH_MUC);
    expect(r.nhanhId).toBe(26);
    expect(r.lyDo).toBe("ten-trung-khop");
  });

  it("giá gói gốc mới là thứ khớp được mã, không phải giá sale chốt", () => {
    // Ca thật: khách chọn "1 lọ 30ml" (390k) trên landing, sale chốt 2 lọ = 780k.
    // Dò theo giá gói gốc 390k → ra TPCN00203.
    expect(goiYMaSP("dk3 | 1 lọ 30ml", 390000, null, DANH_MUC).nhanhId).toBe(203);
  });

  it("KHÔNG tự chọn mã rác (không có code) dù tên khớp", () => {
    // Mã 334 "dk3 | 1 lọ 30ml × 2" là mã Nhanh TỰ ĐẺ từ đơn CRM cũ — chọn lại nó là
    // đẩy tiếp một đơn không mã, không khối lượng sang kho.
    expect(goiYMaSP("dk3 | 1 lọ 30ml × 2", null, null, DANH_MUC).nhanhId).toBeNull();
  });

  it("CHIA SỐ LƯỢNG trước khi dò giá — nếu không sẽ gợi ý giao SON cho khách mua D3K2", () => {
    // Ca thật trên dữ liệu chạy: khách mua 2 lọ D3K2, landing ghi value = 780.000.
    // Dò thẳng 780.000 → trúng "Son Filler" (MP000105). Chia cho qty=2 → 390.000 → đúng D3K2.
    const sai = goiYMaSP("dk3 | 1 lọ 30ml", 780000, 1, DANH_MUC);
    expect(sai.nhanhId).toBe(105); // minh họa hậu quả khi số lượng ghi sai là 1
    const dung = goiYMaSP("dk3 | 1 lọ 30ml", 780000, 2, DANH_MUC);
    expect(dung.nhanhId).toBe(203);
  });

  it("MẶT NẠ: 4 mã cùng giá 790k, tên trang tách ra đúng mã", () => {
    // Giá 790.000 trùng: mặt nạ, cao trắng da, sữa Lotte dâu, sữa Lotte chuối.
    // Slug "mat-na-lo-hoi" → chữ mat/na/lo/hoi → chỉ MP-3D1 chứa đủ.
    const r = goiYMaSP("mat-na-lo-hoi | 1 hộp 10 gói", 790000, 1, DANH_MUC);
    expect(r.nhanhId).toBe(326);
    expect(r.lyDo).toBe("gia-trung-khop");
  });

  it("mặt nạ mua 2 hộp: chia số lượng rồi vẫn ra đúng mã", () => {
    expect(goiYMaSP("mat-na-lo-hoi | 1 hộp 10 gói", 1580000, 2, DANH_MUC).nhanhId).toBe(326);
  });

  it("KHÔNG có tên trang thì 4 mã cùng giá vẫn phải để sale chọn tay", () => {
    // Lead không qua landing (không có slug) → không đủ căn cứ tách 4 mã cùng giá.
    expect(goiYMaSP("Hộp gì đó 10 gói", 790000, 1, DANH_MUC).nhanhId).toBeNull();
  });

  it("giá chia số lượng không hết → không dò (số liệu không sạch)", () => {
    // 2.480.000 / 3 = 826.666,67 → bỏ, thà để sale chọn tay.
    expect(goiYMaSP("vang-sua | gì đó", 2480000, 3, DANH_MUC).nhanhId).toBeNull();
  });

  it("cũng không tự chọn mã rác kể cả khi TÊN trùng khớp tuyệt đối", () => {
    const r = goiYMaSP("dk3 | 1 lọ 30ml × 2", null, null, DANH_MUC);
    expect(r.nhanhId).toBeNull();
  });
});
