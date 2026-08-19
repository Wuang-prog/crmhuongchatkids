import { describe, expect, it } from "vitest";
import { chuanHoa, doDiaGioi, type NutTinh } from "./do-dia-gioi";

// Cây địa giới rút gọn, giữ ĐÚNG cách bảng nhanh_locations ghi (có tiền tố
// "Phường/Quận/Tỉnh"), vì chính tiền tố đó là thứ làm việc so tên trượt.
const CAY: NutTinh[] = [
  {
    cityId: 254, city: "Hà Nội",
    districts: [
      {
        districtId: 318, district: "Quận Ba Đình",
        wards: [
          { wardId: 1053, ward: "Phường Cống Vị" },
          { wardId: 1061, ward: "Phường Kim Mã" },
        ],
      },
      {
        districtId: 320, district: "Quận Hà Đông",
        wards: [{ wardId: 2001, ward: "Phường Văn Quán" }],
      },
      {
        districtId: 330, district: "Huyện Gia Lâm",
        wards: [{ wardId: 3001, ward: "Xã Đa Tốn" }],
      },
    ],
  },
  {
    cityId: 201, city: "Thanh Hóa",
    districts: [
      {
        districtId: 401, district: "Huyện Thạch Thành",
        wards: [
          { wardId: 4001, ward: "Xã Thành An" },
          { wardId: 4002, ward: "Xã Thành Vinh" },
        ],
      },
      {
        districtId: 402, district: "Huyện Nông Cống",
        wards: [{ wardId: 4101, ward: "Xã Thái Hòa" }],
      },
    ],
  },
  {
    cityId: 202, city: "Hồ Chí Minh",
    districts: [
      {
        districtId: 501, district: "Quận 7",
        wards: [{ wardId: 5001, ward: "Phường Tân Hưng" }],
      },
      {
        districtId: 502, district: "Quận Bình Thạnh",
        wards: [{ wardId: 5101, ward: "Phường 22" }],
      },
    ],
  },
  {
    cityId: 258, city: "Nam Định",
    districts: [
      {
        districtId: 601, district: "Thành phố Nam Định",
        wards: [{ wardId: 6001, ward: "Phường Lộc Vượng" }],
      },
    ],
  },
];

describe("chuanHoa", () => {
  it("bỏ dấu và đưa về chữ thường", () => {
    expect(chuanHoa("Thanh Hóa")).toBe("thanh hoa");
    expect(chuanHoa("Đồng Nai")).toBe("dong nai");
  });
  it("gộp khoảng trắng và bỏ ký tự phân cách", () => {
    expect(chuanHoa("A  -  B ,  C")).toBe("a b c");
  });
});

