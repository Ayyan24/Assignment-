/**
 * Server-side shipping price calculator (PKR).
 * Never trusts client-provided prices or totals.
 *
 * Pricing Formula:
 *   baseFee        = 200 PKR (Standard) | 200 PKR (Express)
 *   weightCharge   = ceil(weightKg) * 120 PKR
 *   intercityFee   = 100 PKR when senderCity !== receiverCity (case-insensitive)
 *   subtotal       = (baseFee + weightCharge + intercityFee) * deliveryMultiplier
 *                    where Standard = 1.0, Express = 1.6
 *   codHandlingFee = COD enabled ? max(50, round(codAmount * 0.02)) : 0
 *   totalPrice     = round(subtotal + codHandlingFee)
 */
const RATE_CARD = {
  currency: 'PKR',
  baseFee: 200,
  ratePerKg: 120,
  intercitySurcharge: 100,
  deliveryMultipliers: {
    Standard: 1.0,
    Express: 1.6,
  },
  codFeeRate: 0.02,
  codMinFee: 50,
  estimatedDays: {
    Standard: { sameCity: '1-2 business days', intercity: '3-5 business days' },
    Express: { sameCity: 'Same / next day', intercity: '1-2 business days' },
  },
};

const normalizeCity = (city = '') => String(city).trim().toLowerCase();

const calculateShipmentPrice = ({
  weightKg,
  deliveryType = 'Standard',
  senderCity = '',
  receiverCity = '',
  codEnabled = false,
  codAmount = 0,
}) => {
  const numericWeight = Number(weightKg);
  if (!Number.isFinite(numericWeight) || numericWeight <= 0) {
    throw new Error('weightKg must be a positive number');
  }

  const multiplier = RATE_CARD.deliveryMultipliers[deliveryType];
  if (!multiplier) {
    throw new Error(`Invalid deliveryType: ${deliveryType}`);
  }

  const billedWeightKg = Math.ceil(numericWeight);
  const weightCharge = billedWeightKg * RATE_CARD.ratePerKg;
  const isIntercity =
    senderCity && receiverCity
      ? normalizeCity(senderCity) !== normalizeCity(receiverCity)
      : false;
  const intercityFee = isIntercity ? RATE_CARD.intercitySurcharge : 0;

  const preMultiplier = RATE_CARD.baseFee + weightCharge + intercityFee;
  const shippingSubtotal = Math.round(preMultiplier * multiplier);

  const sanitizedCodAmount = codEnabled ? Math.max(0, Number(codAmount) || 0) : 0;
  const codFee = codEnabled
    ? Math.max(RATE_CARD.codMinFee, Math.round(sanitizedCodAmount * RATE_CARD.codFeeRate))
    : 0;

  const totalPrice = shippingSubtotal + codFee;

  const estimatedDelivery = isIntercity
    ? RATE_CARD.estimatedDays[deliveryType].intercity
    : RATE_CARD.estimatedDays[deliveryType].sameCity;

  return {
    price: totalPrice,
    estimatedDelivery,
    pricingBreakdown: {
      currency: RATE_CARD.currency,
      baseFee: RATE_CARD.baseFee,
      billedWeightKg,
      weightCharge,
      isIntercity,
      intercityFee,
      deliveryType,
      deliveryMultiplier: multiplier,
      shippingSubtotal,
      codFee,
      totalPrice,
    },
  };
};

module.exports = { calculateShipmentPrice, RATE_CARD };
