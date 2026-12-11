import { createServer } from "node:http";
import jwt from "jsonwebtoken";
import { io as createClient } from "socket.io-client";
import {
    beforeEach,
    afterEach,
    test,
    expect,
    jest
} from "@jest/globals";

import {
    initializeRealtime,
    emitSellerStatusUpdate
} from "../services/realtimeService.js";

const JWT_SECRET = "test-jwt-secret-with-at-least-32-characters";

let httpServer;
let socketServer;
let serverUrl;
let clients;

const createToken = (sellerId) => {
    return jwt.sign(
        {
            sellerId,
            role: "seller"
        },
        JWT_SECRET,
        {
            algorithm: "HS256",
            expiresIn: "5m"
        }
    );
};

const connectSeller = (sellerId) => {
    const client = createClient(serverUrl, {
        auth: {
            token: createToken(sellerId)
        },
        reconnection: false,
        transports: ["websocket"]
    });

    clients.push(client);

    return new Promise((resolve, reject) => {
        client.once("connect", () => resolve(client));
        client.once("connect_error", reject);
    });
};

beforeEach(async () => {
    process.env.JWT_SECRET = JWT_SECRET;

    clients = [];
    httpServer = createServer();
    socketServer = initializeRealtime(httpServer);

    await new Promise((resolve) => {
        httpServer.listen(0, "127.0.0.1", resolve);
    });

    const address = httpServer.address();
    serverUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
    clients.forEach(client => {
        client.disconnect();
    });

    await new Promise(resolve => {
        socketServer.close(() => {
            if (httpServer.listening) {
                httpServer.close(resolve);
            } else {
                resolve();
            }
        });
    });
});
test("Should reject Socket.IO connections with an invalid token", async () => {
    const client = createClient(serverUrl, {
        auth: {
            token: "invalid-token"
        },
        reconnection: false,
        transports: ["websocket"]
    });

    clients.push(client);

    const error = await new Promise((resolve) => {
        client.once("connect_error", resolve);
    });

    expect(error.message).toBe("Unauthorized");
    expect(client.connected).toBe(false);
});

test("Should send shipment updates only to the correct seller", async () => {
    const sellerA = await connectSeller(101);
    const sellerB = await connectSeller(202);

    const sellerBHandler = jest.fn();

    sellerA.once("shipment:status_updated", () => {});
    sellerB.on("shipment:status_updated", sellerBHandler);

    const sellerAUpdate = new Promise((resolve) => {
        sellerA.once("shipment:status_updated", resolve);
    });

    const payload = {
        orderId: "ORDER-101",
        shipmentId: "SHIPMENT-101",
        orderStatus: "Shipped",
        shipmentStatus: "In Transit",
        trackingNumber: "TRACK-101"
    };

    emitSellerStatusUpdate(101, payload);

    const receivedPayload = await sellerAUpdate;

    expect(receivedPayload).toEqual(payload);

    // Give any incorrectly broadcast event time to reach seller B.
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(sellerBHandler).not.toHaveBeenCalled();
});
