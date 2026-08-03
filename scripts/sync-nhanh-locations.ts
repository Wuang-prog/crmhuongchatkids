/**
 * Sync ĐẦY ĐỦ địa giới 3 cấp (Tỉnh → Quận/Huyện → Phường/Xã) từ Nhanh vào
 * `nhanh_locations`, để dialog Lên đơn chọn được tới cấp Phường/Xã.
 *
 * DÙNG API v3 (`/v3.0/shipping/location`) — v2 sẽ bị Nhanh tắt 30/11/2026 và cũng
 * chặn tốc độ rất gắt (từng khoá 95 phút khi gọi dồn). v3 trả CẢ CÂY trong 1 lần gọi
 * theo bộ mã `locationVersion: "v1"` (bộ 3 cấp cũ đang dùng).
 *
 * Chạy: npx tsx scripts/sync-nhanh-locations.ts <đường-dẫn-file-env>
 * An toàn chạy lại: xoá sạch rồi nạp lại trong 1 transaction, có guard tối thiểu 5.000
 * dòng để không xoá mất bảng cũ khi API trả thiếu.
 */
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config({ path: process.argv[2] || ".env" });

const APP_ID = process.env.NHANH_APP_ID;
const BIZ = process.env.NHANH_BUSINESS_ID;
const TOKEN_V3 = process.env.NHANH_ACCESS_TOKEN_V3;
const DB_URL = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

type LocNode = { id: number; name: string; parentId?: number; children?: LocNode[] };

async function postV3(path: string, body: unknown): Promise<unknown> {
  const q = new URLSearchParams({ appId: String(APP_ID), businessId: String(BIZ) });
  const res = await fetch(`https://pos.open.nhanh.vn/v3.0${path}?${q}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: String(TOKEN_V3) },
    body: JSON.stringify(body),
  });
  return res.json();
}

/** Lấy 1 cấp: không truyền parentId = Tỉnh; có = con của node đó. */
async function layCap(parentId?: number): Promise<LocNode[]> {
  const j = (await postV3("/shipping/location", {
    filters: {
      locationVersion: "v1",
      ...(parentId !== undefined ? { parentId } : {}),
    },
  })) as { code?: number; data?: LocNode[] };
  if (j?.code !== 1 || !Array.isArray(j.data)) return [];
  return j.data;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  if (!APP_ID || !BIZ || !TOKEN_V3) throw new Error("Thiếu env NHANH_* (cần token v3)");
  if (!DB_URL) throw new Error("Thiếu DATABASE_URL");

  console.log("Lấy Tỉnh/Thành…");
  const cities = await layCap();
  console.log(`  ${cities.length} tỉnh/thành`);
  if (cities.length === 0) throw new Error("Không lấy được tỉnh/thành — kiểm tra token v3");

  const rows: { cityId: number; districtId: number; wardId: number; location: string }[] =
    [];
  let i = 0;
  for (const city of cities) {
    const districts = await layCap(city.id);
    await sleep(120);
    for (const d of districts) {
      const wards = await layCap(d.id);
      await sleep(120);
      for (const w of wards) {
        rows.push({
          cityId: city.id,
          districtId: d.id,
          wardId: w.id,
          location: `${w.name}, ${d.name}, ${city.name}`,
        });
      }
    }
    if (++i % 10 === 0) console.log(`  …${i}/${cities.length} tỉnh · ${rows.length} xã`);
  }

  console.log(`Tổng ${rows.length} phường/xã — ghi DB…`);
  if (rows.length < 5000) {
    throw new Error(
      `Chỉ lấy được ${rows.length} xã — NGỜ THIẾU DỮ LIỆU, dừng để không xoá mất bảng cũ.`,
    );
  }

  const pool = new Pool({ connectionString: DB_URL, ssl: { rejectUnauthorized: false } });
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("delete from nhanh_locations");
    const CHUNK = 1000;
    for (let k = 0; k < rows.length; k += CHUNK) {
      const part = rows.slice(k, k + CHUNK);
      const values: unknown[] = [];
      const tuples = part.map((r, idx) => {
        values.push(r.cityId, r.districtId, r.wardId, r.location);
        const b = idx * 4;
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
