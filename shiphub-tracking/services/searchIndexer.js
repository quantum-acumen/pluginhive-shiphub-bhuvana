import { Client } from "@opensearch-project/opensearch";
import { searchIndexLagSeconds } from "../utils/metrics.js";
import { OrderStatusView } from "../config/orderDb.js";

const client = process.env.OPENSEARCH_URL
    ? new Client({
        node: process.env.OPENSEARCH_URL
    })
    : null;

const INDEX = "orders";

export const initializeSearchIndex = async () => {
    if (!client) {
        return false;
    }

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

    return true;
};

export const indexOrderEvent = async (event) => {
    if (!client) {
        return false;
    }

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

    Object.keys(document).forEach((key) => {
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

    return true;
};

export const backfillOrderStatusViews = async () => {
    if (!client) {
        return 0;
    }

    let indexed = 0;
    let operations = [];
    const flush = async () => {
        if (!operations.length) return;

        const response = await client.bulk({ body: operations, refresh: true });
        if (response.body.errors) {
            throw new Error("OpenSearch returned errors while backfilling order projections");
        }
        operations = [];
    };

    const cursor = OrderStatusView.find({}).lean().cursor();
    for await (const order of cursor) {
        const document = {
            id: order.orderId,
            sellerId: String(order.sellerId),
            customer: order.customer,
            product: order.product,
            status: order.orderStatus,
            carrier: order.carrier,
            trackingNumber: order.trackingNumber,
            createdAt: order.orderCreatedAt
        };
        Object.keys(document).forEach(key => {
            if (document[key] === undefined || document[key] === null) {
                delete document[key];
            }
        });

        operations.push(
            { update: { _index: INDEX, _id: order.orderId } },
            { doc: document, doc_as_upsert: true }
        );
        indexed += 1;

        if (operations.length >= 1000) {
            await flush();
        }
    }

    await flush();
    return indexed;
};
