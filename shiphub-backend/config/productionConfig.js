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

};
