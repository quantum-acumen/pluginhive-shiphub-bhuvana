
import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import type { Order, ShippingRate } from "../types/order";

const API_URL = import.meta.env.VITE_API_URL;

function OrderDetails() {
    const { id } = useParams();

    const [order, setOrder] = useState<Order | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [isEditing, setIsEditing] = useState(false);
    const [customer, setCustomer] = useState("");
    const [product, setProduct] = useState("");
    const [status, setStatus] = useState("");
    const [saving, setSaving] = useState(false);

    const [rates, setRates] = useState<ShippingRate[]>([]);
    const [ratesLoading, setRatesLoading] = useState(false);
    const [ratesError, setRatesError] = useState("");
    const [selectingRate, setSelectingRate] = useState("");

    const fetchOrder = async () => {
        const response = await fetch(`${API_URL}/graphql`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                query: `
                    query GetOrder($id: ID!) {
                        order(id: $id) {
                            id
                            customer
                            product
                            status
                            trackingNumber
                            carrier
                            sellerId
                            shippingAddress {
                                street
                                city
                                state
                                postalCode
                                country
                            }
                            packageDetails {
                                weightKg
                                lengthCm
                                widthCm
                                heightCm
                            }
                            selectedShippingRate {
                                carrierCode
                                carrierName
                                serviceType
                                price
                                currency
                                estimatedDeliveryDays
                                selectedAt
                            }
                        }
                    }
                `,
                variables: { id }
            })
        });

        const result = await response.json();

        if (result.errors) {
            throw new Error(result.errors[0].message);
        }

        if (!response.ok || !result.data.order) {
            throw new Error("Order not found");
        }

        const fetchedOrder = result.data.order as Order;

        setOrder(fetchedOrder);
        setCustomer(fetchedOrder.customer);
        setProduct(fetchedOrder.product);
        setStatus(fetchedOrder.status);
    };

    useEffect(() => {
        const loadOrder = async () => {
            setLoading(true);
            setError("");

            try {
                await fetchOrder();
            } catch (err) {
                setError(
                    err instanceof Error
                        ? err.message
                        : "Unable to load order"
                );
            } finally {
                setLoading(false);
            }
        };

        loadOrder();
    }, [id]);

    const saveOrder = async () => {
        setSaving(true);

        try {
            const response = await fetch(`${API_URL}/graphql`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    query: `
                        mutation UpdateOrder(
                            $id: ID!
                            $input: UpdateOrderInput!
                        ) {
                            updateOrder(id: $id, input: $input) {
                                id
                                customer
                                product
                                status
                                carrier
                            }
                        }
                    `,
                    variables: {
                        id,
                        input: { customer, product, status }
                    }
                })
            });

            const result = await response.json();

            if (result.errors) {
                throw new Error(result.errors[0].message);
            }

            await fetchOrder();
            setIsEditing(false);
        } catch (err) {
            setError(
                err instanceof Error ? err.message : "Unable to update order"
            );
        } finally {
            setSaving(false);
        }
    };

    const compareRates = async () => {
        setRatesLoading(true);
        setRatesError("");
        setRates([]);

        try {
            const response = await fetch(`${API_URL}/graphql`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    query: `
                        query ShippingRates($orderId: ID!) {
                            shippingRates(orderId: $orderId) {
                                carrierCode
                                carrierName
                                serviceType
                                price
                                currency
                                estimatedDeliveryDays
                            }
                        }
                    `,
                    variables: { orderId: id }
                })
            });

            const result = await response.json();

            if (result.errors) {
                throw new Error(result.errors[0].message);
            }

            setRates(result.data.shippingRates);

            if (result.data.shippingRates.length === 0) {
                setRatesError("No shipping rates are available for this order.");
            }
        } catch (err) {
            setRatesError(
                err instanceof Error
                    ? err.message
                    : "Unable to retrieve shipping rates"
            );
        } finally {
            setRatesLoading(false);
        }
    };

    const selectRate = async (rate: ShippingRate) => {
        setSelectingRate(rate.carrierCode);
        setRatesError("");

        try {
            const response = await fetch(`${API_URL}/graphql`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    query: `
                        mutation SelectShippingRate(
                            $orderId: ID!
                            $carrierCode: String!
                            $serviceType: String!
                        ) {
                            selectShippingRate(
                                orderId: $orderId
                                carrierCode: $carrierCode
                                serviceType: $serviceType
                            ) {
                                id
                                carrier
                                selectedShippingRate {
                                    carrierCode
                                    carrierName
                                    serviceType
                                    price
                                    currency
                                    estimatedDeliveryDays
                                    selectedAt
                                }
                            }
                        }
                    `,
                    variables: {
                        orderId: id,
                        carrierCode: rate.carrierCode,
                        serviceType: rate.serviceType
                    }
                })
            });

            const result = await response.json();

            if (result.errors) {
                throw new Error(result.errors[0].message);
            }

            await fetchOrder();
            setRates([]);
        } catch (err) {
            setRatesError(
                err instanceof Error
                    ? err.message
                    : "Unable to select carrier"
            );
        } finally {
            setSelectingRate("");
        }
    };

    if (loading) {
        return <p className="message">Loading order details...</p>;
    }

    if (error && !order) {
        return (
            <div className="details-card">
                <p className="error-message">{error}</p>
                <Link to="/orders" className="back-button">
                    Back to Orders
                </Link>
            </div>
        );
    }

    if (!order) {
        return <p className="message">Order not found.</p>;
    }

    return (
        <div className="order-details-page">
            <div className="page-heading">
                <div>
                    <h1>Order Details</h1>
                    <p>View shipment information and compare carrier rates.</p>
                </div>

                <Link to="/orders" className="back-button">
                    ← Back to Orders
                </Link>
            </div>

            <div className="details-card">
                <div className="details-header">
                    <div>
                        <p className="details-label">ORDER ID</p>
                        <h2>{order.id}</h2>
                    </div>

                    {!isEditing && (
                        <>
                            <span className={`status-badge ${order.status.toLowerCase()}`}>
                                {order.status}
                            </span>
                            <button type="button" onClick={() => setIsEditing(true)}>
                                Edit Order
                            </button>
                        </>
                    )}
                </div>

                <div className="details-divider"></div>

                {isEditing ? (
                    <div className="details-grid">
                        <div className="detail-item">
                            <p>Customer Name</p>
                            <input
                                value={customer}
                                onChange={(e) => setCustomer(e.target.value)}
                            />
                        </div>

                        <div className="detail-item">
                            <p>Product Name</p>
                            <input
                                value={product}
                                onChange={(e) => setProduct(e.target.value)}
                            />
                        </div>

                        <div className="detail-item">
                            <p>Order Status</p>
                            <select
                                value={status}
                                onChange={(e) => setStatus(e.target.value)}
                            >
                                <option value="PENDING">PENDING</option>
                                <option value="PROCESSING">PROCESSING</option>
                                <option value="SHIPPED">SHIPPED</option>
                                <option value="DELIVERED">DELIVERED</option>
                                <option value="CANCELLED">CANCELLED</option>
                            </select>
                        </div>

                        <button type="button" onClick={saveOrder} disabled={saving}>
                            {saving ? "Saving..." : "Save Changes"}
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setCustomer(order.customer);
                                setProduct(order.product);
                                setStatus(order.status);
                                setIsEditing(false);
                            }}
                        >
                            Cancel
                        </button>
                    </div>
                ) : (
                    <div className="details-grid">
                        <div className="detail-item">
                            <p>Customer Name</p>
                            <h3>{order.customer}</h3>
                        </div>

                        <div className="detail-item">
                            <p>Product Name</p>
                            <h3>{order.product}</h3>
                        </div>

                        <div className="detail-item">
                            <p>Order Status</p>
                            <h3>{order.status}</h3>
                        </div>

                        <div className="detail-item">
                            <p>Seller ID</p>
                            <h3>{order.sellerId || "Not available"}</h3>
                        </div>
                    </div>
                )}

                <div className="details-divider"></div>

                <h2>Delivery Address</h2>

                {order.shippingAddress ? (
                    <div className="details-grid">
                        <div className="detail-item">
                            <p>Street</p>
                            <h3>{order.shippingAddress.street || "—"}</h3>
                        </div>
                        <div className="detail-item">
                            <p>City</p>
                            <h3>{order.shippingAddress.city}</h3>
                        </div>
                        <div className="detail-item">
                            <p>Pincode</p>
                            <h3>{order.shippingAddress.postalCode}</h3>
                        </div>
                        <div className="detail-item">
                            <p>Country</p>
                            <h3>{order.shippingAddress.country}</h3>
                        </div>
                    </div>
                ) : (
                    <p>Delivery address not available.</p>
                )}

                <div className="details-divider"></div>

                <h2>Package Details</h2>

                {order.packageDetails ? (
                    <div className="details-grid">
                        <div className="detail-item">
                            <p>Weight</p>
                            <h3>{order.packageDetails.weightKg} kg</h3>
                        </div>
                        <div className="detail-item">
                            <p>Length</p>
                            <h3>{order.packageDetails.lengthCm} cm</h3>
                        </div>
                        <div className="detail-item">
                            <p>Width</p>
                            <h3>{order.packageDetails.widthCm} cm</h3>
                        </div>
                        <div className="detail-item">
                            <p>Height</p>
                            <h3>{order.packageDetails.heightCm} cm</h3>
                        </div>
                    </div>
                ) : (
                    <p>Package details not available for this older order.</p>
                )}

                <div className="details-divider"></div>

                <h2>Selected Shipping Service</h2>

                {order.selectedShippingRate ? (
                    <div className="selected-rate">
                        <h3>{order.selectedShippingRate.carrierName}</h3>
                        <p>Service: {order.selectedShippingRate.serviceType}</p>
                        <p>
                            Price: {order.selectedShippingRate.currency}{" "}
                            {order.selectedShippingRate.price.toFixed(2)}
                        </p>
                        <p>
                            Estimated delivery:{" "}
                            {order.selectedShippingRate.estimatedDeliveryDays} days
                        </p>
                    </div>
                ) : (
                    <p>No shipping service selected yet.</p>
                )}

                <button
                    type="button"
                    className="submit-button"
                    onClick={compareRates}
                    disabled={ratesLoading || !order.packageDetails}
                >
                    {ratesLoading ? "Comparing..." : "Compare Shipping Rates"}
                </button>

                {ratesError && (
                    <p className="error-message">{ratesError}</p>
                )}

                {rates.length > 0 && (
                    <div className="rate-list">
                        <h2>Available Shipping Rates</h2>

                        {rates.map((rate) => (
                            <div className="rate-card" key={`${rate.carrierCode}-${rate.serviceType}`}>
                                <div>
                                    <h3>{rate.carrierName}</h3>
                                    <p>{rate.serviceType}</p>
                                    <p>
                                        Estimated delivery: {rate.estimatedDeliveryDays} days
                                    </p>
                                </div>

                                <div>
                                    <h3>
                                        {rate.currency} {rate.price.toFixed(2)}
                                    </h3>
                                    <button
                                        type="button"
                                        onClick={() => selectRate(rate)}
                                        disabled={Boolean(selectingRate)}
                                    >
                                        {selectingRate === rate.carrierCode
                                            ? "Selecting..."
                                            : "Select"}
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

export default OrderDetails;
