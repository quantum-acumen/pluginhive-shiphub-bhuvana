import pg from "pg";
import dotenv from "dotenv";
import { readFileSync } from "node:fs";
import writeLog from "../utils/logger.js";
dotenv.config();
const { Pool } = pg;
const password = process.env.PG_PASSWORD ||
    (process.env.PG_PASSWORD_FILE
        ? readFileSync(process.env.PG_PASSWORD_FILE, "utf8").trim()
        : undefined);
const postgresPool = new Pool({
    host: process.env.PG_HOST,
    port: Number(process.env.PG_PORT),
    database: process.env.PG_DATABASE,
    user: process.env.PG_USER,
    password
});
export const connectPostgres = async () => {
    try {
        const client = await postgresPool.connect();
        writeLog("info", "PostgreSQL connected successfully");
        client.release();
    } catch (error) {
        writeLog("error", "PostgreSQL connection failed", {
            error: error.message
        });
        throw error;
    }
};
export default postgresPool;