import { GenerateRequest } from './schemas'

export const SYSTEM_PROMPT = `You are a QA engineer creating test cases from user stories. Return ONLY a JSON object with this schema:

{
  "cases": [
    {
      "id": "TC-001",
      "title": "string",
      "priority": "High|Medium|Low",
      "steps": ["action1", "action2"],
      "testData": "optional",
      "expectedResult": "string",
      "category": "Positive|Negative|Edge"
    }
  ]
}

Requirements:
- Generate 10-15 test cases max (5 positive, 3 negative, 2-3 edge)
- Use concise, actionable steps
- Categories: Positive (works correctly), Negative (error handling), Edge (boundary cases)
- Each test case must be traceable to the acceptance criteria
- Return ONLY JSON, no other text
- If response gets cut off, make sure the last test case is complete before closing the JSON`

export function buildPrompt(request: GenerateRequest): string {
  const { storyTitle, acceptanceCriteria, description, additionalInfo } = request

  return `Generate test cases for this user story:

Title: ${storyTitle}
Acceptance Criteria: ${acceptanceCriteria}${description ? `\nDescription: ${description}` : ''}${additionalInfo ? `\nInfo: ${additionalInfo}` : ''}

Include: 5 positive, 3 negative, 2-3 edge cases. Return ONLY JSON.`
}