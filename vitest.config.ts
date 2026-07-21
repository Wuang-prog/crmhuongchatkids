import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Test logic THUẦN (không DB, không mạng): tiền/múi giờ/SĐT/map trạng thái.
// - alias "@" → src (khớp tsconfig paths).
// - stub "server-only": ở môi trường node (không có điều kiện react-server), package
//   server-only THROW khi import → alias về module rỗng để test import được lib.
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./test/server-only-stub.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    globals: true,
    include: ["src/**/*.test.ts"],
  },
});
