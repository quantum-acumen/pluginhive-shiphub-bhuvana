import { createClient } from "redis";
import { createHash } from "node:crypto";
import writeLog from "../utils/logger.js";
const PREFIX = "shiphub:rates:v1:";
const TTL_SECONDS = 300;

let redis;
let connectionPromise;
const redisUrl = process.env.REDIS_URL;

const createRedisClient = () => {
    const client = createClient({
        url: redisUrl,
        socket: {
            connectTimeout: 1000,
            reconnectStrategy: retries =>
                retries > 2 ? false : Math.min(retries * 200, 500)
        }
    });
    client.on("error", error => {
        writeLog("warn", "Redis unavailable", {
            error: error.message
        });
    });

    client.on("end", () => {
        if (redis === client) {
            connectionPromise = null;
        }
    });

    return client;
};

const getRedis = async () => {
    if (!redisUrl) {
        throw new Error("Redis caching is not configured");
    }
    if (!redis || !redis.isOpen) {
        redis = createRedisClient();

        const client = redis;
        connectionPromise = client.connect().catch(error => {
            if (redis === client) { //still refering to client
                connectionPromise = null;
                redis = null;
            }
            try {
                client.destroy(); //closes
            }catch {
                // Client may already be closed.
            }
            throw error;
        });
    }
    if (connectionPromise) {
        await connectionPromise;
    }
    if (!redis?.isReady) {
        throw new Error("Redis is not ready");
    }
    return redis;
};
const stableStringify = value => {
    if (Array.isArray(value)) {
        return `[${value.map(stableStringify).join(",")}]`;
    }

    if (value && typeof value === "object") {
        return `{${Object.keys(value).sort().map(
            key => `${JSON.stringify(key)}:${stableStringify(value[key])}`
        ).join(",")}}`;
    }

    return JSON.stringify(value);
};
export const buildRateCacheKey = shipment => {
    const normalized = {
        ...shipment,
        allowedCarrierCodes: [  //override
            ...(shipment.allowedCarrierCodes || [])
        ].sort()
    };
    const hash = createHash("sha256")
        .update(stableStringify(normalized))
        .digest("hex");
    return `${PREFIX}${hash}`;
};
export const getCachedRates = async shipment => {
    const client = await getRedis();  // checks redis connection if not connect
    const value = await client.get(buildRateCacheKey(shipment));
    return value ? JSON.parse(value) : null;
};
export const setCachedRates = async (shipment, result) => {
    const client = await getRedis();
    await client.set(
        buildRateCacheKey(shipment),
        JSON.stringify(result),
        { EX: TTL_SECONDS }
    );
};

export const invalidateRateCache = async () => {
    try {
        const client = await getRedis();

        for await (const batch of client.scanIterator({
            MATCH: `${PREFIX}*`,
            COUNT: 100
        })) {
            if (batch.length) {
                await client.del(batch);
            }
        }

        writeLog("info", "Rate cache invalidated");
    } catch (error) {
        writeLog("warn", "Rate cache invalidation unavailable", {
            error: error.message
        });
    }
};

export const closeRateCacheConnection = async () => {
    const client = redis;

    redis = null;
    connectionPromise = null;

    if (!client) return;

    try {
        if (client.isOpen) {
            await client.quit();
        } else {
            client.destroy();
        }
    } catch (error) {
        writeLog("warn", "Rate cache connection cleanup failed", {
            error: error.message
        });

        if (client.isOpen) {
            client.destroy();
        }
    }
};
