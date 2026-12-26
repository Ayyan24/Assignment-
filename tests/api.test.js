const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-for-unit-tests-only-123456';
process.env.EXPOSE_DEMO_OTP = 'true';

const { calculateShipmentPrice } = require('../src/utils/priceCalculator');
const { generateDeliveryOtp, verifyOtpHash } = require('../src/utils/otp');
const generateTrackingId = require('../src/utils/generateTrackingId');
const { registerSchema } = require('../src/validators/authValidator');
const { createShipmentSchema, myShipmentsQuerySchema, trackShipmentParamsSchema } = require('../src/validators/shipmentValidator');
const validate = require('../src/middleware/validate');
const express = require('express');
const { updateStatusSchema, verifyOtpSchema, settleCodSchema } = require('../src/validators/adminValidator');
const app = require('../src/app');

const makeRequest = (server, method, path, body = null, headers = {}) =>
  new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body !== null ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers: {
          ...(payload !== null
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
              }
            : {}),
          ...headers,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, body: JSON.parse(data), headers: res.headers });
          } catch {
            resolve({ status: res.statusCode, body: data, headers: res.headers });
          }
        });
      }
    );
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });

describe('Server-side Pricing Calculator', () => {
  it('calculates same-city Standard shipping without COD', () => {
    const result = calculateShipmentPrice({
      weightKg: 1.2,
      deliveryType: 'Standard',
      senderCity: 'Karachi',
      receiverCity: 'karachi',
    });
    // ceil(1.2)=2 -> 200 + 240 + 0 = 440
    assert.equal(result.price, 440);
    assert.equal(result.pricingBreakdown.isIntercity, false);
    assert.equal(result.pricingBreakdown.codFee, 0);
  });

  it('calculates intercity Express shipping with percentage COD fee', () => {
    const result = calculateShipmentPrice({
      weightKg: 2.5,
      deliveryType: 'Express',
      senderCity: 'Karachi',
      receiverCity: 'Lahore',
      codEnabled: true,
      codAmount: 12000,
    });
    // ceil(2.5)=3 -> (200 + 360 + 100) * 1.6 = 1056; COD fee = 240 -> 1296
    assert.equal(result.price, 1296);
    assert.equal(result.pricingBreakdown.shippingSubtotal, 1056);
    assert.equal(result.pricingBreakdown.codFee, 240);
  });

  it('enforces minimum COD fee of 50 PKR for small COD orders', () => {
    const result = calculateShipmentPrice({
      weightKg: 1,
      deliveryType: 'Standard',
      senderCity: 'Lahore',
      receiverCity: 'Lahore',
      codEnabled: true,
      codAmount: 500,
    });
    assert.equal(result.pricingBreakdown.codFee, 50);
  });

  it('rejects non-positive weights', () => {
    assert.throws(() => calculateShipmentPrice({ weightKg: 0, deliveryType: 'Standard' }));
  });
});

describe('OTP Proof-of-Delivery Utilities', () => {
  it('generates a 6-digit OTP and verifies against its SHA-256 hash', () => {
    const { otp, codeHash, expiresAt } = generateDeliveryOtp();
    assert.match(otp, /^\d{6}$/);
    assert.notEqual(otp, codeHash);
    assert.ok(expiresAt instanceof Date && expiresAt.getTime() > Date.now());
    assert.equal(verifyOtpHash(otp, codeHash), true);
    assert.equal(verifyOtpHash('000000', codeHash), otp === '000000');
  });
});

describe('Tracking ID Generator', () => {
  it('retries on collision and returns a TRK-XXXXXX string', async () => {
    let calls = 0;
    const fakeModel = {
      exists: async () => {
        calls += 1;
        return calls <= 2; // Simulate 2 collisions then unique
      },
    };
    const id = await generateTrackingId(fakeModel);
    assert.match(id, /^TRK-\d{6}$/);
    assert.equal(calls, 3);
  });
});

