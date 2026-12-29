
import { parse } from "graphql";

export const typeDefs = parse(`
    enum OrderStatus {
        PENDING
        PROCESSING
        SHIPPED
        DELIVERED
        CANCELLED
    }
    enum ShipmentStatus {
        PENDING
        LABEL_CREATED
        LABEL_FAILED
        MANIFESTED
        PICKED_UP
        IN_TRANSIT
        DELIVERED
        CANCELLED
    }
    enum TrackingEventType {
        PICKED_UP
        IN_TRANSIT
        DELIVERED
    }

    enum TrackingEventProcessingStatus {
        RECEIVED
        PROCESSING
        PROCESSED
        IGNORED
        FAILED
    }

    type TrackingEvent {
        eventId: ID!
        shipmentId: ID!
        trackingNumber: String!
        carrierCode: String!
        eventType: TrackingEventType!
        eventTimestamp: String!
        processingStatus: TrackingEventProcessingStatus!
        attempts: Int!
        ignoredReason: String
        receivedAt: String
        processedAt: String
    }
    type ShipmentStatusEvent {
        status: ShipmentStatus!
        note: String
        changedAt: String
    }

    type Shipment {
        id: ID!
        orderId: ID!
        carrierCode: String!
        carrierName: String!
        serviceType: String!
        price: Float!
        currency: String!
        estimatedDeliveryDays: Int!
        trackingNumber: String
        labelReference: String
        labelUrl: String
        status: ShipmentStatus!
        statusHistory: [ShipmentStatusEvent!]!
        labelError: String
        manifestId: ID
        createdAt: String
        updatedAt: String
    }

    type Manifest {
        id: ID!
        manifestReference: String!
        carrierCode: String!
        carrierName: String!
        shipmentIds: [ID!]!
        trackingNumbers: [String!]!
        shipmentCount: Int!
        createdAt: String
    }


    type ShippingAddress {
        street: String
        city: String
        state: String
        postalCode: String
        country: String
    }

    input ShippingAddressInput {
        street: String
        city: String
        state: String
        postalCode: String
        country: String
    }

    type PackageDetails {
        weightKg: Float!
        lengthCm: Float!
        widthCm: Float!
        heightCm: Float!
    }

    input PackageDetailsInput {
        weightKg: Float!
        lengthCm: Float!
        widthCm: Float!
        heightCm: Float!
    }

    type ShippingRate {
        carrierCode: String!
        carrierName: String!
        serviceType: String!
        price: Float!
        currency: String!
        estimatedDeliveryDays: Int!
    }
        type CarrierUnavailable {
        carrierCode: String!
        message: String!
    }

    type ShippingRatesResult {
        rates: [ShippingRate!]!
        unavailableCarriers: [CarrierUnavailable!]!
    }
    type SelectedShippingRate {
        carrierCode: String!
        carrierName: String!
        serviceType: String!
        price: Float!
        currency: String!
        estimatedDeliveryDays: Int!
        selectedAt: String
    }

    type Order {
        id: ID!
        customer: String!
        product: String!
        status: OrderStatus!
        sellerId: ID
        seller: Seller
        shippingAddress: ShippingAddress
        packageDetails: PackageDetails
        selectedShippingRate: SelectedShippingRate
        trackingNumber: String
        carrier: String
        createdAt: String
        updatedAt: String
        shipment: Shipment
    }

    type OrderPage {
        data: [Order!]!
        currentPage: Int!
        pageSize: Int!
        totalRecords: Int!
        totalPages: Int!
    }

    type OrderStatusProjection {
        orderId: ID!
        orderStatus: OrderStatus!
        shipmentStatus: ShipmentStatus!
        carrier: String
        trackingNumber: String
        lastEventAt: String
        projectedAt: String
        updatedAt: String
    }

    type Seller {
        id: ID!
        sellerCode: String
        name: String!
        contactEmail: String
        city: String
        pickupPincode: String
        isActive: Boolean
    }

    type Carrier {
        id: ID!
        carrierCode: String!
        name: String!
        trackingUrlTemplate: String!
        isActive: Boolean!
    }

    input UpdateOrderInput {
        customer: String
        product: String
        status: OrderStatus
        shippingAddress: ShippingAddressInput
        trackingNumber: String
        carrier: String
    }

    input CreateSellerInput {
        sellerCode: String!
        name: String!
        contactEmail: String!
        city: String
        pickupPincode: String
        isActive: Boolean
    }

    input UpdateSellerInput {
        sellerCode: String!
        name: String!
        contactEmail: String!
        city: String
        pickupPincode: String
        isActive: Boolean
    }

    input CreateCarrierInput {
        carrierCode: String!
        name: String!
        trackingUrlTemplate: String!
        isActive: Boolean
    }

    input UpdateCarrierInput {
        carrierCode: String!
        name: String!
        trackingUrlTemplate: String!
        isActive: Boolean!
    }

    type Query {
        orders(status: OrderStatus, page: Int, limit: Int): OrderPage!
        searchOrders(q: String!, status: OrderStatus): [Order!]!
        order(id: ID!): Order
        orderStatusViews(limit: Int): [OrderStatusProjection!]!

        sellers: [Seller!]!
        seller(id: ID!): Seller

        carriers: [Carrier!]!
        carrier(id: ID!): Carrier
        shippingRates(orderId: ID!): ShippingRatesResult!
        shipment(orderId: ID!): Shipment
        manifest(id: ID!): Manifest
        trackingEvents(shipmentId: ID!): [TrackingEvent!]!
        labelDownloadUrl(shipmentId: ID!): String!
        manifestDownloadUrl(manifestId: ID!): String!
    }

    type Mutation {
        createOrder(
            customer: String!
            product: String!
            idempotencyKey: String!
            shippingAddress: ShippingAddressInput!
            packageDetails: PackageDetailsInput!
        ): Order!

        updateOrder(id: ID!, input: UpdateOrderInput!): Order

        selectShippingRate(
            orderId: ID!
            carrierCode: String!
            serviceType: String!
        ): Order!

        createSeller(input: CreateSellerInput!): Seller!
        updateSeller(id: ID!, input: UpdateSellerInput!): Seller
        deleteSeller(id: ID!): Seller

        createCarrier(input: CreateCarrierInput!): Carrier!
        updateCarrier(id: ID!, input: UpdateCarrierInput!): Carrier
        deleteCarrier(id: ID!): Carrier
        generateShippingLabel(orderId: ID!): Shipment!
        updateShipmentStatus(
            shipmentId: ID!
            status: ShipmentStatus!
        ): Shipment!

        createManifest(shipmentIds: [ID!]!): Manifest!
    }
`);
