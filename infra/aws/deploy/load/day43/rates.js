import http from 'k6/http';
import { check } from 'k6';
import { Rate } from 'k6/metrics';

const failures = new Rate('rates_failures');

const profiles = {
    smoke: {
        rate: 1,
        duration: '30s',
        preAllocatedVUs: 2,
        maxVUs: 5,
    },
    load: {
        rate: 5,
        duration: '2m',
        preAllocatedVUs: 5,
        maxVUs: 10,
    },
    stress: {
        rate: 10,
        duration: '2m',
        preAllocatedVUs: 10,
        maxVUs: 20,
    },
    spike: {
        rate: 15,
        duration: '30s',
        preAllocatedVUs: 15,
        maxVUs: 30,
    },
};

const profileName = __ENV.PROFILE || 'smoke';
const profile = profiles[profileName];

if (!profile) {
    throw new Error(`Unknown PROFILE: ${profileName}`);
}

const orderIds = (__ENV.ORDER_IDS || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);

export function setup() {
    if (!__ENV.BASE_URL || !__ENV.SELLER_TOKEN || orderIds.length === 0) {
        throw new Error(
            'Set BASE_URL, SELLER_TOKEN and ORDER_IDS before running this test.'
        );
    }

    return {
        baseUrl: __ENV.BASE_URL,
        sellerToken: __ENV.SELLER_TOKEN,
        orderIds,
    };
}

export const options = {
    scenarios: {
        rates: {
            executor: 'constant-arrival-rate',
            rate: profile.rate,
            timeUnit: '1s',
            duration: profile.duration,
            preAllocatedVUs: profile.preAllocatedVUs,
            maxVUs: profile.maxVUs,
        },
    },
    thresholds: {
        http_req_duration: [
            'p(95)<500',
            'p(99)<1000',
        ],
        rates_failures: ['rate<0.01'],
        http_req_failed: ['rate<0.01'],
    },
};

const query = `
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
        }
    }
`;

export default function (data) {
    const orderId = orderIds[(__VU + __ITER) % orderIds.length];

    const response = http.post(
        `${data.baseUrl}/graphql`,
        JSON.stringify({
            query,
            variables: { orderId },
        }),
        {
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${data.sellerToken}`,
                'x-correlation-id': __ENV.CORRELATION_ID || `day43-rates-${profileName}`,
            },
            tags: {
                endpoint: 'shippingRates',
                profile: profileName,
            },
        }
    );

    let body;

    try {
        body = response.json();
    } catch {
        body = null;
    }

    const successful = check(response, {
        'HTTP status is 200': (r) => r.status === 200,
        'GraphQL has no errors': () =>
            body !== null && !body.errors,
        'rates are returned': () =>
            Array.isArray(body?.data?.shippingRates?.rates) &&
            body.data.shippingRates.rates.length > 0,
    });

    failures.add(!successful);
}
