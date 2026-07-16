import { describe, it, expect } from 'vitest'
import { assertContentAllowed, ClassificationBlockedError } from './classificationGate'

function blockedRule(fn: () => void): string {
  try {
    fn()
  } catch (err) {
    if (err instanceof ClassificationBlockedError) return err.ruleId
    throw err
  }
  throw new Error('expected ClassificationBlockedError to be thrown')
}

describe('classificationGate', () => {
  it('allows a benign story with no sensitive content', () => {
    expect(() =>
      assertContentAllowed({
        storyTitle: 'Login',
        acceptanceCriteria: 'User logs in with valid credentials and sees the dashboard'
      })
    ).not.toThrow()
  })

  it('blocks content containing an email address', () => {
    const ruleId = blockedRule(() =>
      assertContentAllowed({
        storyTitle: 'x',
        acceptanceCriteria: 'contact admin@example.com for access'
      })
    )
    expect(ruleId).toBe('EMAIL_ADDRESS')
  })

  it('blocks content containing an SSN', () => {
    const ruleId = blockedRule(() =>
      assertContentAllowed({
        storyTitle: 'x',
        acceptanceCriteria: 'SSN 078-05-1120 must be masked on the receipt'
      })
    )
    expect(ruleId).toBe('SSN')
  })

  it('blocks content containing a CONFIDENTIAL/RESTRICTED marker', () => {
    const ruleId = blockedRule(() =>
      assertContentAllowed({
        storyTitle: 'x',
        acceptanceCriteria: 'CONFIDENTIAL rollout plan details attached'
      })
    )
    expect(ruleId).toBe('CONFIDENTIALITY_MARKER')
  })

  it('blocks content containing a Luhn-valid credit card number', () => {
    const ruleId = blockedRule(() =>
      assertContentAllowed({
        storyTitle: 'x',
        acceptanceCriteria: 'Card 4111 1111 1111 1111 should be declined for insufficient funds'
      })
    )
    expect(ruleId).toBe('CREDIT_CARD_NUMBER')
  })

  it('does not false-positive on a random 16-digit number that fails Luhn', () => {
    expect(() =>
      assertContentAllowed({
        storyTitle: 'x',
        acceptanceCriteria: 'Order number 1234567812345678 should be visible in the confirmation screen'
      })
    ).not.toThrow()
  })

  it('checks all fields, not just acceptanceCriteria', () => {
    const ruleId = blockedRule(() =>
      assertContentAllowed({
        storyTitle: 'x',
        acceptanceCriteria: 'benign text',
        description: 'reach out to user@company.com'
      })
    )
    expect(ruleId).toBe('EMAIL_ADDRESS')
  })
})
