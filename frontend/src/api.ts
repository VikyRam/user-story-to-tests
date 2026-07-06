import { GenerateRequest, GenerateResponse, JiraProject, JiraUserStory } from './types'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api'

/**
 * Normalize Jira URL (ensure protocol and no trailing slash)
 */
function normalizeJiraUrl(url: string): string {
  if (!url) return ''
  let normalized = url.trim()
  
  // Add https:// if no protocol
  if (!normalized.match(/^https?:\/\//)) {
    normalized = `https://${normalized}`
  }
  
  // Remove trailing slash
  normalized = normalized.replace(/\/$/, '')
  
  return normalized
}

/**
 * Test Jira credentials
 */
export async function testJiraCredentials(credentials: any): Promise<{ success: boolean; error?: string; projectCount: number; message: string }> {
  try {
    // Validate inputs
    if (!credentials.jiraUrl || !credentials.jiraEmail || !credentials.jiraApiToken) {
      return {
        success: false,
        error: 'Missing required fields: jiraUrl, jiraEmail, jiraApiToken',
        projectCount: 0,
        message: 'Incomplete credentials'
      }
    }

    // Normalize URL
    const normalizedCredentials = {
      ...credentials,
      jiraUrl: normalizeJiraUrl(credentials.jiraUrl)
    }

    console.log('[API] Testing credentials for:', normalizedCredentials.jiraUrl)

    const response = await fetch(`${API_BASE_URL}/jira/test-credentials`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(normalizedCredentials),
    })

    let data
    try {
      data = await response.json()
    } catch (parseError) {
      console.error('[API] Failed to parse response:', response.status, response.statusText)
      return {
        success: false,
        error: `Server error: ${response.status} ${response.statusText}`,
        projectCount: 0,
        message: 'Failed to test credentials'
      }
    }

    if (!response.ok) {
      console.error('[API] Test failed:', data)
      return {
        success: false,
        error: data.error || `HTTP error ${response.status}`,
        projectCount: 0,
        message: data.message || 'Credential test failed'
      }
    }

    console.log('[API] Test succeeded:', data)
    return data
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    console.error('[API] Error testing Jira credentials:', errorMessage)
    return {
      success: false,
      error: errorMessage.includes('Failed to fetch') 
        ? 'Network error: Cannot reach server. Check your connection and API base URL.'
        : errorMessage,
      projectCount: 0,
      message: 'Credential test failed'
    }
  }
}

/**
 * Fetch all Jira projects with optional custom credentials
 */
export async function fetchJiraProjectsWithCredentials(credentials: any): Promise<JiraProject[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/jira/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(credentials),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
    }

    const data = await response.json()
    return data.data || []
  } catch (error) {
    console.error('Error fetching Jira projects with custom credentials:', error)
    throw error instanceof Error ? error : new Error('Failed to fetch Jira projects')
  }
}

/**
 * Fetch all Jira projects
 */
export async function fetchJiraProjects(): Promise<JiraProject[]> {
  try {
    const response = await fetch(`${API_BASE_URL}/jira/projects`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
    }

    const data = await response.json()
    return data.data || []
  } catch (error) {
    console.error('Error fetching Jira projects:', error)
    throw error instanceof Error ? error : new Error('Failed to fetch Jira projects')
  }
}

/**
 * Fetch user stories for a specific Jira project with optional custom credentials
 */
export async function fetchJiraStoriesWithCredentials(projectKey: string, credentials: any): Promise<JiraUserStory[]> {
  try {
    if (!projectKey || projectKey.trim() === '') {
      throw new Error('Project key is required')
    }

    const response = await fetch(`${API_BASE_URL}/jira/projects/${projectKey}/stories`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(credentials),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
    }

    const data = await response.json()
    return data.data || []
  } catch (error) {
    console.error('Error fetching Jira stories with custom credentials:', error)
    throw error instanceof Error ? error : new Error('Failed to fetch Jira stories')
  }
}

/**
 * Fetch user stories for a specific Jira project
 */
