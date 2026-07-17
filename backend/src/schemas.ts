import { z } from 'zod'

export const GenerateRequestSchema = z.object({
  storyTitle: z.string().min(1, 'Story title is required').max(500),
  acceptanceCriteria: z.string().min(1, 'Acceptance criteria is required').max(10000),
  description: z.string().max(10000).optional(),
  additionalInfo: z.string().max(5000).optional()
})

export const PromptTemplateSchema = z.object({
  template: z.string().min(1, 'Template cannot be empty').max(8000, 'Template is too long (max 8000 characters)')
})

// Output is schema-validated (not just parsed as arbitrary JSON) so that
// content injected into the prompt can, at most, influence the *values* the
// model returns - it can't smuggle extra fields, an out-of-range priority,
// or an oversized payload back out through /api/generate-tests.
export const TestCaseSchema = z.object({
  id: z.string().max(20),
  title: z.string().max(300),
  priority: z.enum(['High', 'Medium', 'Low']),
  steps: z.array(z.string().max(500)).max(30),
  testData: z.string().max(1000).nullable().optional(),
  expectedResult: z.string().max(1000),
  category: z.enum(['Positive', 'Negative', 'Edge'])
})

export const GenerateResponseSchema = z.object({
  cases: z.array(TestCaseSchema).max(50),
  model: z.string().optional(),
  promptTokens: z.number().optional(),
  completionTokens: z.number().optional()
})

// Type exports
export type GenerateRequest = z.infer<typeof GenerateRequestSchema>
export type TestCase = z.infer<typeof TestCaseSchema>
export type GenerateResponse = z.infer<typeof GenerateResponseSchema>