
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
}

export interface Seller {
    id: string;
    name: string;
    city: string;
    pickupPincode: string;
    isActive: boolean;
}
