const writeLog = (level, message, fields = {}) => {
    const entry = {
        timestamp: new Date().toISOString(),
        level,
        service: "tracking-service",
        message,
        ...Object.fromEntries(
            Object.entries(fields).filter(([, value]) => value !== undefined)
        )
    };

    const output = JSON.stringify(entry);

    if (level === "error") {
        console.error(output);
    } else if (level === "warn") {
        console.warn(output);
    } else {
        console.log(output);
    }
};

export default writeLog;
