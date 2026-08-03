import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        env: {
            TEST: "true",
            TEST_DATABASE_URL: "postgres://postgres:pgpassword@localhost:5432/FleurirTest"
        },
        include: ["src/**/*.test.ts"]
    }
})