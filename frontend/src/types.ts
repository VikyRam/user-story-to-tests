// Jira Types
export interface JiraProject {
  key: string
  id: string
  name: string
  projectTypeKey: string
}

export interface JiraUserStory {
  key: string
  id: string
  fields: {
    summary: string
    description?: string | null
    status: {
      name: string
    }
    reporter?: string
    assignee?: string
    issuetype?: string
    priority?: string
    created?: string
    updated?: string
    labels?: string[]
    acceptanceCriteria?: string
    customfield_10056?: string
    customfield_10016?: string
  }
}

// Test Generation Types
export interface GenerateRequest {
  storyTitle: string
  acceptanceCriteria: string
  description?: string
  additionalInfo?: string
  jiraKey?: string // Optional: Jira story key if generated from Jira
}

export interface TestCase {
  id: string
  title: string
  priority: string
  steps: string[]
  testData?: string
  expectedResult: string
  category: string
}

export interface GenerateResponse {
  cases: TestCase[]
  model?: string
  promptTokens: number
  completionTokens: number
}