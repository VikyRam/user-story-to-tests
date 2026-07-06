/**
 * Per-IP rate limiting. No end-user auth exists yet (see the SSO stage in
 * the security remediation plan), so IP is the only identity available -
 * these limits move to per-user once auth lands.
 */
import rateLimit from 'express-rate-limit'

const MINUTE = 60 * 1000

function envInt(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const parsed = parseInt(raw, 10)
  return Number.isNaN(parsed) ? fallback : parsed
}

// generate-tests fans out to a paid LLM call - keep the ceiling low.
export const generateRateLimiter = rateLimit({
  windowMs: envInt('GENERATE_RATE_WINDOW_MS', 60 * MINUTE),
  limit: envInt('GENERATE_RATE_LIMIT', 30),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many test generation requests. Please try again later.' }
})

// Jira routes include the custom-credential endpoints (test-credentials,
// custom projects/stories) - also blunts SSRF-adjacent scanning at volume.
export const jiraRateLimiter = rateLimit({
  windowMs: envInt('JIRA_RATE_WINDOW_MS', 15 * MINUTE),
  limit: envInt('JIRA_RATE_LIMIT', 100),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many Jira requests. Please try again later.' }
})
