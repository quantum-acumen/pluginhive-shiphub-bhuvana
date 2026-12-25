import http from 'k6/http';
import { check } from 'k6';
import { Counter, Rate } from 'k6/metrics';

const failures = new Rate('rates_failures');
const statusCounts = {
    http200: new Counter('rates_http_200'),
    http400: new Counter('rates_http_400'),
    http401: new Counter('rates_http_401'),
    http403: new Counter('rates_http_403'),
    http429: new Counter('rates_http_429'),
    http500: new Counter('rates_http_500'),
    http503: new Counter('rates_http_503'),
    other: new Counter('rates_http_other'),
};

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
    capacity: {
        rate: 20,
        duration: '2m',
        preAllocatedVUs: 25,
        maxVUs: 50,
    },
};

const profileName = __ENV.PROFILE || 'smoke';
const profile = profiles[profileName];

if (!profile) {
    throw new Error(`Unknown PROFILE: ${profileName}`);
}

const requestedRate = profileName === 'capacity'
    ? Number(__ENV.CAPACITY_RATE || profile.rate)
    : profile.rate;
const capacityMaxVUs = profileName === 'capacity'
    ? Number(__ENV.CAPACITY_MAX_VUS || profile.maxVUs)
    : profile.maxVUs;
const capacityPreAllocatedVUs = profileName === 'capacity'
    ? Number(__ENV.CAPACITY_PREALLOCATED_VUS || profile.preAllocatedVUs)
    : profile.preAllocatedVUs;

if (!Number.isFinite(requestedRate) || requestedRate < 1) {
    throw new Error(`Invalid capacity rate: ${__ENV.CAPACITY_RATE}`);
}
if (!Number.isInteger(capacityMaxVUs) || !Number.isInteger(capacityPreAllocatedVUs) ||
    capacityPreAllocatedVUs < 1 || capacityMaxVUs < capacityPreAllocatedVUs) {
    throw new Error('Capacity VUs must be positive integers, with max VUs >= preallocated VUs.');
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

    console.log('Day43 rates status counters enabled.');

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
            rate: requestedRate,
            timeUnit: '1s',
            duration: profile.duration,
            preAllocatedVUs: capacityPreAllocatedVUs,
            maxVUs: capacityMaxVUs,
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
    const statusMetric = {
        200: statusCounts.http200,
        400: statusCounts.http400,
        401: statusCounts.http401,
        403: statusCounts.http403,
        429: statusCounts.http429,
        500: statusCounts.http500,
        503: statusCounts.http503,
    }[response.status] || statusCounts.other;
    statusMetric.add(1);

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
    if (!successful) {
        console.error(JSON.stringify({
            event: 'day43_rates_request_failed',
            status: response.status,
            graphqlErrors: body?.errors?.map((error) => error.message) || [],
        }));
    }
}
