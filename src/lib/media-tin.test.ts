import { describe, expect, it } from "vitest";
import { docDinhKem } from "./media-tin";

/**
 * MẪU LẤY THẲNG TỪ CSDL PROD ngày 21/09/2026 (rút gọn, giữ nguyên hình dạng).
 * Đừng thay bằng dữ liệu tự nghĩ — chính vì bản đầu đoán theo tài liệu Facebook mà
 * 1,48 triệu ảnh hiện thành "[tệp đính kèm]", rồi bản thứ hai lại vứt 107 nghìn tin
 * quảng cáo thành nhãn chết "[bài viết]".
 */
const ANH = [
  {
    id: "1483632025608080",
    url: "https://content.pancake.vn/2-24/2024/5/31/f2bf3ea1.jpg",
    type: "photo",
    mime_type: "image/jpeg",
    image_data: { url: "https://scontent.fdad5-1.fna.fbcdn.net/v/442441973.jpg?_nc_cat=110" },
  },
];

const QUANG_CAO = [
  {
    url: "https://www.facebook.com/1425649592997736",
    type: "ad_click",
    ad_id: "120248401087220634",
    click_from: "facebook",
    post_attachments: [
      {
        url: "https://content.pancake.vn/2-2608/2026/8/20/1725835f.jpg",
        type: "photo",
        image_data: { width: 720, height: 720 },
        description:
          "Chiều cao của con k phải đến lúc thấy thấp mới bắt đầu lo được đâu các mẹ ơi\n\nHồi Tôn Quyền học lớp 4…",
      },
    ],
  },
];

const BAI_VIET = [
  {
    id: "ee.mid.$cAAFpzSBpdgZtunWhBFniS_ty9tbG",
    url: "https://facebook.com/ZendaVietnam/photos/a.377849978970871/1956517284437458/?type=3",
    link: "https://facebook.com/ZendaVietnam/photos/a.377849978970871/1956517284437458/?type=3",
    name: "ZENDA",
    type: "link",
  },
];

const THIEP = [
  {
    url: null,
    type: "template",
    title: "Tặng nàng quần jean, áo chống nắng nè...",
    payload: {
      elements: [
        {
          title: "Tặng nàng quần jean, áo chống nắng nè...",
          subtitle: "Nàng vào nhận 1 trong 50 phần quà từ c.trình của ZENDA",
          image_url: "https://statics.pancake.vn/user-content.pancake.vn/2020/5/25/35b5c591.jpg",
          buttons: [{ type: "postback", title: "Quay chọn quà" }],
        },
      ],
      template_type: "generic",
    },
  },
];

const TRA_LOI = [
  {
    id: "m_EMlQ7SBgtL3WYS9ip3eV4Rb",
    from: { id: "27070947669207578", name: "Xiaohaha Hồ Thuận Thành" },
    type: "replied_message",
    message: "Mà con uống có phải nghỉ k c hay cứ uống cả năm",
    attachments: [],
  },
];

describe("docDinhKem — ảnh", () => {
  it("ưu tiên link CDN Pancake (fbcdn có chữ ký hết hạn)", () => {
    expect(docDinhKem(ANH)).toEqual([
      { kieu: "anh", url: "https://content.pancake.vn/2-24/2024/5/31/f2bf3ea1.jpg", video: false },
    ]);
  });
  it("thiếu url Pancake thì lùi về image_data.url", () => {
    const { url: _bo, ...khongUrl } = ANH[0];
    void _bo;
    expect(docDinhKem([khongUrl])[0]).toMatchObject({ kieu: "anh" });
  });
  it("video có cờ video", () => {
    expect(docDinhKem([{ type: "video", url: "https://content.pancake.vn/v.mp4" }])).toEqual([
      { kieu: "anh", url: "https://content.pancake.vn/v.mp4", video: true },
    ]);
  });
  it("sticker cũng là ảnh", () => {
    expect(docDinhKem([{ type: "sticker", url: "https://content.pancake.vn/s.png" }])).toHaveLength(1);
  });
});

describe("docDinhKem — khách bấm quảng cáo (107k tin, thứ giá trị nhất)", () => {
  const [k] = docDinhKem(QUANG_CAO);
  it("ra THẺ có ảnh quảng cáo + nội dung bài + link, không phải nhãn chết", () => {
    expect(k.kieu).toBe("the");
    if (k.kieu !== "the") return;
    expect(k.nhan).toBe("Khách bấm từ quảng cáo");
    expect(k.anh).toBe("https://content.pancake.vn/2-2608/2026/8/20/1725835f.jpg");
    expect(k.mo).toContain("Chiều cao của con");
    expect(k.url).toBe("https://www.facebook.com/1425649592997736");
  });
  it("mô tả dài bị cắt ngắn, không đổ cả bài vào khung chat", () => {
    const dai = [
      { ...QUANG_CAO[0], post_attachments: [{ url: "u", description: "x".repeat(900) }] },
    ];
    const r = docDinhKem(dai)[0];
    expect(r.kieu === "the" && r.mo!.length).toBeLessThan(240);
    expect(r.kieu === "the" && r.mo!.endsWith("…")).toBe(true);
  });
});

