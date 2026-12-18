import "dotenv/config";

const isProduction = process.env.NODE_ENV === "production";

const resolveMongoUri = (envName, localFallback) => {
    const uri = process.env[envName] ||
        (isProduction ? "" : localFallback);

    if (!uri) {
        throw new Error(`${envName} is required in production`);
    }

    let parsedUri;

    try {
        parsedUri = new URL(uri);
    } catch {
        throw new Error(`${envName} must be a valid MongoDB URI`);
    }

    if (!["mongodb:", "mongodb+srv:"].includes(parsedUri.protocol)) {
        throw new Error(`${envName} must use mongodb:// or mongodb+srv://`);
    }

    if (
        isProduction &&
        ["localhost", "127.0.0.1", "::1"].includes(
            parsedUri.hostname.toLowerCase()
        )
    ) {
        throw new Error(`${envName} must not use localhost in production`);
    }

    return uri;
};

export const MONGO_URI = resolveMongoUri(
    "MONGO_URI",
    "mongodb://127.0.0.1:27017/shiphub_tracking"
);

export const ORDER_MONGO_URI = resolveMongoUri(
    "ORDER_MONGO_URI",
    "mongodb://127.0.0.1:27017/shiphub"
);
