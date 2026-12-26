const express = require('express');
const {
  getQuote,
  trackShipment,
  createShipment,
  getMyShipments,
  getShipmentById,
  cancelShipment,
} = require('../controllers/shipmentController');
const { protect } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const {
  createShipmentSchema,
  quoteShipmentSchema,
  myShipmentsQuerySchema,
  trackShipmentParamsSchema,
  shipmentIdParamsSchema,
  cancelShipmentSchema,
} = require('../validators/shipmentValidator');

const router = express.Router();

// Public routes (must be registered before /:id)
router.get('/track/:trackingId', validate(trackShipmentParamsSchema), trackShipment);
router.post('/quote', validate(quoteShipmentSchema), getQuote);

// Private customer/authenticated routes
router.post('/', protect, validate(createShipmentSchema), createShipment);
router.get('/my-shipments', protect, validate(myShipmentsQuerySchema), getMyShipments);
router.get('/:id', protect, validate(shipmentIdParamsSchema), getShipmentById);
router.patch('/:id/cancel', protect, validate(cancelShipmentSchema), cancelShipment);

module.exports = router;