describe("docDinhKem — bài viết, thiệp, trích tin", () => {
  it("link → thẻ Bài viết kèm đường dẫn", () => {
    const k = docDinhKem(BAI_VIET)[0];
    expect(k).toMatchObject({ kieu: "the", nhan: "Bài viết", tieuDe: "ZENDA" });
    expect(k.kieu === "the" && k.url).toContain("facebook.com/ZendaVietnam");
  });
  it("template → thẻ có ảnh + tiêu đề + phụ đề (url null vẫn dựng được)", () => {
    const k = docDinhKem(THIEP)[0];
    expect(k).toMatchObject({
      kieu: "the",
      nhan: "Thiệp tin nhắn",
      tieuDe: "Tặng nàng quần jean, áo chống nắng nè...",
    });
    expect(k.kieu === "the" && k.anh).toContain("statics.pancake.vn");
    expect(k.kieu === "the" && k.mo).toContain("50 phần quà");
  });
  it("replied_message → khối trích kèm tên người được trả lời", () => {
    expect(docDinhKem(TRA_LOI)[0]).toEqual({
      kieu: "trich",
      ai: "Xiaohaha Hồ Thuận Thành",
      noiDung: "Mà con uống có phải nghỉ k c hay cứ uống cả năm",
    });
  });
});

/**
 * Ba hình dạng payload của `template` — đo 90 ngày: elements 27.783 · product 93 ·
 * buttons/text 215 · không payload 440 · rỗng hẳn 629.
 */
describe("docDinhKem — thiệp: đủ ba hình dạng, rỗng thì không dựng khung", () => {
  it("THẺ SẢN PHẨM nằm ở payload.product.elements (từng bị bỏ sót → khung trống)", () => {
    const k = docDinhKem([
      {
        type: "template",
        payload: {
          product: {
            elements: [
              {
                id: "26857744590521052",
                title: "Váng sữa canxi",
                subtitle: "₫2,480,000",
                image_url: "https://content.pancake.vn/2-2607/2026/7/12/22c0729b.jpg",
                retailer_id: "vscx1hop",
              },
            ],
          },
        },
      },
    ])[0];
    expect(k).toMatchObject({
      kieu: "the",
      nhan: "Sản phẩm",
      tieuDe: "Váng sữa canxi",
      mo: "₫2,480,000 · mã vscx1hop",
    });
  });

  it("dạng nút / lead form: lấy tiêu đề ngoài + tên nút + link", () => {
    const k = docDinhKem([
      {
        type: "template",
        title: "Nhận báo giá Lotte",
        fb_type: "lead_form",
        payload: {
          text: "Nhận báo giá Lotte",
          buttons: [
            { link: "https://www.facebook.com/485344671256076", title: "Xem chi tiết mẫu" },
          ],
        },
      },
    ])[0];
    expect(k).toMatchObject({
      kieu: "the",
      tieuDe: "Nhận báo giá Lotte",
      mo: "Xem chi tiết mẫu",
      url: "https://www.facebook.com/485344671256076",
    });
  });

  it("thiệp RỖNG → không dựng khung nào (629 cái chỉ có {type:template})", () => {
    expect(docDinhKem([{ type: "template" }])).toEqual([]);
    expect(docDinhKem([{ type: "template", url: null, title: "", payload: {} }])).toEqual([]);
  });

  it("link rỗng cũng không dựng khung", () => {
    expect(docDinhKem([{ type: "link" }])).toEqual([]);
  });
});

describe("docDinhKem — loại chỉ nói được bằng chữ", () => {
  it("cảm xúc / địa chỉ có nhãn rõ nghĩa", () => {
    expect(docDinhKem([{ type: "reaction" }])).toEqual([
      { kieu: "chu", noiDung: "Đã thả cảm xúc" },
    ]);
    expect(docDinhKem([{ type: "address" }])).toEqual([
      { kieu: "chu", noiDung: "Khách gửi địa chỉ" },
    ]);
  });
  it("loại lạ → bỏ qua, không dựng ô rỗng", () => {
    expect(docDinhKem([{ type: "loai_la_hoac_moi" }])).toEqual([]);
  });
});

describe("docDinhKem — dạng Facebook cũ vẫn chạy", () => {
  it("ưu tiên preview_url", () => {
    expect(
      docDinhKem({
        data: [
          {
            image_data: {
              url: "https://scontent.fbcdn.net/goc.jpg",
              preview_url: "https://scontent.fbcdn.net/xem-truoc.jpg",
            },
          },
        ],
        paging: {},
      }),
    ).toEqual([
      { kieu: "anh", url: "https://scontent.fbcdn.net/xem-truoc.jpg", video: false },
    ]);
  });
  it("rỗng / hỏng → mảng rỗng, không ném lỗi", () => {
    expect(docDinhKem(null)).toEqual([]);
    expect(docDinhKem("hỏng")).toEqual([]);
    expect(docDinhKem({})).toEqual([]);
    expect(docDinhKem([])).toEqual([]);
    expect(docDinhKem([null, 5, "x"])).toEqual([]);
  });
});
