const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const createRiderSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Rider name must be at least 2 characters').max(80),
    phone: z.string().trim().min(7, 'Phone must be at least 7 characters').max(25),
    vehicleType: z.enum(['Bike', 'Van', 'Truck']).default('Bike'),
    vehicleNumber: z.string().trim().min(3, 'Vehicle number is required').max(25).transform((v) => v.toUpperCase()),
    city: z.string().trim().min(2, 'City is required').max(60),
    status: z.enum(['Available', 'On Delivery', 'Inactive']).optional().default('Available'),
  }),
});

const updateRiderSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid rider ID format'),
  }),
  body: z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      phone: z.string().trim().min(7).max(25).optional(),
      vehicleType: z.enum(['Bike', 'Van', 'Truck']).optional(),
      vehicleNumber: z.string().trim().min(3).max(25).transform((v) => v.toUpperCase()).optional(),
      city: z.string().trim().min(2).max(60).optional(),
      status: z.enum(['Available', 'On Delivery', 'Inactive']).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

const listRidersQuerySchema = z.object({
  query: z.object({
    city: z.string().trim().max(60).optional(),
    status: z.enum(['Available', 'On Delivery', 'Inactive']).optional(),
  }),
});

module.exports = {
  createRiderSchema,
  updateRiderSchema,
  listRidersQuerySchema,
};
