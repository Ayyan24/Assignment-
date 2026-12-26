const { z } = require('zod');
const { SHIPMENT_STATUSES, COD_SETTLEMENT_STATUSES } = require('../models/Shipment');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const adminShipmentsQuerySchema = z.object({
  query: z.object({
    status: z.enum(SHIPMENT_STATUSES).optional(),
    codStatus: z.enum(COD_SETTLEMENT_STATUSES).optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

const updateStatusSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid shipment ID format'),
  }),
  body: z.object({
    status: z.enum(SHIPMENT_STATUSES),
    note: z.string().trim().min(2, 'Please provide a status update note').max(400),
    location: z.string().trim().max(100).optional().default(''),
  }),
});

const assignRiderSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid shipment ID format'),
  }),
  body: z.object({
    riderId: z.string().regex(objectIdRegex, 'Invalid rider ID format'),
    note: z.string().trim().max(300).optional(),
  }),
});

const verifyOtpSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid shipment ID format'),
  }),
  body: z.object({
    otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code'),
    note: z.string().trim().max(300).optional(),
    location: z.string().trim().max(100).optional().default(''),
  }),
});

const settleCodSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid shipment ID format'),
  }),
  body: z.object({
    settlementReference: z
      .string()
      .trim()
      .min(3, 'Settlement reference must be at least 3 characters')
      .max(100),
    note: z.string().trim().max(300).optional(),
  }),
});

const codPendingQuerySchema = z.object({
  query: z.object({
    status: z.enum(['Pending Collection', 'Collected', 'Settled']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

module.exports = {
  adminShipmentsQuerySchema,
  updateStatusSchema,
  assignRiderSchema,
  verifyOtpSchema,
  settleCodSchema,
  codPendingQuerySchema,
};
