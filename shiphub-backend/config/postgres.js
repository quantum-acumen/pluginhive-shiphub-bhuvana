import pg from "pg";
import dotenv from "dotenv";
import { readFileSync } from "node:fs";
import writeLog from "../utils/logger.js";
import { getPostgresTlsConfig } from "./postgresTls.js";
dotenv.config();

const { Pool } = pg;

const password = process.env.PG_PASSWORD ||
    (process.env.PG_PASSWORD_FILE
        ? readFileSync(process.env.PG_PASSWORD_FILE, "utf8").trim()
        : undefined);

const postgresConfig = {
    host: process.env.PG_HOST,
    port: Number(process.env.PG_PORT),
    database: process.env.PG_DATABASE,
    user: process.env.PG_USER,
    password,
    idleTimeoutMillis: 300000,
    ...getPostgresTlsConfig()
};

const postgresPool = new Pool(postgresConfig);

const validatePostgresConfig = () => {
    const required = ["host", "database", "user", "password"];

    for (const field of required) {
        if (!postgresConfig[field]) {
            throw new Error(`PostgreSQL ${field} is not configured`);
        }
    }

    if (process.env.NODE_ENV === "production") {
        if (
            ["localhost", "127.0.0.1", "::1"].includes(
                postgresConfig.host.toLowerCase()
            )
        ) {
            throw new Error(
                "PG_HOST must not use localhost in production"
            );
        }

        if (
            !Number.isInteger(postgresConfig.port) ||
            postgresConfig.port < 1 ||
            postgresConfig.port > 65535
        ) {
            throw new Error("Invalid PG_PORT configuration");
        }
    }
};

export const connectPostgres = async () => {
    try {
        validatePostgresConfig();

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