const API_URL = import.meta.env.VITE_API_URL;

interface GraphQLError {
    message: string;
    extensions?: {
        code?: string;
    };
}

interface GraphQLResponse<T> {
    data?: T;
    errors?: GraphQLError[];
}

function handleAuthenticationFailure(isAdminRequest: boolean) {
    const sessionKeys = isAdminRequest
        ? ["shiphub_admin_token", "shiphub_admin"]
        : ["shiphub_token", "shiphub_seller"];

    sessionKeys.forEach(key => sessionStorage.removeItem(key));
    if (window.location.pathname !== "/login") {
        window.location.replace("/login");
    }
}

export async function graphqlRequest<T = Record<string, unknown>>(
    query: string,
    variables: Record<string, unknown> = {},
    tokenOverride?: string
): Promise<T> {
    const token =
        tokenOverride ?? sessionStorage.getItem("shiphub_token");

    const response = await fetch(`${API_URL}/graphql`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ query, variables })
    });

    if (response.status === 401) {
        handleAuthenticationFailure(tokenOverride !== undefined);
        throw new Error("Your session has expired. Please log in again.");
    }

    const result = await response.json() as GraphQLResponse<T>;

    if (result.errors?.some(error => error.extensions?.code === "UNAUTHENTICATED")) {
        handleAuthenticationFailure(tokenOverride !== undefined);
        throw new Error("Your session has expired. Please log in again.");
    }

    if (!response.ok || result.errors?.length) {
        throw new Error(
            result.errors?.[0]?.message || "Request failed"
        );
    }

    if (!result.data) {
        throw new Error("No data returned from server");
    }

    return result.data;
}

export async function apiRequest<T = Record<string, unknown>>(
    path: string,
    options: RequestInit = {},
    tokenOverride?: string
): Promise<T> {
    const token = tokenOverride ?? sessionStorage.getItem("shiphub_token");
    const response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...options.headers
        }
    });

    if (response.status === 401) {
        handleAuthenticationFailure(tokenOverride !== undefined);
        throw new Error("Your session has expired. Please log in again.");
    }

    const result = await response.json().catch(() => ({})) as T & { message?: string };
    if (!response.ok) {
        throw new Error(result.message || "Request failed");
    }

    return result;
}
