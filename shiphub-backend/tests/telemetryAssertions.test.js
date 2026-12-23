import { describe, expect, test } from "@jest/globals";
import {
    assertLogsPresent,
    assertTracesPresent,
    assertMetricsPresent
} from "../scripts/telemetryAssertions.mjs";

describe("Deployment telemetry negative controls", () => {
    test("fails when a service has no correlated logs", () => {
        const found = new Set(["/ecs/shiphub/backend-api"]);
        const groups = [
            "/ecs/shiphub/backend-api",
            "/ecs/shiphub/tracking-service"
        ];

        expect(() => assertLogsPresent(found, groups, "negative-test"))
            .toThrow(/Correlation ID negative-test missing from log groups/);
    });

    test("fails when an expected X-Ray service is missing", () => {
        const found = new Set(["shiphub-order-service"]);
        const services = [
            "shiphub-order-service",
            "shiphub-tracking-service"
        ];

        expect(() => assertTracesPresent(found, services))
            .toThrow(/Missing services in correlated X-Ray traces/);
    });

    test("fails when a required CloudWatch metric is missing", () => {
        const found = new Set(["shiphub_orders_created_total"]);
        const metrics = [
            { name: "shiphub_orders_created_total" },
            { name: "shiphub_tracking_events_processed_total" }
        ];

        expect(() => assertMetricsPresent(found, metrics))
            .toThrow(/Missing fresh CloudWatch metric datapoints/);
    });

    test("passes when all expected telemetry is present", () => {
        expect(() => assertLogsPresent(
            new Set(["logs-a", "logs-b"]),
            ["logs-a", "logs-b"],
            "positive-test"
        )).not.toThrow();

        expect(() => assertTracesPresent(
            new Set(["service-a", "service-b"]),
            ["service-a", "service-b"]
        )).not.toThrow();

        expect(() => assertMetricsPresent(
            new Set(["metric-a", "metric-b"]),
            [{ name: "metric-a" }, { name: "metric-b" }]
        )).not.toThrow();
    });
});