describe('Zod Validators & Mass-Assignment Protection', () => {
  it('strips client-supplied role on registration', () => {
    const parsed = registerSchema.safeParse({
      body: {
        name: 'Hacker',
        email: 'TEST@EXAMPLE.COM',
        password: 'Password123',
        phone: '+92-300-0000000',
        role: 'admin',
      },
    });
    assert.equal(parsed.success, true);
    assert.equal(parsed.data.body.email, 'test@example.com');
    assert.equal('role' in parsed.data.body, false);
  });

  it('strips client-supplied price/status/trackingId on shipment creation', () => {
    const parsed = createShipmentSchema.safeParse({
      body: {
        sender: { name: 'Sender Name', phone: '03001234567', city: 'Karachi', address: '123 Main Street' },
        receiver: { name: 'Receiver Name', phone: '03007654321', city: 'Lahore', address: '456 Mall Road' },
        packageDetails: { category: 'Books', weightKg: 2, deliveryType: 'Standard' },
        price: 1,
        status: 'Delivered',
        trackingId: 'TRK-FAKE',
      },
    });
    assert.equal(parsed.success, true);
    assert.equal('price' in parsed.data.body, false);
    assert.equal('status' in parsed.data.body, false);
    assert.equal('trackingId' in parsed.data.body, false);
  });

  it('rejects COD enabled with zero amount', () => {
    const parsed = createShipmentSchema.safeParse({
      body: {
        sender: { name: 'Sender Name', phone: '03001234567', city: 'Karachi', address: '123 Main Street' },
        receiver: { name: 'Receiver Name', phone: '03007654321', city: 'Lahore', address: '456 Mall Road' },
        packageDetails: { category: 'Books', weightKg: 2, deliveryType: 'Standard' },
        cod: { enabled: true, amount: 0 },
      },
    });
    assert.equal(parsed.success, false);
  });

  it('validates admin OTP, status, and COD settlement schemas', () => {
    const id = '507f1f77bcf86cd799439011';
    assert.equal(
      updateStatusSchema.safeParse({ params: { id }, body: { status: 'In Transit', note: 'Departed hub' } }).success,
      true
    );
    assert.equal(
      verifyOtpSchema.safeParse({ params: { id }, body: { otp: '12345' } }).success,
      false
    );
    assert.equal(
      verifyOtpSchema.safeParse({ params: { id }, body: { otp: '123456' } }).success,
      true
    );
    assert.equal(
      settleCodSchema.safeParse({ params: { id }, body: { settlementReference: 'STL-999' } }).success,
      true
    );
  });
});

describe('Express HTTP Layer', () => {
  it('serves root metadata, health check, quote endpoint, and clean 400/401/404 errors', async () => {
    const server = await new Promise((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      const root = await makeRequest(server, 'GET', '/');
      assert.equal(root.status, 200);
      assert.equal(root.body.success, true);

      const health = await makeRequest(server, 'GET', '/api/health');
      assert.equal(health.status, 200);
      assert.equal(health.body.status, 'ok');

      const quote = await makeRequest(server, 'POST', '/api/shipments/quote', {
        weightKg: 2.5,
        deliveryType: 'Express',
        senderCity: 'Karachi',
        receiverCity: 'Lahore',
        codEnabled: true,
        codAmount: 12000,
      });
      assert.equal(quote.status, 200);
      assert.equal(quote.body.data.price, 1296);

      const badQuote = await makeRequest(server, 'POST', '/api/shipments/quote', {
        weightKg: -5,
        deliveryType: 'Rocket',
      });
      assert.equal(badQuote.status, 400);
      assert.equal(badQuote.body.success, false);
      assert.ok(Array.isArray(badQuote.body.errors));

      const unauthorized = await makeRequest(server, 'GET', '/api/auth/me');
      assert.equal(unauthorized.status, 401);
      assert.equal(unauthorized.body.success, false);

      const adminUnauthorized = await makeRequest(server, 'GET', '/api/admin/stats');
      assert.equal(adminUnauthorized.status, 401);

      const missing = await makeRequest(server, 'GET', '/api/does-not-exist');
      assert.equal(missing.status, 404);
      assert.equal(missing.body.success, false);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('persists coerced query defaults and transformed params under Express 5', async () => {
    const miniApp = express();
    miniApp.get('/q', validate(myShipmentsQuerySchema), (req, res) => {
      res.json(req.validatedQuery);
    });
    miniApp.get('/t/:trackingId', validate(trackShipmentParamsSchema), (req, res) => {
      res.json(req.validatedParams);
    });

    const server = await new Promise((resolve) => {
      const s = miniApp.listen(0, () => resolve(s));
    });

    try {
      const qRes = await makeRequest(server, 'GET', '/q?status=Pending&page=3');
      assert.equal(qRes.status, 200);
      assert.deepEqual(qRes.body, { status: 'Pending', page: 3, limit: 20 });

      const tRes = await makeRequest(server, 'GET', '/t/trk-100101');
      assert.equal(tRes.status, 200);
      assert.deepEqual(tRes.body, { trackingId: 'TRK-100101' });
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
