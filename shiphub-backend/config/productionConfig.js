//It ensures Required admin and frontend configuration exist, Frontend URL is valid., Production does not accidentally point to localhost.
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
        throw new Error("FRONTEND_URL must be a valid URL in production");
    }

    if (["localhost", "127.0.0.1", "::1"].includes(frontendUrl.hostname)) {
        throw new Error("FRONTEND_URL must not point to localhost in production");
    }
};
