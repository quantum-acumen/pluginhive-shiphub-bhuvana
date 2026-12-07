
import {
    describe,
    test,
    expect
} from "@jest/globals";

import {
    allowedTransitions,
    isValidShipmentTransition
} from "../services/shipmentService.js";

describe("Shipment state machine", () => {
    test("PENDING can move to LABEL_CREATED", () => {
        expect(
            isValidShipmentTransition("PENDING", "LABEL_CREATED")
        ).toBe(true);
    });

    test("PENDING can move to LABEL_FAILED", () => {
        expect(
            isValidShipmentTransition("PENDING", "LABEL_FAILED")
        ).toBe(true);
    });

    test("LABEL_FAILED can retry label generation", () => {
        expect(
            isValidShipmentTransition("LABEL_FAILED", "LABEL_CREATED")
        ).toBe(true);
    });

    test("LABEL_CREATED can move to MANIFESTED", () => {
        expect(
            isValidShipmentTransition("LABEL_CREATED", "MANIFESTED")
        ).toBe(true);
    });

    test("MANIFESTED can move to PICKED_UP", () => {
        expect(
            isValidShipmentTransition("MANIFESTED", "PICKED_UP")
        ).toBe(true);
    });

    test("PICKED_UP can move to IN_TRANSIT", () => {
        expect(
            isValidShipmentTransition("PICKED_UP", "IN_TRANSIT")
        ).toBe(true);
    });

    test("IN_TRANSIT can move to DELIVERED", () => {
        expect(
            isValidShipmentTransition("IN_TRANSIT", "DELIVERED")
        ).toBe(true);
    });

    test("PENDING cannot directly move to DELIVERED", () => {
        expect(
            isValidShipmentTransition("PENDING", "DELIVERED")
        ).toBe(false);
    });

    test("LABEL_CREATED cannot directly move to DELIVERED", () => {
        expect(
            isValidShipmentTransition("LABEL_CREATED", "DELIVERED")
        ).toBe(false);
    });

    test("DELIVERED is a terminal state", () => {
        expect(allowedTransitions.DELIVERED).toEqual([]);
    });

    test("CANCELLED is a terminal state", () => {
        expect(allowedTransitions.CANCELLED).toEqual([]);
    });

    test("A delivered shipment cannot be cancelled", () => {
        expect(
            isValidShipmentTransition("DELIVERED", "CANCELLED")
        ).toBe(false);
    });

    test("A cancelled shipment cannot be picked up", () => {
        expect(
            isValidShipmentTransition("CANCELLED", "PICKED_UP")
        ).toBe(false);
    });
});
