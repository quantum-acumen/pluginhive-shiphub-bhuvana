import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const { default: postgres } = await import('../../shiphub-backend/config/postgres.js');

const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
const orderCount = Number(process.env.ORDER_COUNT || 20);
const email = process.env.TEST_SELLER_EMAIL;
const password = process.env.TEST_SELLER_PASSWORD;

if (!email || !password || password.length < 8) {
  throw new Error('Set TEST_SELLER_EMAIL and TEST_SELLER_PASSWORD.');
}
if (!Number.isInteger(orderCount) || orderCount < 1 || orderCount > 30) {
  throw new Error('ORDER_COUNT must be between 1 and 30.');
}


async function request(url, body, token) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(`${url} returned HTTP ${response.status}: ${data.message || 'Request failed'}`);
  }
  return data;
}

async function graphql(query, variables, token) {
  const result = await request(
    `${baseUrl}/graphql`,
    { query, variables },
    token
  );

  if (result.errors?.length) {
    throw new Error(result.errors.map(error => error.message).join('; '));
  }
  return result.data;
}

try {
  // Register the dedicated test seller if it does not already exist.
  const existing = await postgres.query(
    'SELECT id FROM sellers WHERE LOWER(contact_email) = LOWER($1)',
    [email]
  );

  if (existing.rowCount === 0) {
    const sellerCode = `LOAD-${randomUUID().slice(0, 8)}`;

    await request(`${baseUrl}/auth/register`, {
      seller_code: sellerCode,
      name: 'ShipHub Day 43 Load Test',
      contact_email: email,
      password,
      city: 'Bengaluru',
      pickup_pincode: '560001',
    });
  }

  // Log in to obtain the real seller JWT.
  const login = await request(`${baseUrl}/auth/login`, {
    contact_email: email,
    password,
  });

  const token = login.data?.token;
  if (!token) throw new Error('Seller login did not return a token.');

  const sellerResult = await postgres.query(
    'SELECT id FROM sellers WHERE LOWER(contact_email) = LOWER($1) AND is_active = TRUE',
    [email]
  );

  if (sellerResult.rowCount !== 1) {
    throw new Error('Could not identify exactly one active test seller.');
  }

  const sellerId = sellerResult.rows[0].id;

  // Explicitly assign only MOCK_EXPRESS to this seller.
  const carrierResult = await postgres.query(
    'SELECT id FROM carriers WHERE carrier_code = $1 AND is_active = TRUE',
    ['MOCK_EXPRESS']
  );

  if (carrierResult.rowCount !== 1) {
    throw new Error('Active MOCK_EXPRESS carrier not found.');
  }

  await postgres.query(
    `INSERT INTO seller_carriers
      (seller_id, carrier_id, account_reference, account_number, is_enabled)
     VALUES ($1, $2, $3, $4, TRUE)
     ON CONFLICT (seller_id, carrier_id)
     DO UPDATE SET
       account_reference = EXCLUDED.account_reference,
       account_number = EXCLUDED.account_number,
       is_enabled = TRUE`,
    [sellerId, carrierResult.rows[0].id, 'DAY43-LOAD-TEST', 'DAY43-LOAD-TEST']
  );

  // Create orders through the actual GraphQL API.
  const orderIds = [];

  const createOrderMutation = `
    mutation CreateLoadTestOrder(
      $customer: String!
      $product: String!
      $idempotencyKey: String!
      $shippingAddress: ShippingAddressInput!
      $packageDetails: PackageDetailsInput!
    ) {
      createOrder(
        customer: $customer
        product: $product
        idempotencyKey: $idempotencyKey
        shippingAddress: $shippingAddress
        packageDetails: $packageDetails
      ) {
        id
        status
      }
    }
  `;


  const shipmentFixtures = [];

  const ratesQuery = `
    query LoadTestRates($orderId: ID!) {
      shippingRates(orderId: $orderId) {
        rates {
          carrierCode
          serviceType
        }
      }
    }
  `;

  const selectRateMutation = `
    mutation SelectLoadTestRate(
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
  `;

  const labelMutation = `
    mutation GenerateLoadTestLabel($orderId: ID!) {
      generateShippingLabel(orderId: $orderId) {
        id
        trackingNumber
        carrierCode
        status
      }
    }
  `;

  for (let index = 0; index < orderCount; index += 1) {
    const data = await graphql(
      createOrderMutation,
      {
        customer: `Day43 Load Customer ${index + 1}`,
        product: `Load Test Parcel ${index + 1}`,
        idempotencyKey: `day43-load-${randomUUID()}`,
        shippingAddress: {
          street: 'Test Address',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
          country: 'India',
        },
        packageDetails: {
          weightKg: 1,
          lengthCm: 20,
          widthCm: 15,
          heightCm: 10,
        },
      },
      token
    );

    const orderId = data.createOrder.id;
    orderIds.push(orderId);

    const rateData = await graphql(ratesQuery, { orderId }, token);
    const rate = rateData.shippingRates.rates.find(
      item => item.carrierCode === 'MOCK_EXPRESS'
    );

    if (!rate) {
      throw new Error(`No MOCK_EXPRESS rate for test order ${index + 1}`);
    }

    await graphql(
      selectRateMutation,
      {
        orderId,
        carrierCode: rate.carrierCode,
        serviceType: rate.serviceType,
      },
      token
    );

    const labelData = await graphql(labelMutation, { orderId }, token);
    const shipment = labelData.generateShippingLabel;

    if (!shipment.id || !shipment.trackingNumber) {
      throw new Error(`Label generation failed for test order ${index + 1}`);
    }

    shipmentFixtures.push({
      shipmentId: shipment.id,
      trackingNumber: shipment.trackingNumber,
      carrierCode: shipment.carrierCode,
    });

    console.log(`Created order and shipment ${index + 1}/${orderCount}`);
  }


  const fixture = {
    baseUrl,
    sellerToken: token,
    orderIds,
    shipments: shipmentFixtures,
    createdAt: new Date().toISOString(),
  };

  const fixtureDirectory = path.resolve('load-tests');
  await mkdir(fixtureDirectory, { recursive: true });
  await writeFile(
    path.join(fixtureDirectory, 'fixtures.json'),
    JSON.stringify(fixture, null, 2),
    { mode: 0o600 }
  );

  console.log(`Prepared ${orderIds.length} test orders.`);
  console.log('Fixture saved to load-tests/fixtures.json');
  console.log('Do not commit or share this fixture file.');
} finally {
  await postgres.end();
}
