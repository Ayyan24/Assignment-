const { z } = require('zod');
const { DELIVERY_TYPES, SHIPMENT_STATUSES } = require('../models/Shipment');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  phone: z.string().trim().min(7, 'Phone must be at least 7 characters').max(25),
  city: z.string().trim().min(2, 'City must be at least 2 characters').max(60),
  address: z.string().trim().min(5, 'Address must be at least 5 characters').max(250),
});

const codInputSchema = z
  .object({
    enabled: z.boolean().default(false),
    amount: z.coerce.number().min(0, 'COD amount cannot be negative').max(500000).default(0),
  })
  .superRefine((val, ctx) => {
    if (val.enabled && val.amount <= 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'COD amount must be greater than 0 when COD is enabled',
      });
    }
  });

const createShipmentSchema = z.object({
  body: z.object({
    sender: contactSchema,
    receiver: contactSchema,
    packageDetails: z.object({
      category: z.string().trim().min(2, 'Category is required').max(60),
      weightKg: z.coerce
        .number()
        .min(0.1, 'Weight must be at least 0.1 kg')
        .max(500, 'Weight cannot exceed 500 kg'),
      deliveryType: z.enum(DELIVERY_TYPES),
    }),
    cod: codInputSchema.optional(),
    note: z.string().trim().max(300).optional(),
    // Client-submitted price/status/trackingId are intentionally stripped by Zod
  }),
});

const quoteShipmentSchema = z.object({
  body: z.object({
    weightKg: z.coerce
      .number()
      .min(0.1, 'Weight must be at least 0.1 kg')
      .max(500, 'Weight cannot exceed 500 kg'),
    deliveryType: z.enum(DELIVERY_TYPES).default('Standard'),
    senderCity: z.string().trim().min(2).max(60).optional().default(''),
    receiverCity: z.string().trim().min(2).max(60).optional().default(''),
    codEnabled: z.boolean().optional().default(false),
    codAmount: z.coerce.number().min(0).max(500000).optional().default(0),
  }),
});

const myShipmentsQuerySchema = z.object({
  query: z.object({
    status: z.enum(SHIPMENT_STATUSES).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
});

const trackShipmentParamsSchema = z.object({
  params: z.object({
    trackingId: z
      .string()
      .trim()
      .min(4, 'Invalid tracking ID')
      .max(30, 'Invalid tracking ID')
      .transform((val) => val.toUpperCase()),
  }),
});

const shipmentIdParamsSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid shipment ID format'),
  }),
});

const cancelShipmentSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid shipment ID format'),
  }),
  body: z
    .object({
      reason: z.string().trim().max(300).optional(),
    })
    .optional(),
});

module.exports = {
  createShipmentSchema,
  quoteShipmentSchema,
  myShipmentsQuerySchema,
  trackShipmentParamsSchema,
  shipmentIdParamsSchema,
  cancelShipmentSchema,
};
