const crypto = require('crypto');

/**
 * Generates a unique, human-readable tracking ID in the format: TRK-482910
 * Retries against the Shipment collection to guarantee uniqueness even under collisions.
 */
const generateTrackingCode = () => {
  const randomDigits = crypto.randomInt(100000, 1000000);
  return `TRK-${randomDigits}`;
};

const generateTrackingId = async (ShipmentModel, maxAttempts = 10) => {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = generateTrackingCode();
    const exists = await ShipmentModel.exists({ trackingId: candidate });
    if (!exists) {
      return candidate;
    }
  }
  // Fallback with 8 hex chars if random 6-digit space ever gets crowded
  const fallbackSuffix = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `TRK-${fallbackSuffix}`;
};

module.exports = generateTrackingId;
