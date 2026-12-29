
export interface ShippingAddress {
    street?: string | null;
    city: string;
    state?: string | null;
    postalCode: string;
    country: string;
}

export interface PackageDetails {
    weightKg: number;
    lengthCm: number;
    widthCm: number;
    heightCm: number;
}

export interface ShippingRate {
    carrierCode: string;
    carrierName: string;
    serviceType: string;
    price: number;
    currency: string;
    estimatedDeliveryDays: number;
}

export interface SelectedShippingRate extends ShippingRate {
    selectedAt?: string | null;
}

export type ShipmentStatus =
    | "PENDING"
    | "LABEL_CREATED"
    | "LABEL_FAILED"
    | "MANIFESTED"
    | "PICKED_UP"
    | "IN_TRANSIT"
    | "DELIVERED"
    | "CANCELLED";

export interface ShipmentStatusEvent {
    status: ShipmentStatus;
    note?: string | null;
    changedAt: string;
}

export interface Shipment {
    id: string;
    orderId: string;
    carrierCode: string;
    carrierName: string;
    serviceType: string;
    price: number;
    currency: string;
    estimatedDeliveryDays: number;
    trackingNumber?: string | null;
    labelReference?: string | null;
    labelUrl?: string | null;
    status: ShipmentStatus;
    statusHistory: ShipmentStatusEvent[];
    labelError?: string | null;
    manifestId?: string | null;
    createdAt?: string | null;
    updatedAt?: string | null;
}

export interface Order {
    id: string;
    customer: string;
    product: string;
    status: string;
    sellerId?: string | null;
    shippingAddress?: ShippingAddress | null;
    packageDetails?: PackageDetails | null;
    selectedShippingRate?: SelectedShippingRate | null;
    trackingNumber?: string | null;
    carrier?: string | null;
    shipment?: Shipment | null;
}

export interface Seller {
    id: string;
    name: string;
    city: string;
    pickupPincode: string;
    isActive: boolean;
}
export interface TrackingEvent {
    eventId: string;
    shipmentId: string;
    trackingNumber: string;
    carrierCode: string;
    eventType: string;
    eventTimestamp: string;
    processingStatus: string;
    attempts: number;
    ignoredReason?: string | null;
    receivedAt?: string | null;
    processedAt?: string | null;
}
