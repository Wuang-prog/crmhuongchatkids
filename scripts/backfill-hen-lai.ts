/**
 * ── VÁ MỘT LẦN: MỐC HẸN GỌI LẠI BỊ HỎNG ─────────────────────────────────────────────
 *
 * VÌ SAO CẦN: audit 04/08/2026 trên DB thật phát hiện hai nhóm dữ liệu hỏng đối xứng
 * nhau, cùng làm lead biến mất hoặc làm số liệu sai:
 *
 *   (A) 13/13 lead status `hen_lai` có `hen_lai_at = NULL`.
 *       `orderNeedCall` chỉ nhận `hen_lai` KÈM mốc đã tới giờ → 13 khách này tàng hình
 *       khỏi tab "Cần gọi", khỏi badge sidebar, khỏi card "Hẹn gọi tới hạn" và khỏi bộ
 *       lọc "Quá hẹn". Không màn hình nào trong CRM đưa chúng trở lại — khách hẹn gọi
 *       lại rồi không bao giờ được gọi.
 *
 *   (B) 4 lead status `dang_goi` VẪN CÒN `hen_lai_at` (mốc mồ côi từ lần hẹn trước).
 *       Bộ lọc/báo cáo theo "ngày hẹn gọi lại" đếm nhầm chúng vào nhóm đang hẹn.
 *
 * Route `/api/leads/[id]/status` đã được vá để không đẻ thêm dữ liệu kiểu này nữa
 * (bắt buộc có mốc khi vào `hen_lai`; xoá mốc khi rời `hen_lai`). Script này chỉ dọn
 * phần TỒN ĐỌNG, chạy ĐÚNG MỘT LẦN.
 *
 * CHẠY:
 *   npx tsx scripts/backfill-hen-lai.ts <đường-dẫn-file-env>            # DRY-RUN (chỉ in ra)
 *   npx tsx scripts/backfill-hen-lai.ts <đường-dẫn-file-env> --apply    # ghi thật
 *
 * AN TOÀN:
 *  - Mặc định DRY-RUN. Không có `--apply` thì tuyệt đối không ghi gì.
 *  - Toàn bộ nằm trong 1 transaction: lỗi giữa chừng là rollback sạch.
 *  - Chạy lại được: lần 2 sẽ không tìm thấy dòng nào để sửa (điều kiện WHERE tự loại).
 *  - KHÔNG đụng `updated_at`. Cột đó là đồng hồ "bỏ quên >24h" của `dang_goi`
 *    (STALE_CALL_HOURS trong src/lib/call-queue.ts); chạm vào là 34 lead đang bị bỏ
 *    quên bỗng "tươi mới" và lại chìm thêm 24 giờ nữa.
 *  - Mốc mới = now() + 2 giờ, tính TRONG POSTGRES (timestamptz, không lệ thuộc múi giờ
 *    máy chạy script) — khớp đúng mặc định +2 giờ mà UI gợi ý.
 */
import dotenv from "dotenv";
import { Pool } from "pg";

dotenv.config({ path: process.argv[2] || ".env" });

const APPLY = process.argv.includes("--apply");
const DB_URL = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;

const GHI_CHU_THIEU_MOC =
  "Hệ thống bù mốc hẹn: lead ở trạng thái 'Hẹn lại' nhưng KHÔNG có giờ hẹn nên đã biến " +
  "mất khỏi mọi hàng cần gọi. Đặt tạm giờ hẹn = 2 giờ kể từ lúc vá dữ liệu — hãy mở lead, " +
  "xác nhận lại với khách và chỉnh đúng giờ hẹn.";

const GHI_CHU_MOC_MO_COI =
  "Hệ thống dọn dữ liệu: lead KHÔNG còn ở trạng thái 'Hẹn lại' nhưng vẫn giữ giờ hẹn cũ " +
  "(mốc mồ côi) làm bộ lọc/báo cáo theo ngày hẹn đếm nhầm. Đã xoá giờ hẹn, trạng thái lead " +
  "giữ nguyên.";

