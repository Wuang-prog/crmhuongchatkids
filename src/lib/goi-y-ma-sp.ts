// ════════════════════════════════════════════════════════════════════════════
// GỢI Ý MÃ SẢN PHẨM NHANH cho lead sắp lên đơn.
//
// Vì sao cần: v3 bắt buộc id sản phẩm thật; thiếu id thì Nhanh tự đẻ một mã mới cho mỗi
// đơn (không mã, khối lượng 0) và kho phải sửa tay. Nhưng danh mục có ~284 mã còn tên
// trên Nhanh KHÁC hẳn tên trên landing — "Váng sữa canxi KJM" ở landing chính là
// "Canxi Hàn" (TPCN00025) trên Nhanh. Sale không thể đoán được chuyện đó.
//
// Chỉ chọn sẵn khi CHẮC CHẮN (đúng một mã khớp). Mơ hồ → không chọn gì, chỉ điền sẵn
// chữ vào ô tìm để sale tự quyết. Chọn nhầm mã = giao nhầm hàng, nên thà để trống.
// ════════════════════════════════════════════════════════════════════════════

export type MaSP = {
  nhanhId: number;
  code: string | null;
  name: string;
  price: number | null;
};

export type GoiYMaSP = {
  /** Mã chọn sẵn cho dòng đầu. null = không đủ chắc, để sale tự chọn. */
  nhanhId: number | null;
  /**
   * Chữ điền sẵn vào ô tìm. CHỈ điền khi nó thật sự lọc ra được ít nhất 1 mã — điền
   * một chữ không khớp gì (vd "Combo Canxi + D3K2", không mã nào tên vậy) thì sale mở
   * ra thấy danh sách RỖNG, tưởng hệ thống hỏng, còn tệ hơn là không điền.
   */
  tuKhoa: string;
  /** Vì sao chọn — hiện cho sale biết máy đoán kiểu gì, để họ soát lại. */
  lyDo: "ten-trung-khop" | "gia-trung-khop" | "khong-chac";
};

