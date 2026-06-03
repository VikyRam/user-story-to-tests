import fetch from 'node-fetch'
import { GenerateResponse } from '../schemas'

interface GroqResponse {
  content: string
  model?: string
  promptTokens: number
  completionTokens: number
}

export class GroqClient {
  private apiKey: string
  private baseUrl: string
  private model: string

  constructor() {
    this.apiKey = process.env.groq_API_KEY || ''
      this.baseUrl = process.env.groq_API_BASE || 'https://api.groq.com/openai/v1'
      this.model = process.env.groq_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct'
      
      if (!this.apiKey) {
        console.warn('groq_API_KEY not found in environment variables')
      } else {
        console.log('Groq API key configured successfully')
        console.log(`Using model: ${this.model}`)
        console.log(`API endpoint: ${this.baseUrl}/chat/completions`)
      }
  }

  async generateTests(systemPrompt: string, userPrompt: string): Promise<GroqResponse> {
    const endpoint = `${this.baseUrl}/chat/completions`
    const requestBody = {
      model: this.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.2,
      max_tokens: 4096  // Ensure sufficient tokens for complete test case generation
    }

    console.log('🚀 Making Groq API call:')
    console.log(`📍 Endpoint: ${endpoint}`)
    console.log(`🤖 Model: ${this.model}`)
    console.log(`🔑 API Key: ${this.apiKey.substring(0, 10)}...${this.apiKey.substring(this.apiKey.length - 4)}`)
    console.log(`📝 Request body:`, JSON.stringify(requestBody, null, 2))

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestBody)
      })

      console.log(`📊 Response status: ${response.status} ${response.statusText}`)
      console.log(`📋 Response headers:`, Object.fromEntries(response.headers.entries()))

      if (!response.ok) {
        const errorText = await response.text()
        console.log(`❌ Error response body:`, errorText)
        throw new Error(`Groq API error: ${response.status} ${response.statusText} - ${errorText}`)
      }

      const data = await response.json() as any
      console.log(`✅ Success response:`, JSON.stringify(data, null, 2))
      
      const content = data.choices?.[0]?.message?.content

      if (!content) {
        throw new Error('No content received from Groq API')
      }

      // Extract JSON from markdown code blocks if present
      let jsonContent = content
      if (content.includes('```json') || content.includes('```')) {
        // Remove markdown code block wrapper (```json ... ```)
        jsonContent = content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim()
      }

      // Try to parse as JSON to validate
      let parsedContent: GenerateResponse
      try {
        parsedContent = JSON.parse(jsonContent)
      } catch (parseError) {
        // If JSON is incomplete, try to fix it by closing unterminated structures
        console.warn('⚠️ Failed to parse JSON, attempting recovery from incomplete response...')
        let recoveredJson = jsonContent
        
        // Approach 1: Remove trailing incomplete key-value pair
        // Find the last complete test case
        const casesMatch = recoveredJson.match(/\{\s*"id":\s*"TC-\d+"/g)
        if (casesMatch && casesMatch.length > 0) {
          console.log(`Found ${casesMatch.length} test cases in response`)
          
          // Find the position of the last complete test case
          let lastCompletePos = -1
          const casesArray = recoveredJson.match(/"cases":\s*\[/)
          if (casesArray) {
            const casesStart = recoveredJson.indexOf(casesArray[0]) + casesArray[0].length
            let braceCount = 0
            let inString = false
            let escapeNext = false
            
            for (let i = casesStart; i < recoveredJson.length; i++) {
              const char = recoveredJson[i]
              
              if (escapeNext) {
                escapeNext = false
                continue
              }
              
              if (char === '\\') {
                escapeNext = true
                continue
              }
              
              if (char === '"') {
                inString = !inString
                continue
              }
              
              if (!inString) {
                if (char === '{') braceCount++
                else if (char === '}') {
                  braceCount--
                  if (braceCount === 0) {
                    lastCompletePos = i
                  }
                }
              }
            }
            
            if (lastCompletePos > 0) {
              // Trim to last complete test case and add closing brackets
              recoveredJson = recoveredJson.substring(0, lastCompletePos + 1) + ']}' 
              console.log('✂️ Trimmed to last complete test case')
            }
          }
        }
        
        // Approach 2: If still not valid, try simple closing
        if (!recoveredJson.endsWith('}')) {
          // Count unclosed braces
          const openBraces = (recoveredJson.match(/{/g) || []).length
          const closeBraces = (recoveredJson.match(/}/g) || []).length
          const bracesDiff = openBraces - closeBraces
          
          for (let i = 0; i < bracesDiff; i++) {
            recoveredJson += '}'
          }
          
          // Count unclosed brackets
          const openBrackets = (recoveredJson.match(/\[/g) || []).length
          const closeBrackets = (recoveredJson.match(/]/g) || []).length
          const bracketsDiff = openBrackets - closeBrackets
          
          for (let i = 0; i < bracketsDiff; i++) {
            recoveredJson += ']'
          }
        }
        
        // Try parsing the recovered JSON
        try {
          console.log('🔧 Attempting to parse recovered JSON...')
          parsedContent = JSON.parse(recoveredJson)
          console.log('✅ Successfully recovered and parsed JSON with', parsedContent.cases?.length || 0, 'test cases')
        } catch (recoveryError) {
          console.error('❌ Recovery failed, cannot parse JSON:', recoveryError)
          console.error('Last 500 chars of recovered JSON:', recoveredJson.substring(recoveredJson.length - 500))
          throw new Error(`Invalid JSON response from Groq API after recovery attempt: ${parseError}`)
        }
      }

      return {
        content: jsonContent,
        model: data.model,
        promptTokens: data.usage?.prompt_tokens || 0,
        completionTokens: data.usage?.completion_tokens || 0
      }
    } catch (error) {
      console.error('❌ Error calling Groq API:', error)
      throw error
    }
  }

}