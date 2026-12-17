import { Client } from "@opensearch-project/opensearch";

const client = new Client({
    node: process.env.OPENSEARCH_URL || "http://localhost:9200"
});

const INDEX = "orders";

export const initializeSearchIndex = async () => {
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

export const searchOrdersByText = async (text, sellerId) => {
    const result = await client.search({
        index: INDEX,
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
                        {
                            term: {
                                sellerId: String(sellerId)
                            }
                        }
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