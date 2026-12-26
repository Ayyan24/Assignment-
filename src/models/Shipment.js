const mongoose = require('mongoose');

const SHIPMENT_STATUSES = [
  'Pending',
  'Picked Up',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

const DELIVERY_TYPES = ['Standard', 'Express'];

const COD_SETTLEMENT_STATUSES = [
  'N/A',
  'Pending Collection',
  'Collected',
  'Settled',
];

const contactSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Contact name is required'], trim: true },
    phone: { type: String, required: [true, 'Contact phone is required'], trim: true },
    city: { type: String, required: [true, 'City is required'], trim: true },
    address: { type: String, required: [true, 'Address is required'], trim: true },
  },
  { _id: false }
);

const historyEntrySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: SHIPMENT_STATUSES,
      required: true,
    },
    note: {
      type: String,
      required: true,
      trim: true,
    },
    location: {
      type: String,
      trim: true,
      default: '',
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const pricingBreakdownSchema = new mongoose.Schema(
  {
    currency: { type: String, default: 'PKR' },
    baseFee: { type: Number, required: true },
    billedWeightKg: { type: Number, required: true },
    weightCharge: { type: Number, required: true },
    isIntercity: { type: Boolean, default: false },
    intercityFee: { type: Number, default: 0 },
    deliveryType: { type: String, enum: DELIVERY_TYPES, required: true },
    deliveryMultiplier: { type: Number, required: true },
    shippingSubtotal: { type: Number, required: true },
    codFee: { type: Number, default: 0 },
    totalPrice: { type: Number, required: true },
  },
  { _id: false }
);

const codSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    amount: { type: Number, default: 0, min: 0 },
    fee: { type: Number, default: 0, min: 0 },
    settlementStatus: {
      type: String,
      enum: COD_SETTLEMENT_STATUSES,
      default: 'N/A',
    },
    collectedAt: { type: Date, default: null },
    settledAt: { type: Date, default: null },
    settlementReference: { type: String, trim: true, default: null },
  },
  { _id: false }
);

const deliveryOtpSchema = new mongoose.Schema(
  {
    codeHash: { type: String, select: false, default: null },
    expiresAt: { type: Date, default: null },
    verified: { type: Boolean, default: false },
    verifiedAt: { type: Date, default: null },
    attempts: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const shipmentSchema = new mongoose.Schema(
  {
    trackingId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Shipment owner is required'],
      index: true,
    },
    sender: {
      type: contactSchema,
      required: true,
    },
    receiver: {
      type: contactSchema,
      required: true,
    },
    packageDetails: {
      category: {
        type: String,
        required: [true, 'Package category is required'],
        trim: true,
      },
      weightKg: {
        type: Number,
        required: [true, 'Package weight (kg) is required'],
        min: [0.1, 'Weight must be at least 0.1 kg'],
        max: [500, 'Weight cannot exceed 500 kg'],
      },
      deliveryType: {
        type: String,
        enum: {
          values: DELIVERY_TYPES,
          message: 'deliveryType must be Standard or Express',
        },
        required: [true, 'Delivery type is required'],
      },
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    pricingBreakdown: {
      type: pricingBreakdownSchema,
      required: true,
    },
    estimatedDelivery: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: SHIPMENT_STATUSES,
        message: 'Invalid shipment status',
      },
      default: 'Pending',
      index: true,
    },
    assignedRider: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Rider',
      default: null,
      index: true,
    },
    cod: {
      type: codSchema,
      default: () => ({ enabled: false, amount: 0, fee: 0, settlementStatus: 'N/A' }),
    },
    deliveryOtp: {
      type: deliveryOtpSchema,
      default: () => ({ codeHash: null, expiresAt: null, verified: false, verifiedAt: null, attempts: 0 }),
    },
    history: {
      type: [historyEntrySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

shipmentSchema.index({ createdAt: -1 });
shipmentSchema.index({ 'cod.enabled': 1, 'cod.settlementStatus': 1 });

const Shipment = mongoose.model('Shipment', shipmentSchema);

module.exports = Shipment;
module.exports.SHIPMENT_STATUSES = SHIPMENT_STATUSES;
module.exports.DELIVERY_TYPES = DELIVERY_TYPES;
module.exports.COD_SETTLEMENT_STATUSES = COD_SETTLEMENT_STATUSES;
