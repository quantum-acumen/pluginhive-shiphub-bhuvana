import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgresPool from "../config/postgres.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));

const migrate = async () => {
    try {
        const schemaPath = path.join(
            currentDirectory,
            "../database/schema.sql"
        );

        const schema = await fs.readFile(schemaPath, "utf8");

        console.log("Applying PostgreSQL schema...");
        await postgresPool.query(schema);

        console.log("PostgreSQL schema applied successfully.");
        console.log("Applying seller password migration...");

        await postgresPool.query(`
            ALTER TABLE sellers
            ADD COLUMN IF NOT EXISTS password_hash TEXT;
        `);

        console.log("All database migrations completed.");
    } catch (error) {
        console.error("Database migration failed:", error.message);
        process.exitCode = 1;
    } finally {
        await postgresPool.end();
    }
};

migrate();
