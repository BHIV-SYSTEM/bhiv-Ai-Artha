export default {
  rateLimit: {
    auth: {
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
      max: 5
    },
    api: {
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
      // 0 disables the limiter upstream; keep the same safe default here.
      max: parseInt(process.env.RATE_LIMIT_MAX) || 10000
    }
  },
};
