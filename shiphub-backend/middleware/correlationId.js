import { randomUUID } from "node:crypto";

const correlationIdMiddleware = (req, res, next) => {
    const incomingId = req.get("x-correlation-id");

    // Accept only safe, reasonably sized correlation IDs.
    const isValid =
        typeof incomingId === "string" &&
        /^[a-zA-Z0-9._-]{1,128}$/.test(incomingId);

    req.correlationId = isValid
        ? incomingId
        : randomUUID();

    res.setHeader("x-correlation-id", req.correlationId);

    console.log(JSON.stringify({
        service: "order-service",
        method: req.method,
        path: req.path,
        correlationId: req.correlationId
    }));

    next();
};

export default correlationIdMiddleware;