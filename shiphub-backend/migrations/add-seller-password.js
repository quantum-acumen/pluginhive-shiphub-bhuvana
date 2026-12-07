
import postgresPool from "../config/postgres.js";

const migrate = async () => {
    try {
        await postgresPool.query(`
            ALTER TABLE sellers
            ADD COLUMN IF NOT EXISTS password_hash TEXT;
        `);

        console.log("Migration completed: password_hash column is ready.");
    } catch (error) {
        console.error("Seller password migration failed:", error.message);
        process.exitCode = 1;
    } finally {
        await postgresPool.end();
    }
};

migrate();
