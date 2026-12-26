import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const baseUrl = process.env.BASE_URL || 'http://localhost:3000';
const orderCount = Number(process.env.ORDER_COUNT || 20);
const sellerId = randomUUID().replaceAll('-', '').slice(0, 12);
const email = process.env.TEST_SELLER_EMAIL || `shiphub-day43-load-${sellerId}@example.test`;
const password = process.env.TEST_SELLER_PASSWORD || `Load-${randomUUID()}-Aa9!`;
const createManifest = process.env.CREATE_TEST_MANIFEST === 'true';
const fixturePath = process.env.FIXTURE_OUTPUT || path.join(scriptDirectory, 'fixtures.json');
const refreshTokenOnly = process.env.REFRESH_TOKEN_ONLY === 'true';

if (refreshTokenOnly && (!process.env.TEST_SELLER_EMAIL || !process.env.TEST_SELLER_PASSWORD)) {
  throw new Error('REFRESH_TOKEN_ONLY requires TEST_SELLER_EMAIL and TEST_SELLER_PASSWORD for the fixture seller.');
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

let login;
try {
  login = await request(`${baseUrl}/auth/login`, {
    contact_email: email,
    password,
  });
} catch (error) {
  if (refreshTokenOnly) {
    throw new Error(
      `Fixture seller login failed (${error.message}); refusing to register another seller in token-refresh mode.`
    );
  }
  const sellerCode = `LOAD-${randomUUID().slice(0, 8)}`;
  await request(`${baseUrl}/auth/register`, {
    seller_code: sellerCode,
    name: 'ShipHub Day 43 Load Test',
    contact_email: email,
    password,
    city: 'Bengaluru',
    pickup_pincode: '560001',
  });
  login = await request(`${baseUrl}/auth/login`, {
    contact_email: email,
    password,
  });
}

const token = login.data?.token;
if (!token) throw new Error('Seller login did not return a token.');

if (refreshTokenOnly) {
  const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
  if (!Array.isArray(fixture.orderIds) || fixture.orderIds.length === 0) {
    throw new Error(`Fixture ${fixturePath} has no orderIds; refusing to overwrite it.`);
  }
  fixture.sellerToken = token;
  fixture.sellerEmail = email;
  fixture.baseUrl = baseUrl;
  fixture.tokenRefreshedAt = new Date().toISOString();
  await writeFile(fixturePath, JSON.stringify(fixture, null, 2), { mode: 0o600 });
  console.log(`Refreshed seller token for ${fixture.orderIds.length} existing orders.`);
  console.log(`Fixture saved to ${fixturePath}`);
  process.exit(0);
}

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


  let manifest;
  if (createManifest && shipmentFixtures.length > 0) {
    const manifestData = await graphql(`
      mutation CreateLoadTestManifest($shipmentIds: [ID!]!) {
        createManifest(shipmentIds: $shipmentIds) {
          id
          manifestReference
          shipmentIds
        }
      }
    `, { shipmentIds: shipmentFixtures.map(shipment => shipment.shipmentId) }, token);
    manifest = manifestData.createManifest;
    console.log(`Created test manifest ${manifest.manifestReference}.`);
  }

  const fixture = {
    baseUrl,
    sellerEmail: email,
    sellerToken: token,
    orderIds,
    shipments: shipmentFixtures,
    ...(manifest ? { manifest } : {}),
    createdAt: new Date().toISOString(),
  };

  await mkdir(path.dirname(fixturePath), { recursive: true });
  await writeFile(
    fixturePath,
    JSON.stringify(fixture, null, 2),
    { mode: 0o600 }
  );

  console.log(`Prepared ${orderIds.length} test orders.`);
  console.log(`Fixture saved to ${fixturePath}`);
  console.log('Do not commit or share this fixture file.');
