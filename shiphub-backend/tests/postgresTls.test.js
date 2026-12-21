import { describe, test, expect } from "@jest/globals";
import {
    mkdtempSync,
    writeFileSync,
    rmSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { getPostgresTlsConfig } from "../config/postgresTls.js";

describe("PostgreSQL TLS configuration", () => {
    test("should not require TLS in local development", () => {
        expect(
            getPostgresTlsConfig({ NODE_ENV: "development" })
        ).toEqual({});
    });

    test("should reject production without a CA certificate path", () => {
        expect(() =>
            getPostgresTlsConfig({ NODE_ENV: "production" })
        ).toThrow("PGSSLROOTCERT is required");
    });

    test("should reject an unreadable CA certificate", () => {
        expect(() =>
            getPostgresTlsConfig({
                NODE_ENV: "production",
                PGSSLROOTCERT: "/invalid/path/ca.pem"
            })
        ).toThrow("Unable to read PostgreSQL CA certificate");
    });

    test("should enable verified TLS with a valid CA certificate", () => {
        const directory = mkdtempSync(
            join(tmpdir(), "shiphub-postgres-tls-")
        );

        try {
            const caPath = join(directory, "ca.pem");
            const certificate = "TEST CA CERTIFICATE";

            writeFileSync(caPath, certificate);

            const config = getPostgresTlsConfig({
                NODE_ENV: "production",
                PGSSLROOTCERT: caPath
            });

            expect(config.ssl.ca).toBe(certificate);
            expect(config.ssl.rejectUnauthorized).toBe(true);
        } finally {
            rmSync(directory, { recursive: true, force: true });
        }
    });
});