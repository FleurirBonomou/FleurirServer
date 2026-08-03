import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg"

const db = drizzle(
    process.env.TEST ? process.env.TEST_DATABASE_URL! : process.env.DATABASE_URL!,
);

export { db }
