import { Client } from "@opensearch-project/opensearch";
import { searchIndexLagSeconds } from "../utils/metrics.js";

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

export const indexOrderEvent = async (event) => {
    const data = event.data;

    const document = {
        id: data.orderId,
        sellerId: String(data.sellerId),
        customer: data.customer,
        product: data.product,
        status: data.orderStatus,
        carrier: data.carrier,
        trackingNumber: data.trackingNumber,
        createdAt: data.createdAt || event.occurredAt
    };

    // Remove undefined fields so partial events don't erase
    // fields already indexed from earlier events.
    Object.keys(document).forEach(key => {
        if (document[key] === undefined) {
            delete document[key];
        }
    });

    await client.update({
        index: INDEX,
        id: data.orderId,
        body: {
            doc: document,
            doc_as_upsert: true
        },
        refresh: true
    });

    const lagSeconds = Math.max(
        0,
        (Date.now() - Date.parse(event.occurredAt)) / 1000
    );

    searchIndexLagSeconds.set(lagSeconds);
};