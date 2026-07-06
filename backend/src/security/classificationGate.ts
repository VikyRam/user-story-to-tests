/**
 * Classification gate for outbound LLM calls.
 *
 * Jira content (acceptance criteria, description, etc.) leaves the app's
 * network boundary on every /api/generate-tests request - it's sent to
 * Groq's public API. This gate is the enforcement point that stops the most
 * obviously sensitive content from being forwarded, before buildPrompt() /
 * the Groq client ever sees it.
 *
 * Scope and limits (be honest about what this is): these are regex/heuristic
 * checks for a handful of common sensitive-data shapes. They will not catch
 * everything a real DLP policy would - there is no substitute for an actual
 * data classification policy from the org, and for confirming Groq's (or
 * whichever provider ends up canonical) data retention/training terms for
 * this traffic. This gate is a floor, not a complete control.
 */

export class ClassificationBlockedError extends Error {
  constructor(public readonly ruleId: string, message: string) {
    super(message)
    this.name = 'ClassificationBlockedError'
  }
}

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
const SSN_PATTERN = /\b\d{3}-\d{2}-\d{4}\b/
const CONFIDENTIALITY_MARKER_PATTERN = /\b(CONFIDENTIAL|RESTRICTED)\b/i
// Candidate card numbers: 13-19 digits, optionally grouped with spaces/dashes.
const CARD_CANDIDATE_PATTERN = /\b(?:\d[ -]?){12,18}\d\b/g

function luhnCheck(digits: string): boolean {
  let sum = 0
  let shouldDouble = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = digits.charCodeAt(i) - 48
    if (shouldDouble) {
      digit *= 2
      if (digit > 9) digit -= 9
    }
    sum += digit
    shouldDouble = !shouldDouble
  }
  return sum % 10 === 0
}

function containsCreditCardNumber(text: string): boolean {
  const candidates = text.match(CARD_CANDIDATE_PATTERN)
  if (!candidates) return false
  return candidates.some((candidate) => {
    const digits = candidate.replace(/[ -]/g, '')
    return digits.length >= 13 && digits.length <= 19 && luhnCheck(digits)
  })
}

interface Detector {
  ruleId: string
  message: string
  test: (text: string) => boolean
}

const DETECTORS: Detector[] = [
  {
    ruleId: 'EMAIL_ADDRESS',
    message: 'Content appears to contain an email address',
    test: (text) => EMAIL_PATTERN.test(text)
  },
  {
    ruleId: 'CREDIT_CARD_NUMBER',
    message: 'Content appears to contain a credit card number',
    test: containsCreditCardNumber
  },
  {
    ruleId: 'SSN',
    message: 'Content appears to contain a US Social Security Number',
    test: (text) => SSN_PATTERN.test(text)
  },
  {
    ruleId: 'CONFIDENTIALITY_MARKER',
    message: 'Content is marked CONFIDENTIAL or RESTRICTED',
    test: (text) => CONFIDENTIALITY_MARKER_PATTERN.test(text)
  }
]

function isGateEnabled(): boolean {
  return process.env.CLASSIFICATION_GATE_ENABLED !== 'false'
}

/**
 * Throws ClassificationBlockedError if any field trips a detector. Field
 * values themselves are never included in the thrown error or logged by
 * this function - only the rule id and field name - so the sensitive
 * content isn't re-leaked into logs/error responses by the control meant to
 * stop it from leaving the app.
 */
export function assertContentAllowed(fields: Record<string, string | undefined | null>): void {
  if (!isGateEnabled()) return

  for (const [fieldName, value] of Object.entries(fields)) {
    if (!value) continue
    for (const detector of DETECTORS) {
      if (detector.test(value)) {
        throw new ClassificationBlockedError(
          detector.ruleId,
          `Request blocked by classification gate: ${detector.message} (field: ${fieldName}). ` +
            `Remove sensitive data from Jira content before generating tests, or contact your admin ` +
            `if this was flagged in error.`
        )
      }
    }
  }
}
