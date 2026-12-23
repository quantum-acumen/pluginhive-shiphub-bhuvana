import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { resourceFromAttributes } from "@opentelemetry/resources";
import writeLog from "./utils/logger.js";

const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
let sdk;

if (endpoint) {
    sdk = new NodeSDK({
        resource: resourceFromAttributes({
            "service.name": process.env.OTEL_SERVICE_NAME || "shiphub-order-service"
        }),
        traceExporter: new OTLPTraceExporter({
            url: endpoint
        }),
        instrumentations: [
            getNodeAutoInstrumentations()
        ]
    });

    sdk.start();
}

process.on("SIGTERM", () => {
    if (sdk) {
        sdk.shutdown().catch(error => {
            writeLog("error", "OpenTelemetry shutdown failed", {
                error: error.message
            });
        });
    }
});