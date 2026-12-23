import { trace } from "@opentelemetry/api";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import log from "../utils/logger.js";

const correlationIdMiddleware = (req, res, next) => {
    const incomingId = req.get("x-correlation-id");

    const isValid =
        typeof incomingId === "string" &&
        /^[a-zA-Z0-9._-]{1,128}$/.test(incomingId);

    req.correlationId = isValid ? incomingId : randomUUID();

    const activeSpan = trace.getActiveSpan();
    if (activeSpan) {
        activeSpan.setAttribute("correlationId", req.correlationId);
    }
    req.startedAt = performance.now();

    res.setHeader("x-correlation-id", req.correlationId);

    log("info", "HTTP request received", {
        correlationId: req.correlationId,
        method: req.method,
        path: req.path,
        outcome: "STARTED"
    });

    res.on("finish", () => {
        log("info", "HTTP request completed", {
            correlationId: req.correlationId,
            method: req.method,
            path: req.path,
            statusCode: res.statusCode,
            durationMs: Number(
                (performance.now() - req.startedAt).toFixed(2)
            ),
            outcome: res.statusCode >= 500
                ? "FAILED"
                : "COMPLETED"
        });
    });

    next();
};

export default correlationIdMiddleware;