describe("doDiaGioi — địa chỉ THẬT của khách (lấy từ dữ liệu chạy)", () => {
  it('"Thôn Hòa Lễ , xã Thành An , huyện Thạch Thành, tỉnh Thanh Hóa" → đủ 3 cấp', () => {
    const r = doDiaGioi("Thôn Hòa Lễ , xã Thành An , huyện Thạch Thành, tỉnh Thanh Hóa", CAY);
    expect(r.cityId).toBe(201);
    expect(r.districtId).toBe(401);
    expect(r.wardId).toBe(4001);
  });

  it('"spa minh lý 33 tk thái hòa - nông cống - thanh hóa" → viết thường, không tiền tố', () => {
    const r = doDiaGioi("spa minh lý 33 tk thái hòa - nông cống - thanh hóa", CAY);
    expect(r.cityId).toBe(201);
    expect(r.districtId).toBe(402);
    expect(r.wardId).toBe(4101);
  });

  it('"15 phạm văn nghị - tân hưng - quận 7" → thiếu tỉnh, suy ra từ quận', () => {
    // Người Sài Gòn hay bỏ luôn tên tỉnh. "Quận 7" chỉ có ở TP.HCM nên suy được.
    const r = doDiaGioi("15 phạm văn nghị - tân hưng - quận 7", CAY);
    expect(r.cityId).toBe(202);
    expect(r.districtId).toBe(501);
  });

  it('"286/16 tô hiến thành p15 q10" → hiểu viết tắt q10/p15', () => {
    // Không có "Quận 10" trong cây rút gọn nên chỉ kiểm phần tách chữ không làm hỏng.
    const r = doDiaGioi("286/16 tô hiến thành p15 q10", CAY);
    expect(r.cityId).toBeNull(); // cây test không có Quận 10 — không được đoán bừa
  });

  it("KHÔNG suy tỉnh khi tên quận trùng ở nhiều tỉnh", () => {
    // Nếu hai tỉnh cùng có quận tên giống nhau thì đoán sai = giao sang tỉnh khác.
    const cayTrung: NutTinh[] = [
      { cityId: 1, city: "Tỉnh A", districts: [{ districtId: 11, district: "Huyện Hòa Bình", wards: [] }] },
      { cityId: 2, city: "Tỉnh B", districts: [{ districtId: 21, district: "Huyện Hòa Bình", wards: [] }] },
    ];
    expect(doDiaGioi("thôn 1, Hòa Bình", cayTrung).cityId).toBeNull();
  });

  it('"Landmark 81, 720 Điện Biên Phủ, P22, Bình Thạnh, tphcm" → hiểu viết tắt tphcm', () => {
    const r = doDiaGioi("Landmark 81, 720 Điện Biên Phủ, P22, Bình Thạnh, tphcm", CAY);
    expect(r.cityId).toBe(202);
    expect(r.districtId).toBe(502);
  });

  it('"SH 16-11 ,ocean park , Gia Lâm, Hà Nội" → ra huyện Gia Lâm', () => {
    const r = doDiaGioi("SH 16-11 ,ocean park , Gia Lâm, Hà Nội", CAY);
    expect(r.cityId).toBe(254);
    expect(r.districtId).toBe(330);
  });

  it('"51 Trần Khánh dư - P Lộc Vượng, Lộc Vượng, Nam Định, Nam Định" → tên tỉnh lặp 2 lần', () => {
    const r = doDiaGioi("51 Trần Khánh dư - P Lộc Vượng, Lộc Vượng, Nam Định, Nam Định", CAY);
    expect(r.cityId).toBe(258);
    expect(r.districtId).toBe(601);
    expect(r.wardId).toBe(6001);
  });
});

describe("doDiaGioi — các bẫy phải không được sai", () => {
  it("chỉ có tỉnh thì chỉ điền tỉnh, không bịa quận", () => {
    const r = doDiaGioi("Số 5 ngõ 10, Hà Nội", CAY);
    expect(r.cityId).toBe(254);
    expect(r.districtId).toBeNull();
    expect(r.wardId).toBeNull();
  });

  it("quận phải nằm TRƯỚC tỉnh trong chuỗi — không lấy chữ ở sau tên tỉnh", () => {
    // "Hà Nội" ở giữa, "Ba Đình" ở SAU → không được nhận Ba Đình làm quận.
    const r = doDiaGioi("Hà Nội rồi gì đó Ba Đình", CAY);
    expect(r.cityId).toBe(254);
    expect(r.districtId).toBeNull();
  });

  it("KHÔNG khớp nửa chừng trong một từ dài hơn", () => {
    // "an" không được khớp thành xã "Thành An".
    const r = doDiaGioi("nhà an khang, huyện Thạch Thành, Thanh Hóa", CAY);
    expect(r.districtId).toBe(401);
    expect(r.wardId).toBeNull();
  });

  it("phường chỉ được lấy trong ĐÚNG quận đã chốt", () => {
    // "Cống Vị" thuộc Ba Đình; địa chỉ ghi Hà Đông → không được gán Cống Vị.
    const r = doDiaGioi("Cống Vị, Hà Đông, Hà Nội", CAY);
    expect(r.districtId).toBe(320);
    expect(r.wardId).toBeNull();
  });

  it("địa chỉ rỗng / cây rỗng → không trả gì", () => {
    expect(doDiaGioi("", CAY).cityId).toBeNull();
    expect(doDiaGioi("   ", CAY).cityId).toBeNull();
    expect(doDiaGioi("Hà Nội", []).cityId).toBeNull();
  });

  it("trả kèm TÊN đã khớp để telesale soát lại", () => {
    const r = doDiaGioi("Xã Thành An, Thạch Thành, Thanh Hóa", CAY);
    expect(r.tenTinh).toBe("Thanh Hóa");
    expect(r.tenQuan).toBe("Huyện Thạch Thành");
    expect(r.tenPhuong).toBe("Xã Thành An");
  });
});
