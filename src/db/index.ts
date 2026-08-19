import { drizzle, NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

// Giữ 1 pool duy nhất qua các lần hot-reload ở dev
const globalForDb = globalThis as unknown as { pool?: Pool };

const pool =
  globalForDb.pool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    // 5 quá mỏng cho cả đội dùng cùng lúc: lên đơn Nhanh ôm kết nối suốt lời gọi mạng,
    // chỉ vài người bấm cùng lúc là hết chỗ và mọi trang khác treo theo. Postgres trên
    // máy chủ cho 30 kết nối (đang dùng ~7) nên 10 vẫn còn dư nhiều cho việc khác.
    max: 10,
    // Neon cắt kết nối nhàn rỗi ở phía nó. Không có 3 mốc dưới đây thì pool giữ lại
    // socket đã chết và trả nó cho truy vấn tiếp theo → lỗi "Connection terminated
    // unexpectedly" ngẫu nhiên giữa giờ làm; còn truy vấn kẹt thì treo vô hạn (nguy
    // hiểm nhất ở lên đơn Nhanh vì transaction đang ôm advisory lock theo lead).
    connectionTimeoutMillis: 10_000, // chờ lấy kết nối
    idleTimeoutMillis: 30_000, // tự đóng trước khi Neon đóng
    statement_timeout: 30_000, // truy vấn treo -> hủy, không giữ lock mãi
    // LƯỚI ĐỠ CUỐI: `statement_timeout` KHÔNG giết được kết nối đang "idle in
    // transaction" — đúng trạng thái lúc lên đơn Nhanh (transaction mở, đang chờ mạng).
    // Không có mốc này thì một lời gọi treo giữ kết nối + advisory lock vĩnh viễn.
    // Đặt 40s > hạn chờ 25s của lời gọi Nhanh: đường bình thường luôn tự thoát trước,
    // mốc này chỉ nổ khi hạn chờ kia vì lý do nào đó không ăn.
    idle_in_transaction_session_timeout: 40_000,
  });

if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });
export { schema };
