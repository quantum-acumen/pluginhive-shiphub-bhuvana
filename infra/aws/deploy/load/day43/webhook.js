import http from 'k6/http';
import { check, fail } from 'k6';
import { Counter } from 'k6/metrics';
import { SharedArray } from 'k6/data';
import exec from 'k6/execution';

const shipments = new SharedArray('test shipments', () =>
  JSON.parse(open(__ENV.FIXTURE_FILE || './fixtures.json')).shipments
);

const eventFailures = new Counter('webhook_failures');
const statusCounts = {
  accepted: new Counter('webhook_http_202'),
  badRequest: new Counter('webhook_http_400'),
  unauthorized: new Counter('webhook_http_401'),
  rateLimited: new Counter('webhook_http_429'),
  serverError: new Counter('webhook_http_500'),
  unavailable: new Counter('webhook_http_503'),
  other: new Counter('webhook_http_other'),
};

const profiles = {
  smoke:  { rate: 1,  duration: '30s', preAllocatedVUs: 2,  maxVUs: 5 },
  load:   { rate: 5,  duration: '2m',  preAllocatedVUs: 5,  maxVUs: 10 },
  stress: { rate: 10, duration: '2m',  preAllocatedVUs: 10, maxVUs: 20 },
  spike:  { rate: 15, duration: '30s', preAllocatedVUs: 15, maxVUs: 20 },
};

const profileName = __ENV.PROFILE || 'smoke';
const profile = profiles[profileName];

if (!profile) {
  throw new Error(`Unknown PROFILE: ${profileName}`);
}

export const options = {
  scenarios: {
    webhook_load: {
      executor: 'constant-arrival-rate',
      rate: profile.rate,
      timeUnit: '1s',
      duration: profile.duration,
      preAllocatedVUs: profile.preAllocatedVUs,
      maxVUs: profile.maxVUs,
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.01'],
    webhook_failures: ['count==0'],
  },
};

export function setup() {
  if (!__ENV.BASE_URL || !__ENV.CARRIER_WEBHOOK_SECRET) {
    fail('Set BASE_URL and CARRIER_WEBHOOK_SECRET; do not hardcode secrets.');
  }
  if (!shipments.length) {
    fail('fixtures.json contains no test shipments.');
  }
}

export default function () {
  const index = exec.scenario.iterationInTest;
  const shipment = shipments[index % shipments.length];
  const eventType = __ENV.EVENT_TYPE || 'PICKED_UP';

  const response = http.post(
    `${__ENV.BASE_URL}/webhooks/carrier`,
    JSON.stringify({
      // Reusing the same fixture after baseline makes retries idempotent.
      eventId: `DAY43-${eventType}-${shipment.shipmentId}`,
      shipmentId: shipment.shipmentId,
      trackingNumber: shipment.trackingNumber,
      carrierCode: shipment.carrierCode,
      eventType,
      timestamp: new Date().toISOString(),
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-secret': __ENV.CARRIER_WEBHOOK_SECRET,
        'x-correlation-id': __ENV.CORRELATION_ID || `day43-webhook-${profileName}-${eventType}`,
      },
    }
  );

  const ok = check(response, {
    'backend accepted webhook (202)': (r) => r.status === 202,
  });
  const statusMetric = {
    202: statusCounts.accepted,
    400: statusCounts.badRequest,
    401: statusCounts.unauthorized,
    429: statusCounts.rateLimited,
    500: statusCounts.serverError,
    503: statusCounts.unavailable,
  }[response.status] || statusCounts.other;
  statusMetric.add(1);

  if (!ok) eventFailures.add(1);
}
