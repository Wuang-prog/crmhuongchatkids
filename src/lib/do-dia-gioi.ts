// ════════════════════════════════════════════════════════════════════════════
// DÒ TỈNH / QUẬN / PHƯỜNG TỪ MỘT DÒNG ĐỊA CHỈ
//
// Vì sao cần: lên đơn v3 bắt buộc cityId + districtId + wardId. Bảng địa giới có
// 10.554 dòng nên telesale phải mở 3 ô xổ và cuộn tìm cho MỖI đơn, trong khi khách
// vừa đọc cho họ nguyên một dòng địa chỉ qua điện thoại. Đó là chỗ tốn thời gian
// nhất của luồng lên đơn, và cũng là chỗ dễ chọn nhầm nhất (chọn nhầm quận thì hãng
// vận chuyển giao sai tuyến, đơn hoàn về — mất luôn cả tiền quảng cáo lẫn tiền ship).
//
// Nguyên tắc: CHỈ điền khi chắc. Không dò ra thì để trống cho telesale tự chọn — thà
// bắt họ chọn tay còn hơn điền sai rồi họ bấm gửi mà không để ý.
//
// Địa chỉ Việt Nam viết từ NHỎ đến LỚN ("thôn X, xã Y, huyện Z, tỉnh T") nên khi một
// tên khớp được ở nhiều chỗ thì vị trí CÀNG VỀ CUỐI càng có khả năng là tỉnh. Đây
// không phải chi tiết vụn: "Hòa Bình" vừa là tỉnh vừa là tên xã/phường ở nhiều nơi.
// ════════════════════════════════════════════════════════════════════════════

export type NutTinh = {
  cityId: number;
  city: string;
  districts: {
    districtId: number;
    district: string;
    wards: { wardId: number; ward: string }[];
  }[];
};

export type KetQuaDo = {
  cityId: number | null;
  districtId: number | null;
  wardId: number | null;
  /** Tên đã khớp — để hiện cho telesale soát lại, không bắt họ tin mù. */
  tenTinh: string | null;
  tenQuan: string | null;
  tenPhuong: string | null;
};

const RONG: KetQuaDo = {
  cityId: null, districtId: null, wardId: null,
  tenTinh: null, tenQuan: null, tenPhuong: null,
};

