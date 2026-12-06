export interface Order {
    id: string;
    customer: string;
    product: string;
    status: string;
    trackingNumber?: string | null;
    carrier?: string | null;
}