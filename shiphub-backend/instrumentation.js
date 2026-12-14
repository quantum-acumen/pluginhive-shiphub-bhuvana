import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import writeLog from "./utils/logger.js";
import {
    diag,
    DiagConsoleLogger,
    DiagLogLevel
} from "@opentelemetry/api";
diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.DEBUG);
const sdk = new NodeSDK({
    serviceName: "shiphub-order-service",
    traceExporter: new OTLPTraceExporter({
        url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT ||
            "http://localhost:4318/v1/traces"
    }),
    instrumentations: [
        getNodeAutoInstrumentations()
    ]
});

sdk.start();

process.on("SIGTERM", () => {
    sdk.shutdown().catch(error => {
        writeLog("error", "OpenTelemetry shutdown failed", {
            error: error.message
        });
    });
});
