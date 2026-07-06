import crypto from 'crypto'
import express from 'express'
import { GroqClient } from '../llm/groqClient'
import { GenerateRequestSchema, GenerateResponseSchema, GenerateResponse } from '../schemas'
import { buildPrompt } from '../prompt'
import { getActiveSystemPrompt } from '../promptTemplateStore'
import { assertContentAllowed, ClassificationBlockedError } from '../security/classificationGate'

export const generateRouter = express.Router()

generateRouter.post('/', async (req: express.Request, res: express.Response): Promise<void> => {
  const requestId = crypto.randomUUID()
  try {
    // Validate request body
    const validationResult = GenerateRequestSchema.safeParse(req.body)

    if (!validationResult.success) {
      res.status(400).json({
        error: `Validation error: ${validationResult.error.message}`
      })
      return
    }

    const request = validationResult.data

    try {
      assertContentAllowed({
        storyTitle: request.storyTitle,
        acceptanceCriteria: request.acceptanceCriteria,
        description: request.description,
        additionalInfo: request.additionalInfo
      })
    } catch (err) {
      if (err instanceof ClassificationBlockedError) {
        console.warn(`[CLASSIFICATION GATE] requestId=${requestId} blocked rule=${err.ruleId}`)
        res.status(422).json({
          error: err.message,
          requestId
        })
        return
      }
      throw err
    }

    // Build prompts
    const userPrompt = buildPrompt(request)

    // Create GroqClient instance here to ensure env vars are loaded
    const groqClient = new GroqClient()

    // Generate tests using Groq
    try {
      const groqResponse = await groqClient.generateTests(getActiveSystemPrompt(), userPrompt)
      
      // Parse the JSON content
      let parsedResponse: GenerateResponse
      try {
        parsedResponse = JSON.parse(groqResponse.content)
        console.log('✅ JSON parsed successfully. Keys:', Object.keys(parsedResponse))
        console.log('✅ Number of cases:', parsedResponse.cases?.length)
      } catch (parseError) {
        res.status(502).json({
          error: 'LLM returned invalid JSON format'
        })
        return
      }

      // Validate the response schema
      const responseValidation = GenerateResponseSchema.safeParse(parsedResponse)
      if (!responseValidation.success) {
        console.error('Schema validation error:', JSON.stringify(responseValidation.error.errors, null, 2))
        console.error('Parsed response:', JSON.stringify(parsedResponse, null, 2).substring(0, 1000))
        res.status(502).json({
          error: 'LLM response does not match expected schema',
          details: responseValidation.error.errors
        })
        return
      }

      // Add token usage info if available
      const finalResponse = {
        ...responseValidation.data,
        model: groqResponse.model,
        promptTokens: groqResponse.promptTokens,
        completionTokens: groqResponse.completionTokens
      }

      res.json(finalResponse)
    } catch (llmError) {
      console.error('LLM error:', llmError)
      res.status(502).json({
        error: 'Failed to generate tests from LLM service'
      })
      return
    }
  } catch (error) {
    console.error('Error in generate route:', error)
    res.status(500).json({
      error: 'Internal server error'
    })
  }
})