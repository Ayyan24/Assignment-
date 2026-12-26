const Shipment = require('../models/Shipment');
const Rider = require('../models/Rider');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { calculateShipmentPrice, RATE_CARD } = require('../utils/priceCalculator');
const generateTrackingId = require('../utils/generateTrackingId');

/**
 * @desc    Get an instant shipping price estimate (server-side rate card)
 * @route   POST /api/shipments/quote
 * @access  Public
 */
const getQuote = asyncHandler(async (req, res) => {
  const { weightKg, deliveryType, senderCity, receiverCity, codEnabled, codAmount } = req.body;

  const quote = calculateShipmentPrice({
    weightKg,
    deliveryType,
    senderCity,
    receiverCity,
    codEnabled,
    codAmount,
  });

  return res.status(200).json({
    success: true,
    data: {
      ...quote,
      rateCard: {
        currency: RATE_CARD.currency,
        baseFee: RATE_CARD.baseFee,
        ratePerKg: RATE_CARD.ratePerKg,
        intercitySurcharge: RATE_CARD.intercitySurcharge,
        expressMultiplier: RATE_CARD.deliveryMultipliers.Express,
        codFeePercent: RATE_CARD.codFeeRate * 100,
        codMinFee: RATE_CARD.codMinFee,
      },
    },
  });
});

/**
 * @desc    Public parcel tracking by trackingId (sanitizes private phone, address & email)
 * @route   GET /api/shipments/track/:trackingId
 * @access  Public
 */
const trackShipment = asyncHandler(async (req, res, next) => {
  const { trackingId } = req.validatedParams || req.params;

  const shipment = await Shipment.findOne({ trackingId }).select(
    'trackingId status estimatedDelivery sender.city receiver.city packageDetails cod.enabled cod.settlementStatus history createdAt updatedAt'
  );

  if (!shipment) {
    return next(new ApiError(404, `No shipment found with tracking ID '${trackingId}'`));
  }

  return res.status(200).json({
    success: true,
    data: {
      trackingId: shipment.trackingId,
      status: shipment.status,
      estimatedDelivery: shipment.estimatedDelivery,
      originCity: shipment.sender.city,
      destinationCity: shipment.receiver.city,
      packageDetails: shipment.packageDetails,
      isCod: Boolean(shipment.cod && shipment.cod.enabled),
      codStatus: shipment.cod ? shipment.cod.settlementStatus : 'N/A',
      history: shipment.history.map((entry) => ({
        status: entry.status,
        note: entry.note,
        location: entry.location || '',
        timestamp: entry.timestamp,
      })),
      bookedAt: shipment.createdAt,
      lastUpdatedAt: shipment.updatedAt,
    },
  });
});

/**
 * @desc    Create a new shipment (server-side price calculation + tracking ID + initial history)
 * @route   POST /api/shipments
 * @access  Private
 */
const createShipment = asyncHandler(async (req, res) => {
  const { sender, receiver, packageDetails, cod, note } = req.body;

  const codEnabled = Boolean(cod && cod.enabled);
  const codAmount = codEnabled ? Number(cod.amount) : 0;

  // Server-side pricing — client price is never accepted
  const { price, estimatedDelivery, pricingBreakdown } = calculateShipmentPrice({
    weightKg: packageDetails.weightKg,
    deliveryType: packageDetails.deliveryType,
    senderCity: sender.city,
    receiverCity: receiver.city,
    codEnabled,
    codAmount,
  });

  const trackingId = await generateTrackingId(Shipment);

  const shipment = await Shipment.create({
    trackingId,
    user: req.user._id,
    sender,
    receiver,
    packageDetails,
    price,
    pricingBreakdown,
    estimatedDelivery,
    status: 'Pending',
    cod: {
      enabled: codEnabled,
      amount: codAmount,
      fee: pricingBreakdown.codFee,
      settlementStatus: codEnabled ? 'Pending Collection' : 'N/A',
    },
    history: [
      {
        status: 'Pending',
        note: note ? `Booking confirmed. Note: ${note}` : 'Booking confirmed',
        location: sender.city,
        updatedBy: req.user._id,
        timestamp: new Date(),
      },
    ],
  });

  return res.status(201).json({
    success: true,
    message: 'Shipment booked successfully',
    data: shipment,
  });
});

/**
 * @desc    Get logged-in user's shipments (supports ?status=, ?page=, ?limit=)
 * @route   GET /api/shipments/my-shipments
 * @access  Private
 */
const getMyShipments = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.validatedQuery || req.query;

  const filter = { user: req.user._id };
  if (status) {
    filter.status = status;
  }

  const skip = (page - 1) * limit;

  const [shipments, total] = await Promise.all([
    Shipment.find(filter)
      .populate('assignedRider', 'name vehicleType vehicleNumber city status')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Shipment.countDocuments(filter),
  ]);

  return res.status(200).json({
    success: true,
    count: shipments.length,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
    data: shipments,
  });
});

/**
 * @desc    Get a single shipment by ID (owner or admin only)
 * @route   GET /api/shipments/:id
 * @access  Private
 */
const getShipmentById = asyncHandler(async (req, res, next) => {
  const shipment = await Shipment.findById(req.params.id)
    .populate('user', 'name email phone')
    .populate('assignedRider', 'name phone vehicleType vehicleNumber city status');

  if (!shipment) {
    return next(new ApiError(404, 'Shipment not found'));
  }

  const isOwner = shipment.user._id.toString() === req.user._id.toString();
  if (!isOwner && req.user.role !== 'admin') {
    return next(new ApiError(403, 'Forbidden. You can only view your own shipments.'));
  }

  return res.status(200).json({
    success: true,
    data: shipment,
  });
});

/**
 * @desc    Cancel own shipment (only allowed if status is Pending)
 * @route   PATCH /api/shipments/:id/cancel
 * @access  Private
 */
const cancelShipment = asyncHandler(async (req, res, next) => {
  const shipment = await Shipment.findById(req.params.id);

  if (!shipment) {
    return next(new ApiError(404, 'Shipment not found'));
  }

  const isOwner = shipment.user.toString() === req.user._id.toString();
  if (!isOwner && req.user.role !== 'admin') {
    return next(new ApiError(403, 'Forbidden. You can only cancel your own shipments.'));
  }

  if (shipment.status !== 'Pending') {
    return next(
      new ApiError(
        400,
        `Cannot cancel shipment in '${shipment.status}' status. Only 'Pending' shipments can be cancelled.`
      )
    );
  }

  const reason = req.body && req.body.reason ? req.body.reason : 'Cancelled by customer';

  shipment.status = 'Cancelled';
  if (shipment.cod && shipment.cod.enabled) {
    shipment.cod.settlementStatus = 'N/A';
  }
  shipment.history.push({
    status: 'Cancelled',
    note: reason,
    location: shipment.sender.city,
    updatedBy: req.user._id,
    timestamp: new Date(),
  });

  if (shipment.assignedRider) {
    const rider = await Rider.findById(shipment.assignedRider);
    if (rider && rider.activeShipmentsCount > 0) {
      rider.activeShipmentsCount -= 1;
      if (rider.activeShipmentsCount === 0 && rider.status === 'On Delivery') {
        rider.status = 'Available';
      }
      await rider.save();
    }
  }

  await shipment.save();

  return res.status(200).json({
    success: true,
    message: 'Shipment cancelled successfully',
    data: shipment,
  });
});

module.exports = {
  getQuote,
  trackShipment,
  createShipment,
  getMyShipments,
  getShipmentById,
  cancelShipment,
};
