export function assertLogsPresent(found, groups, correlationId) {
    const missing = groups.filter(group => !found.has(group));
    if (missing.length) {
        throw new Error(
            `Correlation ID ${correlationId} missing from log groups: ${missing.join(", ")}`
        );
    }
}

export function assertTracesPresent(found, services) {
    const missing = services.filter(service => !found.has(service));
    if (missing.length) {
        throw new Error(
            `Missing services in correlated X-Ray traces: ${missing.join(", ")}`
        );
    }
}

export function assertMetricsPresent(found, metrics) {
    const missing = metrics.filter(metric => !found.has(metric.name));
    if (missing.length) {
        throw new Error(
            `Missing fresh CloudWatch metric datapoints: ${missing.map(metric => metric.name).join(", ")}`
        );
    }
}
