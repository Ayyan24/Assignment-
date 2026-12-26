const { z } = require('zod');

const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().toLowerCase().regex(/^\S+@\S+\.\S+$/, 'Please provide a valid email'),
    password: z.string().min(6, 'Password must be at least 6 characters').max(128),
    phone: z.string().trim().min(7, 'Phone number must be at least 7 characters').max(25),
    // Explicitly ignore any client-supplied role (always registered as "customer")
  }),
});

const loginSchema = z.object({
  body: z.object({
    email: z.string().trim().toLowerCase().regex(/^\S+@\S+\.\S+$/, 'Please provide a valid email'),
    password: z.string().min(1, 'Password is required'),
  }),
});

module.exports = { registerSchema, loginSchema };