/** Bỏ dấu, gộp khoảng trắng, đưa về chữ thường. */
export function chuanHoa(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Cắt tiền tố hành chính khỏi tên trong BẢNG ("Phường Cống Vị" → "cong vi").
 * Phải cắt vì khách gõ "Cống Vị" trần, hoặc "P. Cống Vị", hoặc "phuong cong vi" —
 * so nguyên tên có tiền tố thì gần như không bao giờ khớp.
 */
export function boTienTo(s: string): string {
  return chuanHoa(s)
    .replace(
      /^(tinh|thanh pho|tp|quan|huyen|thi xa|tx|phuong|xa|thi tran|tt|q|h|p)\s+/,
      "",
    )
    .trim();
}

/** Cách viết tắt người Việt hay dùng → tên đầy đủ trong bảng. */
const VIET_TAT: { dau: RegExp; thanh: string }[] = [
  { dau: /\b(tphcm|tp hcm|hcm|sai gon|saigon|sg)\b/g, thanh: " ho chi minh " },
  { dau: /\bha noi\b/g, thanh: " ha noi " },
  { dau: /\b(hn)\b/g, thanh: " ha noi " },
  { dau: /\b(dn|da nang)\b/g, thanh: " da nang " },
];

function apDungVietTat(s: string): string {
  let r = ` ${s} `;
  for (const { dau, thanh } of VIET_TAT) r = r.replace(dau, thanh);
  // "q10", "q 10", "p15", "f15" → "quan 10", "phuong 15". Người Sài Gòn gõ kiểu này
  // rất nhiều ("286/16 tô hiến thành p15 q10") và không tách ra thì mất trắng cả đơn.
  r = r.replace(/\bq\s*(\d{1,2})\b/g, " quan $1 ");
  r = r.replace(/\b[pf]\s*(\d{1,2})\b/g, " phuong $1 ");
  return r.replace(/\s+/g, " ").trim();
}

/**
 * Tìm tên khớp trong chuỗi, trả vị trí khớp CUỐI CÙNG mà vẫn còn TRƯỚC mốc `truoc`
 * (−1 nếu không có). Đòi biên từ hai đầu để "an" không khớp bừa vào "thanh an".
 *
 * Vì sao cần mốc `truoc` chứ không chỉ lấy lần khớp cuối: rất nhiều tỉnh có thành phố
 * trùng tên ("Thành phố Nam Định" thuộc "Nam Định"), nên địa chỉ thật ghi
 * "… Nam Định, Nam Định". Lấy lần khớp cuối cho quận sẽ trúng đúng chỗ đã nhận là
 * tỉnh → bị loại → mất luôn quận, dù chuỗi có đủ thông tin.
 */
function viTriKhop(chuoi: string, ten: string, truoc = Number.MAX_SAFE_INTEGER): number {
  if (!ten) return -1;
  const re = new RegExp(`(?:^|\\s)${ten.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`, "g");
  let cuoi = -1;
  let m: RegExpExecArray | null;
  while ((m = re.exec(chuoi)) !== null) {
    if (m.index < truoc) cuoi = m.index;
    // Lùi con trỏ về NGAY SAU chỗ bắt đầu khớp, không nhảy qua cả đoạn vừa khớp.
    // Mẫu có nuốt dấu cách hai đầu, nên nhảy qua là dấu cách ngăn cách hai lần xuất
    // hiện liền nhau bị ăn mất và lần thứ hai không bao giờ khớp được —
    // "… nam dinh nam dinh" chỉ nhận ra MỘT lần, đúng ca thành phố trùng tên tỉnh.
    re.lastIndex = m.index + 1;
  }
  return cuoi;
}

/**
 * @param diaChi  dòng địa chỉ khách đọc / khách điền trên landing
 * @param cay     cây địa giới lấy từ nhanh_locations
 */
export function doDiaGioi(diaChi: string, cay: NutTinh[]): KetQuaDo {
  const raw = (diaChi ?? "").trim();
  if (!raw || cay.length === 0) return RONG;
  const s = apDungVietTat(chuanHoa(raw));
  if (!s) return RONG;

  // ── TỈNH ──────────────────────────────────────────────────────────────────
  // Chọn tên khớp ở vị trí XA NHẤT về cuối; hòa nhau thì lấy tên DÀI hơn
  // ("nam dinh" phải thắng "dinh" nếu có tỉnh nào tên ngắn trùng đoạn cuối).
  let tinh: NutTinh | null = null;
  let viTriTinh = -1;
  let doDaiTinh = 0;
  for (const t of cay) {
    const ten = boTienTo(t.city);
    const vt = viTriKhop(s, ten);
    if (vt < 0) continue;
    if (vt > viTriTinh || (vt === viTriTinh && ten.length > doDaiTinh)) {
      tinh = t; viTriTinh = vt; doDaiTinh = ten.length;
    }
  }
  // Không thấy tên tỉnh: rất nhiều người viết địa chỉ nội thành mà bỏ luôn tên tỉnh
  // ("468 trần văn giàu, phường tân tạo, bình tân"). Suy ngược từ tên QUẬN/HUYỆN —
  // nhưng CHỈ khi tên quận đó là DUY NHẤT trên cả nước. Có từ 2 tỉnh trở lên cùng tên
  // quận thì bỏ, vì đoán sai tỉnh là giao hàng sang tỉnh khác.
  if (!tinh) {
    const ungVien: { t: NutTinh; vt: number; dai: number }[] = [];
    for (const t of cay) {
      for (const d of t.districts) {
        const tenTran = boTienTo(d.district);   // "7", "binh tan"
        const tenDu = chuanHoa(d.district);      // "quan 7", "quan binh tan"
        // Tên trần quá ngắn (quận số) thì BẮT BUỘC phải khớp cả tiền tố: "7" trần
        // trúng bất kỳ số 7 nào trong địa chỉ, còn "quan 7" thì chắc chắn là quận.
        const ten = tenTran.length < 4 ? tenDu : tenTran;
        const vt = viTriKhop(s, ten);
        if (vt >= 0) ungVien.push({ t, vt, dai: ten.length });
      }
    }
    const tenTinhKhacNhau = new Set(ungVien.map((x) => x.t.cityId));
    if (tenTinhKhacNhau.size !== 1) return RONG;
    tinh = ungVien[0].t;
    viTriTinh = s.length; // coi như tỉnh nằm ở cuối chuỗi
  }
  if (!tinh) return RONG;

  // ── QUẬN/HUYỆN ────────────────────────────────────────────────────────────
  // Chỉ tìm TRONG tỉnh đã chốt, và phải nằm TRƯỚC vị trí tỉnh (địa chỉ đi từ nhỏ
  // đến lớn). Bỏ ràng buộc này thì "Quận Hà Đông, Hà Nội" dễ khớp bậy sang một
  // huyện cùng tên ở đoạn sau.
  let quan: NutTinh["districts"][number] | null = null;
  let viTriQuan = -1;
  let doDaiQuan = 0;
  for (const d of tinh.districts) {
    const ten = boTienTo(d.district);
    const vt = viTriKhop(s, ten, viTriTinh);
    if (vt < 0) continue;
    if (vt > viTriQuan || (vt === viTriQuan && ten.length > doDaiQuan)) {
      quan = d; viTriQuan = vt; doDaiQuan = ten.length;
    }
  }
  if (!quan) {
    return { ...RONG, cityId: tinh.cityId, tenTinh: tinh.city };
  }

  // ── PHƯỜNG/XÃ ─────────────────────────────────────────────────────────────
  // Trong quận đã chốt, và phải nằm TRƯỚC quận.
  let phuong: { wardId: number; ward: string } | null = null;
  let viTriPhuong = -1;
  let doDaiPhuong = 0;
  for (const w of quan.wards) {
    const ten = boTienTo(w.ward);
    const vt = viTriKhop(s, ten, viTriQuan);
    if (vt < 0) continue;
    if (vt > viTriPhuong || (vt === viTriPhuong && ten.length > doDaiPhuong)) {
      phuong = w; viTriPhuong = vt; doDaiPhuong = ten.length;
    }
  }

  return {
    cityId: tinh.cityId,
    districtId: quan.districtId,
    wardId: phuong ? phuong.wardId : null,
    tenTinh: tinh.city,
    tenQuan: quan.district,
    tenPhuong: phuong ? phuong.ward : null,
  };
}
