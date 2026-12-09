import { Server } from "socket.io";
import jwt from "jsonwebtoken";

let io;

export const initializeRealtime = (httpServer) => {
    io = new Server(httpServer, {
        cors: {
            origin: process.env.FRONTEND_URL || "http://localhost:5173",
            methods: ["GET", "POST"]
        }
    });

    io.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth?.token;

            if (!token || !process.env.JWT_SECRET) {
                return next(new Error("Unauthorized"));
            }

            const decoded = jwt.verify(token, process.env.JWT_SECRET, {
                algorithms: ["HS256"]
            });

            if (
                decoded.role !== "seller" ||
                !Number.isSafeInteger(Number(decoded.sellerId)) ||
                Number(decoded.sellerId) <= 0
            ) {
                return next(new Error("Unauthorized"));
            }

            socket.data.sellerId = Number(decoded.sellerId);
            next();
        } catch {
            next(new Error("Unauthorized"));
        }
    });

    io.on("connection", (socket) => {
        const sellerId = socket.data.sellerId;

        socket.join(`seller:${sellerId}`);

        console.log(`Seller ${sellerId} connected to live updates`);

        socket.on("disconnect", () => {
            console.log(`Seller ${sellerId} disconnected from live updates`);
        });
    });

    return io;
};

export const emitSellerStatusUpdate = (sellerId, payload) => {
    if (!io) {
        throw new Error("Realtime service is not initialized");
    }

    io.to(`seller:${sellerId}`).emit(
        "shipment:status_updated",
        payload
    );
};
