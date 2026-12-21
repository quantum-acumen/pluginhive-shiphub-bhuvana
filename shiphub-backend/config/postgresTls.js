import { readFileSync } from "node:fs";

export const getPostgresTlsConfig = (env = process.env) => {
    if (env.NODE_ENV !== "production") {
        return {};
    }

    const caPath = env.PGSSLROOTCERT;

    if (!caPath) {
        throw new Error(
            "PGSSLROOTCERT is required in production for verified PostgreSQL TLS"
        );
    }

    let ca;

    try {
        ca = readFileSync(caPath, "utf8");
    } catch {
        throw new Error(
            "Unable to read PostgreSQL CA certificate at PGSSLROOTCERT"
        );
    }

    if (!ca.trim()) {
        throw new Error("PostgreSQL CA certificate file is empty");
    }

    return {
        ssl: {
            ca,
            rejectUnauthorized: true
        }
    };
};