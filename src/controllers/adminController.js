const Shipment = require('../models/Shipment');
const Rider = require('../models/Rider');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { generateDeliveryOtp, verifyOtpHash } = require('../utils/otp');

const ALLOWED_TRANSITIONS = {
  Pending: ['Picked Up', 'In Transit', 'Out for Delivery', 'Cancelled'],
  'Picked Up': ['In Transit', 'Out for Delivery', 'Cancelled'],
  'In Transit': ['Out for Delivery', 'Cancelled'],
  'Out for Delivery': ['In Transit', 'Delivered', 'Cancelled'],
  Delivered: [],
  Cancelled: [],
};

const releaseRiderOnComplete = async (riderId, markDelivered = false) => {
  if (!riderId) return;
  const rider = await Rider.findById(riderId);
  if (!rider) return;

  if (rider.activeShipmentsCount > 0) {
    rider.activeShipmentsCount -= 1;
  }
  if (markDelivered) {
    rider.totalDelivered += 1;
  }
  if (rider.activeShipmentsCount === 0 && rider.status === 'On Delivery') {
    rider.status = 'Available';
  }
  await rider.save();
};

const shouldExposeDemoOtp = () => {
  return process.env.EXPOSE_DEMO_OTP === 'true';
};

/**
 * @desc    Admin dashboard statistics using MongoDB Aggregation Pipeline
 * @route   GET /api/admin/stats
 * @access  Admin
 */
const getStats = asyncHandler(async (req, res) => {
  const [result] = await Shipment.aggregate([
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              totalShipments: { $sum: 1 },
              pending: { $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] } },
              pickedUp: { $sum: { $cond: [{ $eq: ['$status', 'Picked Up'] }, 1, 0] } },
              inTransit: { $sum: { $cond: [{ $eq: ['$status', 'In Transit'] }, 1, 0] } },
              outForDelivery: { $sum: { $cond: [{ $eq: ['$status', 'Out for Delivery'] }, 1, 0] } },
              delivered: { $sum: { $cond: [{ $eq: ['$status', 'Delivered'] }, 1, 0] } },
              cancelled: { $sum: { $cond: [{ $eq: ['$status', 'Cancelled'] }, 1, 0] } },
              totalRevenue: {
                $sum: {
                  $cond: [{ $ne: ['$status', 'Cancelled'] }, '$price', 0],
                },
              },
              deliveredRevenue: {
                $sum: {
                  $cond: [{ $eq: ['$status', 'Delivered'] }, '$price', 0],
                },
              },
            },
          },
        ],
        codSummary: [
          { $match: { 'cod.enabled': true } },
          {
            $group: {
              _id: null,
              totalCodShipments: { $sum: 1 },
              pendingCollectionCount: {
                $sum: { $cond: [{ $eq: ['$cod.settlementStatus', 'Pending Collection'] }, 1, 0] },
              },
              pendingCollectionAmount: {
                $sum: { $cond: [{ $eq: ['$cod.settlementStatus', 'Pending Collection'] }, '$cod.amount', 0] },
              },
              collectedCount: {
                $sum: { $cond: [{ $eq: ['$cod.settlementStatus', 'Collected'] }, 1, 0] },
              },
              collectedAmount: {
                $sum: { $cond: [{ $eq: ['$cod.settlementStatus', 'Collected'] }, '$cod.amount', 0] },
              },
              settledCount: {
                $sum: { $cond: [{ $eq: ['$cod.settlementStatus', 'Settled'] }, 1, 0] },
              },
              settledAmount: {
                $sum: { $cond: [{ $eq: ['$cod.settlementStatus', 'Settled'] }, '$cod.amount', 0] },
              },
            },
          },
        ],
        statusBreakdown: [
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
              revenue: { $sum: '$price' },
            },
          },
          { $project: { _id: 0, status: '$_id', count: 1, revenue: 1 } },
          { $sort: { count: -1 } },
        ],
        deliveryTypeBreakdown: [
          {
            $group: {
              _id: '$packageDetails.deliveryType',
              count: { $sum: 1 },
              revenue: {
                $sum: {
                  $cond: [{ $ne: ['$status', 'Cancelled'] }, '$price', 0],
                },
              },
            },
          },
          { $project: { _id: 0, deliveryType: '$_id', count: 1, revenue: 1 } },
        ],
        topDestinationCities: [
          { $group: { _id: '$receiver.city', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 5 },
          { $project: { _id: 0, city: '$_id', count: 1 } },
        ],
      },
    },
  ]);

  const rawTotals = result.totals[0] || {
    totalShipments: 0,
    pending: 0,
    pickedUp: 0,
    inTransit: 0,
    outForDelivery: 0,
    delivered: 0,
    cancelled: 0,
    totalRevenue: 0,
    deliveredRevenue: 0,
  };

  const billableCount = rawTotals.totalShipments - rawTotals.cancelled;
  const averageOrderValue = billableCount > 0 ? Math.round(rawTotals.totalRevenue / billableCount) : 0;

  const codSummary = result.codSummary[0] || {
    totalCodShipments: 0,
    pendingCollectionCount: 0,
    pendingCollectionAmount: 0,
    collectedCount: 0,
    collectedAmount: 0,
    settledCount: 0,
    settledAmount: 0,
  };

  delete rawTotals._id;
  delete codSummary._id;

  const activeRidersCount = await Rider.countDocuments({ status: { $ne: 'Inactive' } });

  return res.status(200).json({
    success: true,
    data: {
      currency: 'PKR',
      summary: {
        ...rawTotals,
        averageOrderValue,
        activeRidersCount,
      },
      codSummary,
      statusBreakdown: result.statusBreakdown,
      deliveryTypeBreakdown: result.deliveryTypeBreakdown,
      topDestinationCities: result.topDestinationCities,
    },
  });
});

