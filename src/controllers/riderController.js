const Rider = require('../models/Rider');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Add a new delivery rider to the fleet
 * @route   POST /api/admin/riders
 * @access  Admin
 */
const createRider = asyncHandler(async (req, res, next) => {
  const { phone } = req.body;

  const existing = await Rider.findOne({ phone });
  if (existing) {
    return next(new ApiError(409, `A rider with phone '${phone}' already exists`));
  }

  const rider = await Rider.create(req.body);

  return res.status(201).json({
    success: true,
    message: 'Rider added successfully',
    data: rider,
  });
});

/**
 * @desc    List all delivery riders (supports ?city=, ?status=)
 * @route   GET /api/admin/riders
 * @access  Admin
 */
const getRiders = asyncHandler(async (req, res) => {
  const { city, status } = req.validatedQuery || req.query;

  const filter = {};
  if (city) {
    const escaped = city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.city = new RegExp(`^${escaped}$`, 'i');
  }
  if (status) {
    filter.status = status;
  }

  const riders = await Rider.find(filter).sort({ createdAt: -1 });

  return res.status(200).json({
    success: true,
    count: riders.length,
    data: riders,
  });
});

/**
 * @desc    Update rider details or availability status
 * @route   PATCH /api/admin/riders/:id
 * @access  Admin
 */
const updateRider = asyncHandler(async (req, res, next) => {
  const rider = await Rider.findByIdAndUpdate(req.params.id, req.body, {
    returnDocument: 'after',
    runValidators: true,
  });

  if (!rider) {
    return next(new ApiError(404, 'Rider not found'));
  }

  return res.status(200).json({
    success: true,
    message: 'Rider updated successfully',
    data: rider,
  });
});

module.exports = { createRider, getRiders, updateRider };
