const ApiError = require('../utils/ApiError');

/**
 * Zod request validation middleware.
 * Validates `{ body, query, params }` and replaces req fields with parsed values.
 */
const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse({
    body: req.body,
    query: req.query,
    params: req.params,
  });

  if (!result.success) {
    const issues = result.error.issues || result.error.errors || [];
    const formattedErrors = issues.map((issue) => ({
      field: issue.path.join('.').replace(/^(body|query|params)\./, ''),
      message: issue.message,
    }));
    const summary = formattedErrors.map((e) => `${e.field}: ${e.message}`).join('; ');
    return next(new ApiError(400, summary || 'Validation failed', formattedErrors));
  }

  if (result.data.body !== undefined) req.body = result.data.body;
  if (result.data.query !== undefined) req.validatedQuery = result.data.query;
  if (result.data.params !== undefined) req.validatedParams = result.data.params;

  next();
};

module.exports = validate;
