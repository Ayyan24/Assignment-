const express = require('express');
const {
  getStats,
  getAllShipments,
  updateShipmentStatus,
  deleteShipment,
  assignRider,
  generateShipmentOtp,
  verifyShipmentOtp,
  getCodLedger,
  settleCod,
} = require('../controllers/adminController');
const { createRider, getRiders, updateRider } = require('../controllers/riderController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const {
  adminShipmentsQuerySchema,
  updateStatusSchema,
  assignRiderSchema,
  verifyOtpSchema,
  settleCodSchema,
  codPendingQuerySchema,
} = require('../validators/adminValidator');
const {
  createRiderSchema,
  updateRiderSchema,
  listRidersQuerySchema,
} = require('../validators/riderValidator');
const { shipmentIdParamsSchema } = require('../validators/shipmentValidator');

const router = express.Router();

// All admin routes require authentication + admin role
router.use(protect, authorize('admin'));

// Dashboard analytics (MongoDB Aggregation)
router.get('/stats', getStats);

// Shipment management
router.get('/shipments', validate(adminShipmentsQuerySchema), getAllShipments);
router.patch('/shipments/:id/status', validate(updateStatusSchema), updateShipmentStatus);
router.delete('/shipments/:id', validate(shipmentIdParamsSchema), deleteShipment);

// Unique Feature 1: Rider Assignment & Fleet Management
router.post('/riders', validate(createRiderSchema), createRider);
router.get('/riders', validate(listRidersQuerySchema), getRiders);
router.patch('/riders/:id', validate(updateRiderSchema), updateRider);
router.patch('/shipments/:id/assign-rider', validate(assignRiderSchema), assignRider);

// Unique Feature 2: OTP Proof-of-Delivery Verification
router.post('/shipments/:id/generate-otp', validate(shipmentIdParamsSchema), generateShipmentOtp);
router.post('/shipments/:id/verify-otp', validate(verifyOtpSchema), verifyShipmentOtp);

// Unique Feature 3: COD Tracking & Merchant Settlement Ledger
router.get('/cod/pending', validate(codPendingQuerySchema), getCodLedger);
router.patch('/shipments/:id/cod-settle', validate(settleCodSchema), settleCod);

module.exports = router;
