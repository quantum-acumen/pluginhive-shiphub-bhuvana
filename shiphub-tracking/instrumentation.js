
import { NodeSDK } from "@opentelemetry/sdk-node";
import writeLog from "./utils/logger.js";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { resourceFromAttributes } from "@opentelemetry/resources";

const sdk = new NodeSDK({
    resource: resourceFromAttributes({
        "service.name": "shiphub-tracking-service"
    }),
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