export async function fetchJiraStories(projectKey: string): Promise<JiraUserStory[]> {
  try {
    if (!projectKey || projectKey.trim() === '') {
      throw new Error('Project key is required')
    }

    const response = await fetch(`${API_BASE_URL}/jira/projects/${projectKey}/stories`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
    }

    const data = await response.json()
    return data.data || []
  } catch (error) {
    console.error('Error fetching Jira stories:', error)
    throw error instanceof Error ? error : new Error('Failed to fetch Jira stories')
  }
}

/**
 * Generate test cases from a user story
 */
export async function generateTests(request: GenerateRequest): Promise<GenerateResponse> {
  try {
    const response = await fetch(`${API_BASE_URL}/generate-tests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
    }

    const data: GenerateResponse = await response.json()
    return data
  } catch (error) {
    console.error('Error generating tests:', error)
    throw error instanceof Error ? error : new Error('Unknown error occurred')
  }
}

/**
 * Check Jira connection health
 */
export async function checkJiraHealth(): Promise<{ isHealthy: boolean; message: string; details?: any }> {
  try {
    const response = await fetch(`${API_BASE_URL}/jira/health`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    })

    const data = await response.json()
    
    if (response.ok) {
      return {
        isHealthy: true,
        message: 'Jira connection is working',
        details: data
      }
    } else {
      return {
        isHealthy: false,
        message: data.error || 'Jira connection failed',
        details: data
      }
    }
  } catch (error) {
    console.error('Error checking Jira health:', error)
    return {
      isHealthy: false,
      message: error instanceof Error ? error.message : 'Failed to check Jira connection'
    }
  }
}

/**
 * Fetch a specific Jira board by ID
 */
export async function fetchJiraBoard(boardId: string): Promise<JiraProject> {
  try {
    if (!boardId || boardId.trim() === '') {
      throw new Error('Board ID is required')
    }

    const response = await fetch(`${API_BASE_URL}/jira/board/${boardId}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
    }

    const data = await response.json()
    return data.data
  } catch (error) {
    console.error('Error fetching Jira board:', error)
    throw error instanceof Error ? error : new Error('Failed to fetch Jira board')
  }
}

export interface PromptTemplateState {
  template: string
  isDefault: boolean
  updatedAt: string | null
  warning?: string
}

/**
 * Fetch the current AI prompt template (the "ICEPOT template") - custom if
 * one has been saved, otherwise the built-in default.
 */
export async function fetchPromptTemplate(): Promise<PromptTemplateState> {
  const response = await fetch(`${API_BASE_URL}/prompt-template`)
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
    throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
  }
  const data = await response.json()
  return { template: data.template, isDefault: data.isDefault, updatedAt: data.updatedAt }
}

/**
 * Save a new prompt template. This is shared across every user of the app -
 * there's no per-user auth yet, so this overwrites what everyone gets.
 */
export async function savePromptTemplate(template: string): Promise<PromptTemplateState> {
  const response = await fetch(`${API_BASE_URL}/prompt-template`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ template }),
  })
  const data = await response.json()
  if (!response.ok) {
    throw new Error(data.error || `HTTP error! status: ${response.status}`)
  }
  return { template: data.template, isDefault: data.isDefault, updatedAt: data.updatedAt, warning: data.warning }
}

/**
 * Reset the prompt template to the built-in default.
 */
export async function resetPromptTemplate(): Promise<PromptTemplateState> {
  const response = await fetch(`${API_BASE_URL}/prompt-template/reset`, { method: 'POST' })
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
    throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
  }
  const data = await response.json()
  return { template: data.template, isDefault: data.isDefault, updatedAt: data.updatedAt }
}

export interface PromptTemplateAuditEntry {
  timestamp: string
  action: 'save' | 'reset'
  ip: string
  previousTemplate: string
  newTemplate: string
  safetyWarningTriggered: boolean
}

/**
 * Fetch the audit trail of who changed the shared prompt template, when,
 * and what changed. There's no per-user auth yet, so entries are attributed
 * by IP rather than a real identity.
 */
export async function fetchPromptTemplateAudit(): Promise<PromptTemplateAuditEntry[]> {
  const response = await fetch(`${API_BASE_URL}/prompt-template/audit`)
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Unknown error' }))
    throw new Error(errorData.error || `HTTP error! status: ${response.status}`)
  }
  const data = await response.json()
  return data.entries
}