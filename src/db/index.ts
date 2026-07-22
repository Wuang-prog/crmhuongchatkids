import { drizzle, NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// Giữ 1 pool duy nhất qua các lần hot-reload ở dev
const globalForDb = globalThis as unknown as { pool?: Pool };

const pool =
  globalForDb.pool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    // Neon cắt kết nối nhàn rỗi ở phía nó. Không có 3 mốc dưới đây thì pool giữ lại
    // socket đã chết và trả nó cho truy vấn tiếp theo → lỗi "Connection terminated
    // unexpectedly" ngẫu nhiên giữa giờ làm; còn truy vấn kẹt thì treo vô hạn (nguy
    // hiểm nhất ở lên đơn Nhanh vì transaction đang ôm advisory lock theo lead).
    connectionTimeoutMillis: 10_000, // chờ lấy kết nối
    idleTimeoutMillis: 30_000, // tự đóng trước khi Neon đóng
    statement_timeout: 30_000, // truy vấn treo -> hủy, không giữ lock mãi
  });

if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });
export { schema };
