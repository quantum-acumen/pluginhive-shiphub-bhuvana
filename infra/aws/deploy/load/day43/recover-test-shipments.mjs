import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.join(scriptDirectory, 'fixtures.json');
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));

if (!fixture.baseUrl || !fixture.sellerToken || !fixture.orderIds?.length) {
  throw new Error('Fixture is missing baseUrl, sellerToken, or orderIds');
}

const headers = {
  'content-type': 'application/json',
  authorization: `Bearer ${fixture.sellerToken}`,
};

async function graphql(query, variables) {
  const response = await fetch(`${fixture.baseUrl}/graphql`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query, variables }),
  });

  const result = await response.json();
  if (!response.ok || result.errors?.length) {
    throw new Error(result.errors?.map(e => e.message).join('; ') || `HTTP ${response.status}`);
  }
  return result.data;
}

const shipmentQuery = `
  query($orderId: ID!) {
    shipment(orderId: $orderId) {
      id trackingNumber carrierCode status labelError
    }
  }
`;

const labelMutation = `
  mutation($orderId: ID!) {
    generateShippingLabel(orderId: $orderId) {
      id trackingNumber carrierCode status labelError
    }
  }
`;

const byOrder = new Map();

for (const s of fixture.shipments ?? []) {
  if (s.orderId) byOrder.set(s.orderId, s);
}

let ready = 0;
let failed = 0;

for (let i = 0; i < fixture.orderIds.length; i++) {
  const orderId = fixture.orderIds[i];

  try {
    let shipment = (await graphql(shipmentQuery, { orderId })).shipment;

    if (!shipment || shipment.status === 'PENDING' || shipment.status === 'LABEL_FAILED') {
      let lastError;

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          shipment = (await graphql(labelMutation, { orderId })).generateShippingLabel;
          if (shipment?.status === 'LABEL_CREATED' && shipment.trackingNumber) break;
          lastError = new Error(`Label status: ${shipment?.status ?? 'missing'}`);
        } catch (error) {
          lastError = error;
        }
      }

      if (!shipment || shipment.status !== 'LABEL_CREATED' || !shipment.trackingNumber) {
        throw lastError ?? new Error('Label generation did not complete');
      }
    }

    if (!shipment.trackingNumber) {
      throw new Error(`Shipment ${shipment.id} has no tracking number`);
    }

    byOrder.set(orderId, {
      orderId,
      shipmentId: shipment.id,
      trackingNumber: shipment.trackingNumber,
      carrierCode: shipment.carrierCode,
    });

    ready++;
    console.log(`Processed ${i + 1}/${fixture.orderIds.length}`);
  } catch (error) {
    failed++;
    console.error(`Order ${i + 1} failed: ${error.message}`);
  }

  fixture.shipments = [...byOrder.values()];
  await writeFile(fixturePath, JSON.stringify(fixture, null, 2), { mode: 0o600 });
}

console.log({ total: fixture.orderIds.length, ready, failed });
