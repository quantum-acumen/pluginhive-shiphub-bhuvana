import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";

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
        console.error("OpenTelemetry shutdown failed:", error);
    });
});