function boDau(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Tách phần tên sản phẩm khỏi `lead.product`.
 * Lead từ landing có dạng "<slug> | <tên gói>" (vd "vang-sua | 1 hộp 90 gói (…)"),
 * lead nạp từ Nhanh thì `product` chính là tên trên Nhanh (vd "Canxi Hàn").
 * Trả về [phần sau dấu |, phần trước dấu |] để thử khớp cả hai.
 */
export function tachTenSanPham(product: string | null): string[] {
  const raw = (product ?? "").trim();
  if (!raw) return [];
  // Quà tặng ghép bằng "·" (vd "gấu bông tặng · Gạc hươu non 40g") — lấy vế cuối,
  // vế đầu là quà, không phải thứ cần chọn mã.
  const sauQua = raw.includes("·") ? raw.split("·").pop()!.trim() : raw;
  const phan = sauQua.split("|").map((x) => x.trim()).filter(Boolean);
  if (phan.length <= 1) return phan;
  // "<slug> | <tên gói>" → thử tên gói trước, rồi tới slug.
  return [phan[phan.length - 1], phan[0]];
}

/** Có mã nào chứa hết các chữ đang gõ không (dùng chung cách lọc với ô tìm ở dialog). */
function coMaKhop(danhMuc: MaSP[], tu: string): boolean {
  const q = boDau(tu);
  if (!q) return false;
  const tokens = q.split(" ").filter(Boolean);
  return danhMuc.some((p) => {
    const hay = boDau(`${p.code ?? ""} ${p.name}`);
    return tokens.every((t) => hay.includes(t));
  });
}

/**
 * @param product  `lead.product`
 * @param giaGoi   GIÁ GÓI KHÁCH CHỌN TRÊN LANDING (`lead.value`), KHÔNG phải giá sale
 *                 chốt được (`real_value`). Sale hay sửa giá khi chốt (upsell, ghép
 *                 combo) nên giá chốt không còn khớp giá mã nào; giá gói gốc thì khớp
 *                 đúng. Đo trên 224 lead của 10 ngày: giá gốc chọn đúng 88%, giá chốt 80%.
 * @param soLuong  `lead.qty` — landing gửi `value` = đơn giá × SỐ LƯỢNG, nên phải chia
 *                 ra mới ra giá một đơn vị để dò. Bỏ qua bước này là dò trúng bậy: ca
 *                 thật "dk3 | 1 lọ 30ml" qty 2 → value 780.000 → khớp nhầm "Son Filler"
 *                 (son môi, cũng 780.000đ) → suýt gợi ý giao son cho khách mua D3K2.
 * @param danhMuc  danh mục Nhanh đang hoạt động
 */
export function goiYMaSP(
  product: string | null,
  giaGoi: number | null,
  soLuong: number | null,
  danhMuc: MaSP[],
): GoiYMaSP {
  const ungVien = tachTenSanPham(product);
  const tuKhoaThu = ungVien[0] ?? "";
  const tuKhoa = coMaKhop(danhMuc, tuKhoaThu) ? tuKhoaThu : "";

  // KHÔNG BAO GIỜ tự chọn mã KHÔNG CÓ CODE. Mã trống code trên Nhanh chính là mã hệ
  // thống tự đẻ ra từ một đơn cũ gửi tên chữ — không mã, khối lượng 0, đúng thứ đang
  // gây ra việc kho phải sửa tay. Chúng còn mang giá bằng đúng mức upsell hay gặp
  // (vd mã rác "dk3 | 1 lọ 30ml × 2" = 780.000đ, bằng giá 2 lọ) nên rất dễ bị dò trúng
  // và đẻ tiếp một vòng rác nữa. Sale vẫn chọn tay được nếu thật sự muốn.
  const daDung = danhMuc.filter((p) => (p.code ?? "").trim() !== "");

  // 1) TÊN TRÙNG KHỚP TUYỆT ĐỐI (bỏ dấu, bỏ hoa thường). Chắc chắn nhất: lead nạp về
  //    từ Nhanh mang đúng tên trên Nhanh.
  for (const ten of ungVien) {
    const khop = daDung.filter((p) => boDau(p.name) === boDau(ten));
    if (khop.length === 1) {
      return { nhanhId: khop[0].nhanhId, tuKhoa, lyDo: "ten-trung-khop" };
    }
  }

  // 2) GIÁ TRÙNG KHỚP TUYỆT ĐỐI và chỉ có ĐÚNG MỘT mã cùng giá. Đây là đường bắt được
  //    các gói của landing: "1 hộp 90 gói" = 2.480.000đ = TPCN00025 "Canxi Hàn".
  //    Có từ 2 mã cùng giá trở lên → BỎ, vì đoán sai là giao nhầm hàng.
  const sl = soLuong && soLuong > 0 ? soLuong : 1;
  const donGia = giaGoi && giaGoi > 0 ? giaGoi / sl : 0;
  // Chia không hết → số liệu không sạch (giảm giá, cộng quà...), không dò nữa còn hơn dò bậy.
  if (donGia > 0 && Number.isInteger(donGia)) {
    const khop = daDung.filter((p) => p.price === donGia);
    if (khop.length === 1) {
      return { nhanhId: khop[0].nhanhId, tuKhoa, lyDo: "gia-trung-khop" };
    }

    // 3) NHIỀU mã cùng giá → lọc tiếp bằng TÊN TRANG (slug). Ca thật: mặt nạ lô hội
    //    790.000đ trùng giá với 3 thứ chẳng liên quan (cao trắng da, 2 loại sữa Lotte),
    //    nhưng slug "mat-na-lo-hoi" tách ra thành các chữ "mat/na/lo/hoi" thì chỉ mã
    //    MP-3D1 "Hộp Mặt nạ thạch lô hội…" chứa đủ. Còn đúng 1 mã → chọn; vẫn nhiều
    //    hoặc không còn mã nào → thôi, để sale chọn tay.
    const slug = ungVien.length > 1 ? ungVien[ungVien.length - 1] : "";
    const chuSlug = boDau(slug.replace(/[-_]+/g, " "))
      .split(" ")
      .filter((t) => t.length >= 2);
    if (chuSlug.length > 0) {
      const hep = khop.filter((p) => {
        const hay = boDau(p.name);
        return chuSlug.every((t) => hay.includes(t));
      });
      if (hep.length === 1) {
        return { nhanhId: hep[0].nhanhId, tuKhoa, lyDo: "gia-trung-khop" };
      }
    }
  }

  return { nhanhId: null, tuKhoa, lyDo: "khong-chac" };
}
