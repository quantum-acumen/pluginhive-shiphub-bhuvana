const API_URL = import.meta.env.VITE_API_URL;

interface GraphQLError {
    message: string;
}

interface GraphQLResponse<T> {
    data?: T;
    errors?: GraphQLError[];
}

export async function graphqlRequest<T = Record<string, unknown>>(
    query: string,
    variables: Record<string, unknown> = {}
): Promise<T> {
    const token = sessionStorage.getItem("shiphub_token");

    const response = await fetch(`${API_URL}/graphql`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ query, variables })
    });

    const result = await response.json() as GraphQLResponse<T>;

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