async function main() {
  if (!DB_URL) {
    console.error("Thiếu DATABASE_URL (hoặc DATABASE_URL_UNPOOLED) trong file env.");
    process.exit(1);
  }

  const pool = new Pool({ connectionString: DB_URL });
  const client = await pool.connect();

  try {
    // ── Xem trước: chính xác những dòng sắp đụng vào ────────────────────────────────
    const thieuMoc = await client.query<{
      id: number;
      name: string;
      phone: string;
      assigned_to: number | null;
    }>(
      `select id, name, phone, assigned_to
         from leads
        where status = 'hen_lai' and hen_lai_at is null
        order by id`,
    );
    const mocMoCoi = await client.query<{
      id: number;
      status: string;
      hen_lai_at: Date;
    }>(
      `select id, status, hen_lai_at
         from leads
        where status <> 'hen_lai' and hen_lai_at is not null
        order by id`,
    );

    console.log(
      `\n(A) Lead 'hen_lai' THIẾU mốc hẹn: ${thieuMoc.rowCount} → sẽ đặt hen_lai_at = now() + 2 giờ`,
    );
    for (const r of thieuMoc.rows) {
      console.log(
        `    #${r.id}  ${r.name} · ${r.phone} · chủ: ${r.assigned_to ?? "KHÔNG CÓ"}`,
      );
    }
    console.log(
      `\n(B) Lead KHÁC 'hen_lai' còn mốc MỒ CÔI: ${mocMoCoi.rowCount} → sẽ xoá hen_lai_at`,
    );
    for (const r of mocMoCoi.rows) {
      console.log(
        `    #${r.id}  status=${r.status} · hen_lai_at=${r.hen_lai_at.toISOString()}`,
      );
    }

    if (!APPLY) {
      console.log(
        "\nDRY-RUN — chưa ghi gì. Thêm cờ --apply để thực hiện thật.\n" +
          "  npx tsx scripts/backfill-hen-lai.ts <file-env> --apply\n",
      );
      return;
    }

    // ── Ghi thật ───────────────────────────────────────────────────────────────────
    await client.query("begin");

    // (A) Bù mốc hẹn. Mốc tính trong Postgres để không lệ thuộc giờ máy chạy script.
    // KHÔNG set updated_at (xem chú thích đầu file).
    const buMoc = await client.query<{ id: number }>(
      `update leads
          set hen_lai_at = now() + interval '2 hours'
        where status = 'hen_lai' and hen_lai_at is null
        returning id`,
    );
    if (buMoc.rowCount) {
      await client.query(
        `insert into lead_activities (lead_id, user_id, type, content)
         select id, null::int, 'note'::activity_type, $2::text
           from unnest($1::int[]) as t(id)`,
        [buMoc.rows.map((r) => r.id), GHI_CHU_THIEU_MOC],
      );
    }

    // (B) Xoá mốc mồ côi.
    const xoaMoc = await client.query<{ id: number }>(
      `update leads
          set hen_lai_at = null
        where status <> 'hen_lai' and hen_lai_at is not null
        returning id`,
    );
    if (xoaMoc.rowCount) {
      await client.query(
        `insert into lead_activities (lead_id, user_id, type, content)
         select id, null::int, 'note'::activity_type, $2::text
           from unnest($1::int[]) as t(id)`,
        [xoaMoc.rows.map((r) => r.id), GHI_CHU_MOC_MO_COI],
      );
    }

    await client.query("commit");
    console.log(
      `\nXONG · đã bù mốc cho ${buMoc.rowCount} lead, xoá mốc mồ côi của ${xoaMoc.rowCount} lead.` +
        `\nMỗi lead đều có 1 dòng nhật ký giải thích. Nhắc sale mở lại từng lead ở nhóm (A) để chỉnh đúng giờ hẹn.\n`,
    );
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error("backfill-hen-lai LỖI:", e);
  process.exit(1);
});
