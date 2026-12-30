import { Client } from "@opensearch-project/opensearch";

const node = process.env.OPENSEARCH_URL;
const client = node ? new Client({ node }) : null;

const INDEX = "orders";

export const isSearchEnabled = () => Boolean(client);

export const initializeSearchIndex = async () => {
    if (!client) return;

    const exists = await client.indices.exists({
        index: INDEX
    });

    if (!exists.body) {
        await client.indices.create({
            index: INDEX,
            body: {
                mappings: {
                    properties: {
                        id: { type: "keyword" },
                        sellerId: { type: "keyword" },
                        customer: { type: "text" },
                        product: { type: "text" },
                        status: { type: "keyword" },
                        carrier: { type: "keyword" },
                        trackingNumber: { type: "keyword" },
                        createdAt: { type: "date" }
                    }
                }
            }
        });
    }
};

export const searchOrdersByText = async (text, sellerId = null, status = null) => {
    if (!client) {
        throw new Error("OpenSearch is not configured");
    }

    const result = await client.search({
        index: INDEX,
        size: 50,
        body: {
            query: {
                bool: {
                    must: [
                        {
                            multi_match: {
                                query: text,
                                fields: ["customer", "product"],
                                fuzziness: "AUTO"
                            }
                        }
                    ],
                    filter: [
                        ...(sellerId === null ? [] : [{ term: { sellerId: String(sellerId) } }]),
                        ...(status ? [{ term: { status: String(status).toUpperCase() } }] : [])
                    ]
                }
            }
        }
    });

    return result.body.hits.hits.map(hit => ({
        ...hit._source,
        score: hit._score
    }));
};
