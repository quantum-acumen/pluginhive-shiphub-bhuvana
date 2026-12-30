
import { useCallback, useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { apiRequest, graphqlRequest } from "../lib/api";

import type {
    Order,
    ShippingRate,
    TrackingEvent
} from "../types/order";

interface ManifestDetails {
    id: string;
    manifestReference: string;
    carrierCode: string;
    carrierName: string;
    shipmentCount: number;
    trackingNumbers: string[];
    createdAt: string;
}

const orderFields = `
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
    shipment {
        id
        orderId
        carrierCode
        carrierName
        serviceType
        price
        currency
        estimatedDeliveryDays
        trackingNumber
        labelReference
        labelUrl
        status
        labelError
        manifestId
        statusHistory {
            status
            note
            changedAt
        }
    }
`;

function OrderDetails() {
    const { id } = useParams();

    const [order, setOrder] = useState<Order | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const [isEditing, setIsEditing] = useState(false);
    const [customer, setCustomer] = useState("");
    const [product, setProduct] = useState("");
    const [saving, setSaving] = useState(false);

    const [rates, setRates] = useState<ShippingRate[]>([]);
    const [ratesLoading, setRatesLoading] = useState(false);
    const [ratesError, setRatesError] = useState("");
    const [selectingRate, setSelectingRate] = useState("");

    const [unavailableCarriers, setUnavailableCarriers] = useState<
        { carrierCode: string; message: string }[]
    >([]);
    const [labelLoading, setLabelLoading] = useState(false);
    const [labelRecoveryNeeded, setLabelRecoveryNeeded] = useState(false);
    const [manifestLoading, setManifestLoading] = useState(false);
    const [labelDownloadLoading, setLabelDownloadLoading] = useState(false);
    const [manifestDownloadLoading, setManifestDownloadLoading] = useState(false);
    const [manualTrackingLoading, setManualTrackingLoading] = useState(false);

    const [manifest, setManifest] = useState<ManifestDetails | null>(null);

    // Day 14: Carrier tracking events
    const [trackingEvents, setTrackingEvents] = useState<TrackingEvent[]>([]);
    const [trackingLoading, setTrackingLoading] = useState(false);
    const [trackingError, setTrackingError] = useState("");

    // Fetch carrier tracking events for a shipment
    const fetchTrackingEvents = useCallback(async (shipmentId: string) => {
        setTrackingLoading(true);
        setTrackingError("");

        try {
            const data = await graphqlRequest<{
                trackingEvents: TrackingEvent[];
            }>(
                `
                    query GetTrackingEvents($shipmentId: ID!) {
                        trackingEvents(shipmentId: $shipmentId) {
                            eventId
                            shipmentId
                            trackingNumber
                            carrierCode
                            eventType
                            eventTimestamp
                            processingStatus
                            attempts
                            ignoredReason
                            receivedAt
                            processedAt
                        }
                    }
                `,
                { shipmentId }
            );

            setTrackingEvents(data.trackingEvents);
        } catch (err) {
            setTrackingEvents([]);
            setTrackingError(
                err instanceof Error
                    ? err.message
                    : "Unable to load carrier tracking events"
            );
        } finally {
            setTrackingLoading(false);
        }
    }, []);

    // Fetch order, manifest and tracking information
    const fetchOrder = useCallback(async () => {
        const data = await graphqlRequest<{ order: Order | null }>(
            `
                query GetOrder($id: ID!) {
                    order(id: $id) {
                        ${orderFields}
                    }
                }
            `,
            { id }
        );

        if (!data.order) {
            throw new Error("Order not found");
        }

        setOrder(data.order);
        setCustomer(data.order.customer);
        setProduct(data.order.product);

        // Fetch carrier tracking events
        if (data.order.shipment?.id) {
            await fetchTrackingEvents(data.order.shipment.id);
        } else {
            setTrackingEvents([]);
            setTrackingError("");
        }

        // Fetch full manifest details if the shipment has a manifest
        if (data.order.shipment?.manifestId) {
            const manifestData = await graphqlRequest<{
                manifest: ManifestDetails | null;
            }>(
                `
                    query GetManifest($id: ID!) {
                        manifest(id: $id) {
                            id
                            manifestReference
                            carrierCode
                            carrierName
                            shipmentCount
                            trackingNumbers
                            createdAt
                        }
                    }
                `,
                { id: data.order.shipment.manifestId }
            );

            setManifest(manifestData.manifest);
        } else {
            setManifest(null);
        }
    }, [id, fetchTrackingEvents]);

    // Load order when the page opens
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
    }, [fetchOrder]);

    // Refresh order, shipment and tracking information
    const refreshShipmentData = async () => {
        setError("");
        setSuccess("");

        try {
            await fetchOrder();
            setSuccess("Shipment and tracking information refreshed.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to refresh shipment information"
            );
        }
    };

    // Update order details
    const saveOrder = async () => {
        setSaving(true);
        setError("");
        setSuccess("");

        try {
            await graphqlRequest(
                `
                    mutation UpdateOrder(
                        $id: ID!
                        $input: UpdateOrderInput!
                    ) {
                        updateOrder(id: $id, input: $input) {
                            id
                            customer
                            product
                        }
                    }
                `,
                {
                    id,
                    input: { customer, product }
                }
            );

            await fetchOrder();
            setIsEditing(false);
            setSuccess("Order details updated successfully.");
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to update order"
            );
        } finally {
            setSaving(false);
        }
    };

    const compareRates = async () => {
    setRatesLoading(true);
    setRatesError("");
    setRates([]);
    setUnavailableCarriers([]);

    try {
        const data = await graphqlRequest<{
            shippingRates: {
                rates: ShippingRate[];
                unavailableCarriers: {
                    carrierCode: string;
                    message: string;
                }[];
            };
        }>(
            `
                query ShippingRates($orderId: ID!) {
                    shippingRates(orderId: $orderId) {
                        rates {
                            carrierCode
                            carrierName
                            serviceType
                            price
                            currency
                            estimatedDeliveryDays
                        }
                        unavailableCarriers {
                            carrierCode
                            message
                        }
                    }
                }
            `,
                { orderId: id }
            );

            setRates(data.shippingRates.rates);
            setUnavailableCarriers(
                data.shippingRates.unavailableCarriers
            );

            if (data.shippingRates.rates.length === 0) {
                setRatesError("No shipping rates are available.");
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
    // Select a shipping rate
    const selectRate = async (rate: ShippingRate) => {
        setSelectingRate(rate.carrierCode);
        setRatesError("");
        setError("");
        setSuccess("");

        try {
            await graphqlRequest(
                `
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
                        }
                    }
                `,
                {
                    orderId: id,
                    carrierCode: rate.carrierCode,
                    serviceType: rate.serviceType
                }
            );

            await fetchOrder();
            setRates([]);
            setSuccess("Shipping service selected successfully.");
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

    // Generate or retry shipping label
    const generateLabel = async () => {
        setLabelLoading(true);
        setError("");
        setSuccess("");

        try {
            await graphqlRequest(
                `
                    mutation GenerateShippingLabel($orderId: ID!) {
                        generateShippingLabel(orderId: $orderId) {
                            id
                            trackingNumber
                            labelReference
                            status
                        }
                    }
                `,
                { orderId: id }
            );

            await fetchOrder();
            setLabelRecoveryNeeded(false);
            setSuccess("Shipping label generated successfully.");
        } catch (err) {
            await fetchOrder().catch(() => undefined);

            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to generate shipping label"
            );
        } finally {
            setLabelLoading(false);
        }
    };

    // Download shipping label from private S3 storage
    const downloadShippingLabel = async () => {
        if (!order?.shipment) return;

        setLabelDownloadLoading(true);
        setError("");
        setSuccess("");

        const downloadTab = window.open("about:blank", "_blank");

        try {
            const data = await graphqlRequest<{
                labelDownloadUrl: string;
            }>(
                `
                    query LabelDownloadUrl($shipmentId: ID!) {
                        labelDownloadUrl(shipmentId: $shipmentId)
                    }
                `,
                { shipmentId: order.shipment.id }
            );

            if (downloadTab) {
                downloadTab.opener = null;
                downloadTab.location.href = data.labelDownloadUrl;
            } else {
                window.location.assign(data.labelDownloadUrl);
            }
        } catch (err) {
            downloadTab?.close();
            const message = err instanceof Error ? err.message : "";
            setLabelRecoveryNeeded(/stored pdf file is missing/i.test(message));
            setError(
                message
                    ? message
                    : "Unable to download shipping label"
            );
        } finally {
            setLabelDownloadLoading(false);
        }
    };

    // Download manifest from private S3 storage
    const downloadManifest = async () => {
        if (!manifest) return;

        setManifestDownloadLoading(true);
        setError("");
        setSuccess("");

        const downloadTab = window.open("about:blank", "_blank");

        try {
            const data = await graphqlRequest<{
                manifestDownloadUrl: string;
            }>(
                `
                    query ManifestDownloadUrl($manifestId: ID!) {
                        manifestDownloadUrl(manifestId: $manifestId)
                    }
                `,
                { manifestId: manifest.id }
            );

            if (downloadTab) {
                downloadTab.opener = null;
                downloadTab.location.href = data.manifestDownloadUrl;
            } else {
                window.location.assign(data.manifestDownloadUrl);
            }
        } catch (err) {
            downloadTab?.close();
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to download manifest"
            );
        } finally {
            setManifestDownloadLoading(false);
        }
    };

    // Create manifest
    const createManifest = async () => {
        if (!order?.shipment) return;

        setManifestLoading(true);
        setError("");
        setSuccess("");

        try {
            const data = await graphqlRequest<{
                createManifest: {
                    id: string;
                    manifestReference: string;
                    shipmentCount: number;
                };
            }>(
                `
                    mutation CreateManifest($shipmentIds: [ID!]!) {
                        createManifest(shipmentIds: $shipmentIds) {
                            id
                            manifestReference
                            shipmentCount
                        }
                    }
                `,
                {
                    shipmentIds: [order.shipment.id]
                }
            );

            await fetchOrder();

            setSuccess(
                `Manifest ${data.createManifest.manifestReference} created successfully.`
            );
        } catch (err) {
            setError(
                err instanceof Error
                    ? err.message
                    : "Unable to create manifest"
            );
        } finally {
            setManifestLoading(false);
        }
    };

    const simulateCarrierTracking = async (eventType: "PICKED_UP" | "IN_TRANSIT" | "DELIVERED") => {
        if (!order?.shipment) return;

        setManualTrackingLoading(true);
        setError("");
        setSuccess("");
        try {
            const result = await apiRequest<{ success: boolean; message: string }>(
                `/orders/${encodeURIComponent(order.id)}/shipments/${encodeURIComponent(order.shipment.id)}/tracking-events`,
                {
                    method: "POST",
                    body: JSON.stringify({ eventType })
                }
            );
            await fetchOrder();
            setSuccess(`${result.message}. Use Refresh Tracking if the event has not appeared yet.`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Unable to send mock carrier event");
        } finally {
            setManualTrackingLoading(false);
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

    const shipment = order.shipment;
    const labelBucketMissing = /bucket does not exist|nosuchbucket/i.test(
        shipment?.labelError ?? ""
    );

    return (
        <div className="order-details-page">
            <div className="page-heading">
                <div>
                    <h1>Order Details</h1>
                    <p>Manage carrier selection and order fulfilment.</p>
                </div>

                <Link to="/orders" className="back-button">
                    ← Back to Orders
                </Link>
            </div>

            {error && <p className="error-message">{error}</p>}
            {success && <p className="success-message">{success}</p>}

            <div className="details-card">
                <div className="details-header">
                    <div>
                        <p className="details-label">ORDER ID</p>
                        <h2>{order.id}</h2>
                    </div>

                    <span className={`status-badge ${order.status.toLowerCase()}`}>
                        {order.status}
                    </span>

                    {!isEditing && (
                        <button
                            type="button"
                            onClick={() => setIsEditing(true)}
                        >
                            Edit Order
                        </button>
                    )}
                </div>

                <div className="details-divider" />

                {isEditing ? (
                    <div className="details-grid">
                        <div className="detail-item">
                            <p>Customer Name</p>
                            <input
                                value={customer}
                                onChange={e => setCustomer(e.target.value)}
                            />
                        </div>

                        <div className="detail-item">
                            <p>Product Name</p>
                            <input
                                value={product}
                                onChange={e => setProduct(e.target.value)}
                            />
                        </div>

                        <button
                            type="button"
                            onClick={saveOrder}
                            disabled={saving}
                        >
                            {saving ? "Saving..." : "Save Changes"}
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setCustomer(order.customer);
                                setProduct(order.product);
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

                <div className="details-divider" />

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

                <div className="details-divider" />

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
                    <p>Package details not available.</p>
                )}

                <div className="details-divider" />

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
                    onClick={downloadManifest}
                    disabled={manifestDownloadLoading}
                >
                    {manifestDownloadLoading
                        ? "Preparing manifest..."
                        : "Download Manifest"}
                </button>
                <button
                    type="button"
                    className="submit-button"
                    onClick={compareRates}
                    disabled={ratesLoading}
                >
                    {ratesLoading ? "Comparing shipping rates..." : "Compare Shipping Rates"}
                </button>

                {ratesError && <p className="error-message">{ratesError}</p>}
                {unavailableCarriers.length > 0 && (
                    <div className="error-message">
                        <h3>Some carriers are currently unavailable</h3>

                        {unavailableCarriers.map(carrier => (
                            <p key={carrier.carrierCode}>
                                {carrier.carrierCode}: {carrier.message}
                            </p>
                        ))}

                        <p>You can still select a rate from the available carriers.</p>
                    </div>
                )}
                {rates.length > 0 && (
                    <div className="rate-list">
                        <h2>Available Shipping Rates</h2>

                        {rates.map(rate => (
                            <div
                                className="rate-card"
                                key={`${rate.carrierCode}-${rate.serviceType}`}
                            >
                                <div>
                                    <h3>{rate.carrierName}</h3>
                                    <p>{rate.serviceType}</p>
                                    <p>
                                        Estimated delivery:{" "}
                                        {rate.estimatedDeliveryDays} days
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

                <div className="details-divider" />

                <h2>Shipment and Fulfilment</h2>

                {!shipment ? (
                    <>
                        <p>
                            No shipment has been created for this order yet.
                        </p>

                        <button
                            type="button"
                            className="submit-button"
                            onClick={generateLabel}
                            disabled={
                                labelLoading ||
                                !order.selectedShippingRate
                            }
                        >
                            {labelLoading
                                ? "Generating label..."
                                : "Generate Shipping Label"}
                        </button>

                        {!order.selectedShippingRate && (
                            <p>
                                Select a shipping service before generating a label.
                            </p>
                        )}
                    </>
                ) : (
                    <div className="shipment-panel">
                        <div className="shipment-heading">
                            <h3>Shipment Status</h3>

                            <span className={`status-badge ${shipment.status.toLowerCase()}`}>
                                {shipment.status.replaceAll("_", " ")}
                            </span>
                        </div>

                        <div className="details-grid">
                            <div className="detail-item">
                                <p>Carrier</p>
                                <h3>{shipment.carrierName}</h3>
                            </div>

                            <div className="detail-item">
                                <p>Service</p>
                                <h3>{shipment.serviceType}</h3>
                            </div>

                            <div className="detail-item">
                                <p>Tracking Number</p>
                                <h3>{shipment.trackingNumber || "Not generated"}</h3>
                            </div>

                            <div className="detail-item">
                                <p>Label Reference</p>
                                <h3>{shipment.labelReference || "Not generated"}</h3>
                            </div>

                            <div className="detail-item">
                                <p>Manifest ID</p>
                                <h3>{shipment.manifestId || "Not manifested"}</h3>
                            </div>
                        </div>

                        {shipment.labelReference && (
                            <button
                                type="button"
                                className="submit-button"
                                onClick={downloadShippingLabel}
                                disabled={labelDownloadLoading}
                            >
                                {labelDownloadLoading
                                    ? "Preparing label..."
                                    : "Download Shipping Label"}
                            </button>
                        )}

                        {manifest && (
                            <div className="manifest-panel">
                                <h3>Manifest Details</h3>

                                <div className="details-grid">
                                    <div className="detail-item">
                                        <p>Manifest ID</p>
                                        <h3>{manifest.id}</h3>
                                    </div>

                                    <div className="detail-item">
                                        <p>Manifest Reference</p>
                                        <h3>{manifest.manifestReference}</h3>
                                    </div>

                                    <div className="detail-item">
                                        <p>Carrier</p>
                                        <h3>{manifest.carrierName}</h3>
                                    </div>

                                    <div className="detail-item">
                                        <p>Shipment Count</p>
                                        <h3>{manifest.shipmentCount}</h3>
                                    </div>

                                    <div className="detail-item">
                                        <p>Created At</p>
                                        <h3>
                                            {new Date(manifest.createdAt).toLocaleString()}
                                        </h3>
                                    </div>
                                </div>

                                <h3>Included Shipments</h3>

                                {manifest.trackingNumbers.length > 0 ? (
                                    <ul>
                                        {manifest.trackingNumbers.map(trackingNumber => (
                                            <li key={trackingNumber}>
                                                {trackingNumber}
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p>No shipments included.</p>
                                )}

                                <button
                                    type="button"
                                    className="submit-button"
                                    onClick={downloadManifest}
                                    disabled={manifestDownloadLoading}
                                >
                                    {manifestDownloadLoading
                                        ? "Preparing manifest..."
                                        : "Download Manifest"}
                                </button>
                            </div>
                        )}

                        {shipment.labelError && (
                            <div className="shipment-storage-notice" role="alert">
                                <strong>
                                    {labelBucketMissing
                                        ? "Label storage is unavailable"
                                        : "Label generation failed"}
                                </strong>
                                <p>
                                    {labelBucketMissing
                                        ? "The backend could not find its configured S3 bucket. Ask an administrator to check that the bucket exists and that S3_BUCKET_NAME points to it. Retry after storage is corrected."
                                        : shipment.labelError}
                                </p>
                            </div>
                        )}

                        {labelRecoveryNeeded && (
                            <div className="shipment-storage-notice" role="alert">
                                <strong>The saved label file is missing</strong>
                                <p>
                                    The shipment record is still here, but its PDF is not in storage. Rebuild the label for this shipment to save a fresh PDF.
                                </p>
                                <button
                                    type="button"
                                    className="submit-button"
                                    onClick={generateLabel}
                                    disabled={labelLoading}
                                >
                                    {labelLoading ? "Rebuilding label..." : "Rebuild label file"}
                                </button>
                            </div>
                        )}

                        {shipment.status === "LABEL_FAILED" && (
                            <button
                                type="button"
                                className="submit-button"
                                onClick={generateLabel}
                                disabled={labelLoading}
                            >
                                {labelLoading
                                    ? "Retrying..."
                                    : labelBucketMissing
                                        ? "Retry after storage is fixed"
                                        : "Retry Label Generation"}
                            </button>
                        )}

                        {shipment.status === "LABEL_CREATED" && (
                            <button
                                type="button"
                                className="submit-button"
                                onClick={createManifest}
                                disabled={manifestLoading}
                            >
                                {manifestLoading
                                    ? "Creating manifest..."
                                    : "Create Manifest"}
                            </button>
                        )}

                        {/* Existing shipment status history */}
                        <div className="shipment-history">
                            <h3>Shipment History</h3>

                            {shipment.statusHistory.map((event, index) => (
                                <div
                                    className="history-item"
                                    key={`${event.status}-${index}`}
                                >
                                    <strong>
                                        {event.status.replaceAll("_", " ")}
                                    </strong>

                                    <p>{event.note}</p>

                                    <small>
                                        {new Date(Number(event.changedAt)).toLocaleString()}
                                    </small>
                                </div>
                            ))}
                        </div>

                        {import.meta.env.DEV && shipment.manifestId && (
                            <div className="manual-tracking-actions">
                                <h3>Mock carrier simulation (local demo)</h3>
                                <p>
                                    These buttons simulate carrier webhook events. They do not contact a real carrier; the status updates after the queued mock event is processed.
                                </p>
                                {shipment.status === "MANIFESTED" && (
                                    <button
                                        type="button"
                                        className="submit-button"
                                        onClick={() => simulateCarrierTracking("PICKED_UP")}
                                        disabled={manualTrackingLoading}
                                    >
                                        {manualTrackingLoading ? "Sending event..." : "Mark PICKED UP"}
                                    </button>
                                )}
                                {shipment.status === "PICKED_UP" && (
                                    <button
                                        type="button"
                                        className="submit-button"
                                        onClick={() => simulateCarrierTracking("IN_TRANSIT")}
                                        disabled={manualTrackingLoading}
                                    >
                                        {manualTrackingLoading ? "Sending event..." : "Mark IN TRANSIT"}
                                    </button>
                                )}
                                {shipment.status === "IN_TRANSIT" && (
                                    <button
                                        type="button"
                                        className="submit-button"
                                        onClick={() => simulateCarrierTracking("DELIVERED")}
                                        disabled={manualTrackingLoading}
                                    >
                                        {manualTrackingLoading ? "Sending event..." : "Mark DELIVERED"}
                                    </button>
                                )}
                            </div>
                        )}

                        {/* Day 14: Carrier tracking events */}
                        <div className="tracking-events">
                            <div className="tracking-events-heading">
                                <h3>Carrier Tracking Events</h3>

                                <button
                                    type="button"
                                    onClick={refreshShipmentData}
                                    disabled={loading || trackingLoading}
                                >
                                    {trackingLoading
                                        ? "Refreshing..."
                                        : "Refresh Tracking"}
                                </button>
                            </div>

                            <p className="tracking-refresh-help">
                                Refresh Tracking reloads events ShipHub has already received. This local mock carrier does not fetch updates from a real carrier; use the mock carrier simulation above to send a test event.
                            </p>

                            {trackingLoading ? (
                                <p className="message">
                                    Loading carrier tracking events...
                                </p>
                            ) : trackingError ? (
                                <p className="error-message">
                                    {trackingError}
                                </p>
                            ) : trackingEvents.length === 0 ? (
                                <p className="tracking-empty">
                                    No carrier events have arrived yet. Shipment History records actions in ShipHub; this section shows events received through the carrier webhook. In the local demo, use Mock carrier simulation to send an event, then refresh.
                                </p>
                            ) : (
                                trackingEvents.map(event => (
                                    <div
                                        className="tracking-event-item"
                                        key={event.eventId}
                                    >
                                        <div className="tracking-event-header">
                                            <strong>
                                                {event.eventType.replaceAll("_", " ")}
                                            </strong>

                                            <span
                                                className={`tracking-processing-status ${event.processingStatus.toLowerCase()}`}
                                            >
                                                {event.processingStatus}
                                            </span>
                                        </div>

                                        <p>
                                            Tracking Number: {event.trackingNumber}
                                        </p>

                                        <p>
                                            Carrier: {event.carrierCode}
                                        </p>

                                        <p>
                                            Attempts: {event.attempts}
                                        </p>

                                        <small>
                                            Event Time:{" "}
                                            {new Date(event.eventTimestamp).toLocaleString()}
                                        </small>

                                        {event.processingStatus === "IGNORED" &&
                                            event.ignoredReason && (
                                                <p className="tracking-ignored-reason">
                                                    Ignored Reason: {event.ignoredReason}
                                                </p>
                                            )}
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default OrderDetails;
