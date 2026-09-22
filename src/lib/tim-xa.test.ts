import { describe, expect, it } from "vitest";
import { goiYTheoDiaChiMoi, timXa, type CayXa } from "./tim-xa";

// Cây rút gọn đúng cách API trả: tên có tiền tố, `moi` = xã mới đã gộp vào.
const CAY: CayXa = [
  {
    cityId: 254,
    city: "Hà Nội",
    districts: [
      {
        districtId: 5387,
        district: "Huyện Đông Anh",
        wards: [
          { wardId: 1, ward: "Xã Nguyên Khê", moi: "Xã Phúc Thịnh" },
          { wardId: 2, ward: "Xã Phúc Thịnh", moi: "Xã Phúc Thịnh" },
          { wardId: 3, ward: "Xã Xuân Nộn", moi: "Xã Phúc Thịnh" },
          { wardId: 4, ward: "Xã Uy Nỗ", moi: "Xã Đông Anh" },
        ],
      },
      {
        districtId: 318,
        district: "Quận Ba Đình",
        wards: [
          // Bị CHIA: một phần về Ba Đình, một phần về Ngọc Hà.
          {
            wardId: 1054,
            ward: "Phường Đội Cấn",
            moi: "Phường Ba Đình / Phường Ngọc Hà",
          },
          { wardId: 1057, ward: "Phường Ngọc Hà", moi: "Phường Ngọc Hà" },
        ],
      },
    ],
  },
  {
    cityId: 300,
    city: "Hà Giang",
    districts: [
      {
        districtId: 900,
        district: "Thành phố Hà Giang",
        wards: [
          {
            wardId: 50,
            ward: "Phường Quang Trung",
            moi: "Phường Hà Giang 1",
            tinhMoi: "Tuyên Quang",
          },
        ],
      },
    ],
  },
  {
    cityId: 301,
    city: "Thanh Hóa",
    districts: [
      {
        districtId: 901,
        district: "Huyện Nông Cống",
        wards: [{ wardId: 60, ward: "Xã Phúc Thịnh" }], // trùng tên CŨ ở tỉnh khác
      },
    ],
  },
];

describe("timXa", () => {
  it("gõ tên MỚI → ra các xã CŨ đã gộp vào, xã cũ trùng tên đứng đầu", () => {
    const r = timXa("xã phúc thịnh, hà nội", CAY);
    expect(r.map((x) => x.wardId)).toEqual([2, 1, 3]);
    expect(r[0].cungTen).toBe(true);
    expect(r.every((x) => x.theoTenMoi)).toBe(true);
    expect(r[1]).toMatchObject({
      districtId: 5387,
      district: "Huyện Đông Anh",
    });
  });

  it("không lọc tỉnh thì ra cả xã cũ trùng tên ở tỉnh khác", () => {
    const ids = timXa("phuc thinh", CAY).map((x) => x.wardId);
    expect(ids).toContain(60);
    expect(ids).toContain(1);
  });

  it("gõ tên CŨ vẫn tìm được như trước", () => {
    const r = timXa("nguyên khê", CAY);
    expect(r[0]).toMatchObject({ wardId: 1, theoTenMoi: false });
  });

  it("xã cũ bị chia hiện dưới CẢ HAI xã mới", () => {
    expect(timXa("ba dinh, ha noi", CAY).map((x) => x.wardId)).toContain(1054);
    expect(timXa("ngoc ha, ha noi", CAY).map((x) => x.wardId)).toEqual(
      expect.arrayContaining([1054, 1057]),
    );
  });

  it("lọc theo TỈNH MỚI: 'Tuyên Quang' ra được xã cũ của Hà Giang", () => {
    const r = timXa("hà giang 1, tuyên quang", CAY);
    expect(r[0]).toMatchObject({
      wardId: 50,
      city: "Hà Giang",
      tinhMoi: "Tuyên Quang",
    });
  });

  it("'cùng tên' chỉ tính theo xã mới đang tìm — xã cũ bị chia không được gắn nhầm", () => {
    const cay: CayXa = [
      {
        cityId: 254,
        city: "Hà Nội",
        districts: [
          {
            districtId: 5387,
            district: "Huyện Đông Anh",
            wards: [
              {
                wardId: 7,
                ward: "Thị trấn Đông Anh",
                moi: "Xã Phúc Thịnh / Xã Thư Lâm / Xã Đông Anh",
              },
              { wardId: 8, ward: "Xã Bắc Hồng", moi: "Xã Phúc Thịnh" },
            ],
          },
        ],
      },
    ];
    const phucThinh = timXa("phúc thịnh, hà nội", cay);
    expect(phucThinh.find((x) => x.wardId === 7)?.cungTen).toBe(false);
    const dongAnh = timXa("xã đông anh, hà nội", cay);
    expect(dongAnh.find((x) => x.wardId === 7)?.cungTen).toBe(true);
  });

  it("gõ quá ngắn thì không tìm", () => {
    expect(timXa("x", CAY)).toEqual([]);
  });
});

describe("goiYTheoDiaChiMoi", () => {
  it("đọc đoạn 'Xã …' trong dòng địa chỉ mới, lọc theo tỉnh ở cuối", () => {
    const g = goiYTheoDiaChiMoi("Số 5 thôn Đông, Xã Phúc Thịnh, Hà Nội", CAY);
    expect(g?.tenMoi).toBe("Xã Phúc Thịnh");
    expect(g?.ds.map((x) => x.wardId)).toEqual([2, 1, 3]);
  });

  it("chỉ nhận khớp TRÙNG tên mới — tên cũ trùng ở tỉnh khác không lọt vào", () => {
    const g = goiYTheoDiaChiMoi("thôn Đông, xã Phúc Thịnh, Hà Nội", CAY);
    expect(g?.ds.some((x) => x.wardId === 60)).toBe(false);
  });

  it("địa chỉ không có đoạn xã/phường → không gợi ý", () => {
    expect(goiYTheoDiaChiMoi("số 5 ngõ 10, Hà Nội", CAY)).toBeNull();
  });
});