/**
 * @desc    Get all shipments (supports ?status=, ?codStatus=, ?search=, ?page=, ?limit=)
 * @route   GET /api/admin/shipments
 * @access  Admin
 */
const getAllShipments = asyncHandler(async (req, res) => {
  const { status, codStatus, search, page, limit } = req.validatedQuery || req.query;

  const filter = {};
  if (status) filter.status = status;
  if (codStatus) filter['cod.settlementStatus'] = codStatus;

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [
      { trackingId: regex },
      { 'sender.name': regex },
      { 'sender.city': regex },
      { 'receiver.name': regex },
      { 'receiver.city': regex },
    ];
  }

  const skip = (page - 1) * limit;

  const [shipments, total] = await Promise.all([
    Shipment.find(filter)
      .populate('user', 'name email phone role')
      .populate('assignedRider', 'name phone vehicleType vehicleNumber city status')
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
 * @desc    Update shipment status & append audit entry to history
 * @route   PATCH /api/admin/shipments/:id/status
 * @access  Admin
 */
const updateShipmentStatus = asyncHandler(async (req, res, next) => {
  const { status, note, location } = req.body;

  const shipment = await Shipment.findById(req.params.id);
  if (!shipment) {
    return next(new ApiError(404, 'Shipment not found'));
  }

  if (shipment.status === status) {
    return next(new ApiError(400, `Shipment is already in '${status}' status`));
  }

  const allowedNext = ALLOWED_TRANSITIONS[shipment.status] || [];
  if (!allowedNext.includes(status)) {
    return next(
      new ApiError(
        400,
        `Invalid status transition from '${shipment.status}' to '${status}'. Allowed: ${
          allowedNext.length > 0 ? allowedNext.join(', ') : 'none (terminal status)'
        }`
      )
    );
  }

  shipment.status = status;
  shipment.history.push({
    status,
    note,
    location: location || '',
    updatedBy: req.user._id,
    timestamp: new Date(),
  });

  let otpPayload = undefined;

  if (status === 'Out for Delivery') {
    const { otp, codeHash, expiresAt } = generateDeliveryOtp();
    shipment.deliveryOtp = {
      codeHash,
      expiresAt,
      verified: false,
      verifiedAt: null,
      attempts: 0,
    };
    otpPayload = {
      otpDispatched: true,
      expiresAt,
      ...(shouldExposeDemoOtp() ? { demoOtp: otp } : {}),
    };
  }

  if (status === 'Delivered') {
    if (shipment.cod && shipment.cod.enabled && shipment.cod.settlementStatus === 'Pending Collection') {
      shipment.cod.settlementStatus = 'Collected';
      shipment.cod.collectedAt = new Date();
    }
    await releaseRiderOnComplete(shipment.assignedRider, true);
  }

  if (status === 'Cancelled') {
    if (shipment.cod && shipment.cod.enabled) {
      shipment.cod.settlementStatus = 'N/A';
    }
    await releaseRiderOnComplete(shipment.assignedRider, false);
  }

  await shipment.save();

  const response = {
    success: true,
    message: `Shipment status updated to '${status}'`,
    data: shipment,
  };

  if (otpPayload) {
    response.deliveryOtpMeta = otpPayload;
  }

  return res.status(200).json(response);
});

/**
 * @desc    Delete a shipment record
 * @route   DELETE /api/admin/shipments/:id
 * @access  Admin
 */
const deleteShipment = asyncHandler(async (req, res, next) => {
  const shipment = await Shipment.findById(req.params.id);
  if (!shipment) {
    return next(new ApiError(404, 'Shipment not found'));
  }

  const isActive = !['Delivered', 'Cancelled'].includes(shipment.status);
  if (isActive && shipment.assignedRider) {
    await releaseRiderOnComplete(shipment.assignedRider, false);
  }

  await shipment.deleteOne();

  return res.status(200).json({
    success: true,
    message: `Shipment '${shipment.trackingId}' deleted successfully`,
  });
});

/**
 * @desc    Assign or reassign a delivery rider to a shipment
 * @route   PATCH /api/admin/shipments/:id/assign-rider
 * @access  Admin
 */
const assignRider = asyncHandler(async (req, res, next) => {
  const { riderId, note } = req.body;

  const [shipment, newRider] = await Promise.all([
    Shipment.findById(req.params.id),
    Rider.findById(riderId),
  ]);

  if (!shipment) {
    return next(new ApiError(404, 'Shipment not found'));
  }

  if (['Delivered', 'Cancelled'].includes(shipment.status)) {
    return next(
      new ApiError(400, `Cannot assign a rider to a shipment in '${shipment.status}' status`)
    );
  }

  if (!newRider) {
    return next(new ApiError(404, 'Rider not found'));
  }

  if (newRider.status === 'Inactive') {
    return next(new ApiError(400, `Rider '${newRider.name}' is currently Inactive`));
  }

  const previousRiderId = shipment.assignedRider ? shipment.assignedRider.toString() : null;
  if (previousRiderId === newRider._id.toString()) {
    return next(new ApiError(400, `Rider '${newRider.name}' is already assigned to this shipment`));
  }

  // Release previous rider if reassigning
  if (previousRiderId) {
    await releaseRiderOnComplete(previousRiderId, false);
  }

  shipment.assignedRider = newRider._id;
  shipment.history.push({
    status: shipment.status,
    note: note || `Assigned to rider ${newRider.name} (${newRider.vehicleType} - ${newRider.vehicleNumber})`,
    location: newRider.city,
    updatedBy: req.user._id,
    timestamp: new Date(),
  });

  newRider.activeShipmentsCount += 1;
  newRider.status = 'On Delivery';

  await Promise.all([shipment.save(), newRider.save()]);
  await shipment.populate('assignedRider', 'name phone vehicleType vehicleNumber city status');

  return res.status(200).json({
    success: true,
    message: `Rider '${newRider.name}' assigned to shipment '${shipment.trackingId}'`,
    data: shipment,
  });
});

/**
 * @desc    Generate or regenerate a 6-digit Proof-of-Delivery OTP for a shipment
 * @route   POST /api/admin/shipments/:id/generate-otp
 * @access  Admin
 */
const generateShipmentOtp = asyncHandler(async (req, res, next) => {
  const shipment = await Shipment.findById(req.params.id);
  if (!shipment) {
    return next(new ApiError(404, 'Shipment not found'));
  }

  if (shipment.status !== 'Out for Delivery') {
    return next(
      new ApiError(
        400,
        `Delivery OTP can only be generated when shipment is 'Out for Delivery' (current: '${shipment.status}')`
      )
    );
  }

  const { otp, codeHash, expiresAt } = generateDeliveryOtp();

  shipment.deliveryOtp = {
    codeHash,
    expiresAt,
    verified: false,
    verifiedAt: null,
    attempts: 0,
  };

  shipment.history.push({
    status: shipment.status,
    note: 'Delivery verification OTP generated and dispatched to recipient',
    location: shipment.receiver.city,
    updatedBy: req.user._id,
    timestamp: new Date(),
  });

  await shipment.save();

  return res.status(200).json({
    success: true,
    message: 'Delivery OTP generated successfully',
    data: {
      trackingId: shipment.trackingId,
      expiresAt,
      ...(shouldExposeDemoOtp() ? { demoOtp: otp } : {}),
    },
  });
});

/**
 * @desc    Verify Proof-of-Delivery OTP and mark shipment Delivered
 * @route   POST /api/admin/shipments/:id/verify-otp
 * @access  Admin
 */
const verifyShipmentOtp = asyncHandler(async (req, res, next) => {
  const { otp, note, location } = req.body;
  const maxAttempts = Number(process.env.OTP_MAX_ATTEMPTS) || 5;

  const shipment = await Shipment.findById(req.params.id).select('+deliveryOtp.codeHash');
  if (!shipment) {
    return next(new ApiError(404, 'Shipment not found'));
  }

  if (shipment.status !== 'Out for Delivery') {
    return next(
      new ApiError(
        400,
        `OTP verification is only valid for 'Out for Delivery' shipments (current: '${shipment.status}')`
      )
    );
  }

  if (!shipment.deliveryOtp || !shipment.deliveryOtp.codeHash) {
    return next(new ApiError(400, 'No delivery OTP has been generated for this shipment'));
  }

  if (shipment.deliveryOtp.verified) {
    return next(new ApiError(400, 'Delivery OTP has already been verified'));
  }

  if (shipment.deliveryOtp.attempts >= maxAttempts) {
    return next(
      new ApiError(429, 'Maximum OTP verification attempts exceeded. Please generate a new OTP.')
    );
  }

  if (shipment.deliveryOtp.expiresAt && new Date() > new Date(shipment.deliveryOtp.expiresAt)) {
    return next(new ApiError(400, 'Delivery OTP has expired. Please generate a new OTP.'));
  }

  const isMatch = verifyOtpHash(otp, shipment.deliveryOtp.codeHash);
  if (!isMatch) {
    shipment.deliveryOtp.attempts += 1;
    await shipment.save();
    const remaining = Math.max(0, maxAttempts - shipment.deliveryOtp.attempts);
    return next(new ApiError(400, `Invalid OTP. ${remaining} attempt(s) remaining.`));
  }

  shipment.deliveryOtp.verified = true;
  shipment.deliveryOtp.verifiedAt = new Date();
  shipment.deliveryOtp.codeHash = null;
  shipment.status = 'Delivered';

  if (shipment.cod && shipment.cod.enabled && shipment.cod.settlementStatus === 'Pending Collection') {
    shipment.cod.settlementStatus = 'Collected';
    shipment.cod.collectedAt = new Date();
  }

  shipment.history.push({
    status: 'Delivered',
    note: note || 'Delivered — Proof of Delivery verified via recipient OTP',
    location: location || shipment.receiver.city,
    updatedBy: req.user._id,
    timestamp: new Date(),
  });

  await releaseRiderOnComplete(shipment.assignedRider, true);
  await shipment.save();

  return res.status(200).json({
    success: true,
    message: 'OTP verified. Shipment marked as Delivered.',
    data: {
      id: shipment._id,
      trackingId: shipment.trackingId,
      status: shipment.status,
      deliveryOtpVerifiedAt: shipment.deliveryOtp.verifiedAt,
      codStatus: shipment.cod.settlementStatus,
      history: shipment.history,
    },
  });
});

/**
 * @desc    List COD shipments and aggregated collection/settlement totals
 * @route   GET /api/admin/cod/pending
 * @access  Admin
 */
const getCodLedger = asyncHandler(async (req, res) => {
  const { status, page, limit } = req.validatedQuery || req.query;

  const filter = { 'cod.enabled': true };
  if (status) {
    filter['cod.settlementStatus'] = status;
  } else {
    filter['cod.settlementStatus'] = { $in: ['Pending Collection', 'Collected'] };
  }

  const skip = (page - 1) * limit;

  const [shipments, total, totalsAgg] = await Promise.all([
    Shipment.find(filter)
      .populate('user', 'name email phone')
      .populate('assignedRider', 'name phone city')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit),
    Shipment.countDocuments(filter),
    Shipment.aggregate([
      { $match: { 'cod.enabled': true } },
      {
        $group: {
          _id: '$cod.settlementStatus',
          count: { $sum: 1 },
          totalAmount: { $sum: '$cod.amount' },
          totalFees: { $sum: '$cod.fee' },
        },
      },
      { $project: { _id: 0, settlementStatus: '$_id', count: 1, totalAmount: 1, totalFees: 1 } },
    ]),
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
    summary: totalsAgg,
    data: shipments,
  });
});

/**
 * @desc    Mark a collected COD shipment as Settled (remitted to merchant/sender)
 * @route   PATCH /api/admin/shipments/:id/cod-settle
 * @access  Admin
 */
const settleCod = asyncHandler(async (req, res, next) => {
  const { settlementReference, note } = req.body;

  const shipment = await Shipment.findById(req.params.id);
  if (!shipment) {
    return next(new ApiError(404, 'Shipment not found'));
  }

  if (!shipment.cod || !shipment.cod.enabled) {
    return next(new ApiError(400, 'This shipment does not have Cash on Delivery (COD) enabled'));
  }

  if (shipment.cod.settlementStatus !== 'Collected') {
    return next(
      new ApiError(
        400,
        `Only 'Collected' COD shipments can be settled (current status: '${shipment.cod.settlementStatus}')`
      )
    );
  }

  shipment.cod.settlementStatus = 'Settled';
  shipment.cod.settledAt = new Date();
  shipment.cod.settlementReference = settlementReference;

  shipment.history.push({
    status: shipment.status,
    note: note || `COD amount of PKR ${shipment.cod.amount} settled (Ref: ${settlementReference})`,
    location: 'Finance / Settlement Desk',
    updatedBy: req.user._id,
    timestamp: new Date(),
  });

  await shipment.save();

  return res.status(200).json({
    success: true,
    message: 'COD settlement recorded successfully',
    data: shipment,
  });
});

module.exports = {
  getStats,
  getAllShipments,
  updateShipmentStatus,
  deleteShipment,
  assignRider,
  generateShipmentOtp,
  verifyShipmentOtp,
  getCodLedger,
  settleCod,
};
