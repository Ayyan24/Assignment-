const crypto = require('crypto');

const hashOtp = (otp) => {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
};

/**
 * Generates a cryptographically secure 6-digit OTP and its SHA-256 hash.
 */
const generateDeliveryOtp = () => {
  const otp = String(crypto.randomInt(100000, 1000000));
  const expiryMinutes = Number(process.env.OTP_EXPIRY_MINUTES) || 1440;
  const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

  return {
    otp,
    codeHash: hashOtp(otp),
    expiresAt,
  };
};

const verifyOtpHash = (plainOtp, storedHash) => {
  if (!plainOtp || !storedHash) return false;
  const candidateHash = hashOtp(plainOtp);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

module.exports = { generateDeliveryOtp, hashOtp, verifyOtpHash };
