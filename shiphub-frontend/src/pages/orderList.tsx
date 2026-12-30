import { Link } from "react-router-dom";
import { io } from "socket.io-client";
import type { Order } from "../types/order";
import { graphqlRequest } from "../lib/api";
import { useCallback, useEffect, useRef, useState } from "react";
interface Pagination {
    currentPage: number;
    pageSize: number;
    totalRecords: number;
    totalPages: number;
}

interface ShipmentStatusUpdate {
    orderId: string;
    shipmentId: string;
    orderStatus: string;
    shipmentStatus: string;
    trackingNumber: string | null;
}

function OrderList() {
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [connected, setConnected] = useState(false);

    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(10);
    const [status, setStatus] = useState("");
    const [searchText, setSearchText] = useState("");
    const [searchQuery, setSearchQuery] = useState("");

    const [pagination, setPagination] = useState<Pagination>({
        currentPage: 1,
        pageSize: 10,
        totalRecords: 0,
        totalPages: 0
    });

    const fetchOrders = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            if (searchQuery) {
                const result = await graphqlRequest<{ searchOrders: Order[] }>(
                    `query SearchOrders($q: String!, $status: OrderStatus) { searchOrders(q: $q, status: $status) { id customer product status } }`,
                    { q: searchQuery, status: status || null }
                );
                const matchingOrders = result.searchOrders;

                setOrders(matchingOrders);
                setPagination({
                    currentPage: 1,
                    pageSize: matchingOrders.length,
                    totalRecords: matchingOrders.length,
                    totalPages: matchingOrders.length ? 1 : 0
                });
                return;
            }

            const query = `
                query GetOrders($status: OrderStatus, $page: Int, $limit: Int) {
                    orders(status: $status, page: $page, limit: $limit) {
                        data {
                            id
                            customer
                            product
                            status
                        }
                        currentPage
                        pageSize
                        totalRecords
                        totalPages
                    }
                }
            `;

            const data = await graphqlRequest<{
                orders: {
                    data: Order[];
                    currentPage: number;
                    pageSize: number;
                    totalRecords: number;
                    totalPages: number;
                };
            }>(query, {
                status: status || null,
                page,
                limit
            });

            setOrders(data.orders.data);

            setPagination({
                currentPage: data.orders.currentPage,
                pageSize: data.orders.pageSize,
                totalRecords: data.orders.totalRecords,
                totalPages: data.orders.totalPages
            });
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Something went wrong"
            );
        } finally {
            setLoading(false);
        }
    }, [page, limit, searchQuery, status]);

    useEffect(() => {
        const timeoutId = window.setTimeout(() => {
            setSearchQuery(searchText.trim());
            setPage(1);
        }, 300);

        return () => window.clearTimeout(timeoutId);
    }, [searchText]);
        // Keep the latest fetch function and filter available to the socket.
    const fetchOrdersRef = useRef(fetchOrders);
    const statusRef = useRef(status);

    useEffect(() => {
        fetchOrdersRef.current = fetchOrders;
        statusRef.current = status;
    }, [fetchOrders, status]);

    // Fetch orders when pagination or status filter changes.
    useEffect(() => {
        const timeoutId = window.setTimeout(() => {
            void fetchOrders();
        }, 0);

        return () => window.clearTimeout(timeoutId);
    }, [fetchOrders]);

       // Connect once when the order list page mounts.
    useEffect(() => {
        const token = sessionStorage.getItem("shiphub_token");

        if (!token) {
            return;
        }

        const socket = io(import.meta.env.VITE_API_URL, {
            auth: { token }
        });

        socket.on("connect", () => {
            setConnected(true);

            // Refresh orders after connecting or reconnecting.
            void fetchOrdersRef.current();
        });

        socket.on("disconnect", () => {
            setConnected(false);
        });

        socket.on("connect_error", () => {
            setConnected(false);
        });

        socket.on(
            "shipment:status_updated",
            (update: ShipmentStatusUpdate) => {
                setOrders((currentOrders) =>
                    currentOrders.map((order) =>
                        order.id === update.orderId
                            ? { ...order, status: update.orderStatus }
                            : order
                    )
                );

                // Refresh if the updated order no longer matches the filter.
                const currentStatus = statusRef.current;

                if (
                    currentStatus &&
                    currentStatus !== update.orderStatus
                ) {
                    void fetchOrdersRef.current();
                }
            }
        );

        return () => {
            socket.disconnect();
        };
    }, []);

    const handleStatusChange = (value: string) => {
        setStatus(value);
        setPage(1);
    };

    const handleLimitChange = (value: number) => {
        setLimit(value);
        setPage(1);
    };

    return (
        <div className="orders-page">
            <div className="page-heading">
                <div>
                    <h1>Orders</h1>
                    <p>Manage and track all your shipping orders.</p>
                    <p className="message">
                        Live updates: {connected ? "Connected" : "Disconnected"}
                    </p>
                </div>
            </div>

            <div className="stats-card">
                <div>
                    <p>Total Orders</p>
                    <h2>{pagination.totalRecords}</h2>
                </div>
                <div className="stats-icon">▤</div>
            </div>

            <div className="orders-card">
                <div className="orders-toolbar">
                    <div>
                        <h2>All Orders</h2>
                        <p>View and manage your orders</p>
                    </div>

                    <div className="filters">
                        <label className="order-search">
                            <span className="sr-only">Search orders by customer or product</span>
                            <input
                                type="search"
                                value={searchText}
                                onChange={(e) => setSearchText(e.target.value)}
                                placeholder="Search customer or product"
                            />
                        </label>
                        <select
                            value={status}
                            onChange={(e) => handleStatusChange(e.target.value)}
                        >
                            <option value="">All Statuses</option>
                            <option value="PENDING">Pending</option>
                            <option value="PROCESSING">Processing</option>
                            <option value="SHIPPED">Shipped</option>
                            <option value="DELIVERED">Delivered</option>
                            <option value="CANCELLED">Cancelled</option>
                        </select>

                        {!searchQuery && <select
                            value={limit}
                            onChange={(e) =>
                                handleLimitChange(Number(e.target.value))
                            }
                        >
                            <option value={5}>5 per page</option>
                            <option value={10}>10 per page</option>
                            <option value={20}>20 per page</option>
                            <option value={50}>50 per page</option>
                        </select>}
                    </div>
                </div>

                {loading ? (
                    <p className="message">Loading orders...</p>
                ) : error ? (
                    <p className="error-message">{error}</p>
                ) : orders.length === 0 ? (
                    <p className="message">
                        {searchQuery
                            ? `No indexed orders found for “${searchQuery}”. New orders appear after the tracking service processes their order event.`
                            : "No orders found."}
                    </p>
                ) : (
                    <div className="table-wrapper">
                        <table className="orders-table">
                            <thead>
                                <tr>
                                    <th>ORDER ID</th>
                                    <th>CUSTOMER</th>
                                    <th>PRODUCT</th>
                                    <th>STATUS</th>
                                    <th>ACTION</th>
                                </tr>
                            </thead>

                            <tbody>
                                {orders.map((order) => (
                                    <tr key={order.id}>
                                        <td className="order-id">{order.id}</td>
                                        <td>{order.customer}</td>
                                        <td>{order.product}</td>
                                        <td>
                                            <span
                                                className={`status-badge ${order.status.toLowerCase()}`}
                                            >
                                                {order.status}
                                            </span>
                                        </td>
                                        <td>
                                            <Link
                                                className="view-button"
                                                to={`/orders/${order.id}`}
                                            >
                                                View Details
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}

                {!searchQuery && <div className="pagination">
                    <p>
                        Showing{" "}
                        {pagination.totalRecords === 0
                            ? 0
                            : (page - 1) * limit + 1}
                        {" - "}
                        {Math.min(page * limit, pagination.totalRecords)}
                        {" of "}
                        {pagination.totalRecords} orders
                    </p>

                    <div className="pagination-buttons">
                        <button
                            disabled={page <= 1 || loading}
                            onClick={() => setPage(page - 1)}
                        >
                            Previous
                        </button>

                        <span>
                            Page {page} of {pagination.totalPages}
                        </span>

                        <button
                            disabled={page >= pagination.totalPages || loading}
                            onClick={() => setPage(page + 1)}
                        >
                            Next
                        </button>
                    </div>
                </div>}
            </div>
        </div>
    );
}

export default OrderList;
