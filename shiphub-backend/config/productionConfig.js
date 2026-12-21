export const validateProductionConfig = (env = process.env) => {
    if (env.NODE_ENV !== "production") {
        return;
    }

    const requiredSettings = [
        "FRONTEND_URL",
        "ADMIN_EMAIL",
        "ADMIN_PASSWORD_HASH"
    ];

    const missingSettings = requiredSettings.filter(
        setting => !env[setting]?.trim()
    );

    if (missingSettings.length) {
        throw new Error(
            `Missing production settings: ${missingSettings.join(", ")}`
        );
    }

    let frontendUrl;

    try {
        frontendUrl = new URL(env.FRONTEND_URL);
    } catch {
        throw new Error("FRONTEND_URL must be a valid absolute URL in production");
    }

    const hostname = frontendUrl.hostname
        .toLowerCase()
        .replace(/^\[|\]$/g, "");

    const isLocalhost =
        hostname === "localhost" ||
        hostname.endsWith(".localhost") ||
        hostname === "::1" ||
        /^127\./.test(hostname);

    if (
        !["http:", "https:"].includes(frontendUrl.protocol) ||
        isLocalhost
    ) {
        throw new Error(
            "FRONTEND_URL must be a valid non-localhost HTTP(S) URL in production"
        );
    }
};
