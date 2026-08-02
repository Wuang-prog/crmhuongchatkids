/**
 * Sync ĐẦY ĐỦ địa giới 3 cấp (Tỉnh → Quận/Huyện → Phường/Xã) từ Nhanh vào
 * `nhanh_locations`, để dialog Lên đơn chọn được tới cấp Phường/Xã.
 *
 * Vì sao cần: bảng này từng chỉ có 657 dòng (nạp tay) trong khi VN có ~10.000 xã →
 * sale chọn xong Quận/Huyện thì danh sách Phường/Xã trống hoặc trả vài xã lạc → KHÔNG
 * đẩy đơn sang hãng vận chuyển được (Nhanh bắt đủ 3 cấp).
 *
 * Nguồn: API v2 `shipping/location` với { type: CITY | DISTRICT | WARD, parentId }.
 * Chạy: npx tsx scripts/sync-nhanh-locations.ts   (cần env NHANH_* — xem .env.local)
 * An toàn chạy lại: xoá sạch rồi nạp lại trong 1 transaction.
 */
import dotenv from "dotenv";
import { Pool } from "pg";

// Nạp env: mặc định .env; truyền đường dẫn khác qua tham số 1 để chạy với env prod.
//   npx tsx scripts/sync-nhanh-locations.ts /duong/dan/.env.prod
dotenv.config({ path: process.argv[2] || ".env" });

type Node = { id: number; parentId: number; name: string };

const APP_ID = process.env.NHANH_APP_ID;
const TOKEN = process.env.NHANH_ACCESS_TOKEN;
const BIZ = process.env.NHANH_BUSINESS_ID;
const DB_URL = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Gọi 1 cấp địa giới. Nhanh chặn khi gọi dồn và trả HTML (không phải JSON) → phải THỬ
 * LẠI, không được coi là "quận này không có xã" rồi ghi thiếu dữ liệu.
 */
async function fetchLocations(
  type: "CITY" | "DISTRICT" | "WARD",
  parentId?: number,
  tries = 5,
): Promise<Node[]> {
  const body = new URLSearchParams({
    version: "2.0",
    appId: String(APP_ID),
    businessId: String(BIZ),
    accessToken: String(TOKEN),
    data: JSON.stringify(parentId === undefined ? { type } : { type, parentId }),
  });
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const res = await fetch("https://pos.open.nhanh.vn/api/shipping/location", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      const text = await res.text();
      if (text.trimStart().startsWith("<")) throw new Error("HTML (bị chặn tốc độ)");
      const json = JSON.parse(text) as {
        code?: number;
        errorCode?: string;
        data?: Node[] | { lockedSeconds?: number; unlockedAt?: number };
      };
      // ERR_429: Nhanh KHOÁ endpoint hàng GIỜ (đo thật: 95 phút sau khi bắn ~700 request
      // dồn). Thử lại là vô ích và càng kéo dài khoá → dừng NGAY, báo giờ mở khoá.
      if (json.errorCode === "ERR_429") {
        const d = json.data as { lockedSeconds?: number; unlockedAt?: number } | undefined;
        const mo = d?.unlockedAt
          ? new Intl.DateTimeFormat("vi-VN", {
              timeZone: "Asia/Ho_Chi_Minh",
              dateStyle: "short",
              timeStyle: "short",
            }).format(d.unlockedAt * 1000)
          : "không rõ";
        throw new Error(
          `Nhanh KHOÁ API (rate limit) — mở lại lúc ${mo} (còn ~${Math.round((d?.lockedSeconds ?? 0) / 60)} phút). Chạy lại sau đó.`,
        );
      }
      if (json.code !== 1 || !Array.isArray(json.data)) return [];
      return json.data;
    } catch (e) {
      // Bị khoá thì dừng luôn, không đốt thêm lượt gọi.
      if (e instanceof Error && e.message.startsWith("Nhanh KHOÁ API")) throw e;
      if (attempt === tries) {
        throw new Error(
          `Lấy ${type}${parentId ? ` (parent ${parentId})` : ""} thất bại sau ${tries} lần: ${
            e instanceof Error ? e.message : e
          }`,
        );
      }
      await sleep(attempt * 800); // lùi dần: 0.8s, 1.6s, 2.4s…
    }
  }
  return [];
}

/**
 * Gọi tuần tự có nghỉ giữa các lượt. KHÔNG chạy song song: bắn ~700 request dồn đã làm
 * Nhanh khoá endpoint 95 PHÚT (ERR_429). Chậm mà chắc — cả nước ~700 quận/huyện,
 * 250ms/lượt ≈ 3 phút, chạy 1 lần rồi thôi.
 */
const GAP_MS = 250;
async function mapSlow<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  for (const it of items) {
    out.push(await fn(it));
    await sleep(GAP_MS);
  }
  return out;
}

async function main() {
  if (!APP_ID || !TOKEN || !BIZ) throw new Error("Thiếu env NHANH_*");
  if (!DB_URL) throw new Error("Thiếu DATABASE_URL");

  console.log("Đang lấy Tỉnh/Thành…");
  const cities = await fetchLocations("CITY");
  console.log(`  ${cities.length} tỉnh/thành`);

  console.log("Đang lấy Quận/Huyện…");
  const districtsPerCity = await mapSlow(cities, (c) =>
    fetchLocations("DISTRICT", c.id),
  );
  const districts = districtsPerCity.flat();
  console.log(`  ${districts.length} quận/huyện`);

  console.log("Đang lấy Phường/Xã (lâu nhất)…");
  let done = 0;
  const wardsPerDistrict = await mapSlow(districts, async (d) => {
    const w = await fetchLocations("WARD", d.id);
    if (++done % 100 === 0) console.log(`  …${done}/${districts.length} quận/huyện`);
    return w;
  });

  // Dựng dòng: mỗi xã 1 dòng "Xã, Quận, Tỉnh" (đúng định dạng getNhanhLocationTree đọc)
  const cityName = new Map(cities.map((c) => [c.id, c.name]));
  const rows: { cityId: number; districtId: number; wardId: number; location: string }[] =
    [];
  districts.forEach((d, i) => {
    const city = cityName.get(d.parentId) ?? "";
    for (const w of wardsPerDistrict[i]) {
      rows.push({
        cityId: d.parentId,
        districtId: d.id,
        wardId: w.id,
        location: `${w.name}, ${d.name}, ${city}`,
      });
    }
  });
  console.log(`Tổng ${rows.length} phường/xã — đang ghi DB…`);
  if (rows.length < 5000) {
    throw new Error(
      `Chỉ lấy được ${rows.length} xã — NGỜ THIẾU DỮ LIỆU, dừng để không xoá mất bảng cũ.`,
    );
  }

  const pool = new Pool({
    connectionString: DB_URL,
    ssl: { rejectUnauthorized: false },
  });
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("delete from nhanh_locations");
    const CHUNK = 1000;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const part = rows.slice(i, i + CHUNK);
      const values: unknown[] = [];
      const tuples = part.map((r, k) => {
        values.push(r.cityId, r.districtId, r.wardId, r.location);
        const b = k * 4;
        return `($${b + 1},$${b + 2},$${b + 3},$${b + 4})`;
      });
      await client.query(
        `insert into nhanh_locations (city_id, district_id, ward_id, location) values ${tuples.join(",")}`,
        values,
      );
    }
    await client.query("commit");
    const n = await client.query("select count(*)::int as n from nhanh_locations");
    console.log(`✓ Xong — nhanh_locations: ${n.rows[0].n} dòng`);
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error("LỖI:", e instanceof Error ? e.message : e);
  process.exit(1);
});
