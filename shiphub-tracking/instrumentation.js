import { NodeSDK } from "@opentelemetry/sdk-node";
import writeLog from "./utils/logger.js";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { resourceFromAttributes } from "@opentelemetry/resources";

const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT ||
    "http://localhost:4318/v1/traces";

writeLog("info", "Initializing OpenTelemetry", {
    service: "shiphub-tracking-service",
    endpoint
});

const sdk = new NodeSDK({
    resource: resourceFromAttributes({
        "service.name": "shiphub-tracking-service"
    }),
    traceExporter: new OTLPTraceExporter({ url: endpoint }),
    instrumentations: [getNodeAutoInstrumentations()]
});

try {
    sdk.start();
    writeLog("info", "OpenTelemetry SDK started successfully");
} catch (error) {
    writeLog("error", "OpenTelemetry SDK initialization failed", {
        error: error.message,
        stack: error.stack
    });
}

process.on("SIGTERM", async () => {
    try {
        await sdk.forceFlush();
        await sdk.shutdown();
        writeLog("info", "OpenTelemetry spans flushed and SDK shut down");
    } catch (error) {
        writeLog("error", "OpenTelemetry shutdown failed", {
            error: error.message
        });
    }
});