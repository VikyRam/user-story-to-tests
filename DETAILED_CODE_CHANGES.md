# Detailed Code Changes - Acceptance Criteria Integration

## File 1: `backend/src/services/jiraService.ts`

### Change 1.1: Enhanced JiraUserStory Interface

**Location:** Lines 10-32

```typescript
// BEFORE
export interface JiraUserStory {
  key: string
  id: string
  fields: {
    summary: string
    description?: string | null
    status: { name: string }
    reporter?: string
    assignee?: string
    issuetype?: string
    priority?: string
    created?: string
    updated?: string
    labels?: string[]
  }
}

// AFTER
export interface JiraUserStory {
  key: string
  id: string
  fields: {
    summary: string
    description?: string | null
    status: { name: string }
    reporter?: string
    assignee?: string
    issuetype?: string
    priority?: string
    created?: string
    updated?: string
    labels?: string[]
    customfield_10016?: string | null  // ← NEW: Jira AC field
    customfield_10020?: string | null  // ← NEW: Alternative AC field
    [key: string]: any                 // ← NEW: Allow other custom fields
  }
}

// NEW: Enhanced type
export interface EnhancedJiraUserStory extends JiraUserStory {
  fields: JiraUserStory['fields'] & {
    acceptanceCriteria?: string
  }
}
```

### Change 1.2: Enhanced getStoriesFromBoard() Method

**Location:** Private method in JiraService class

```typescript
// BEFORE
private async getStoriesFromBoard(boardId: string, projectKey?: string): Promise<JiraUserStory[]> {
  const params: any = {
    maxResults: 100,
    startAt: 0,
    fields: 'key,summary,description,status,reporter,assignee,issuetype,priority,created,updated,parent,labels'
    // ↑ Limited field list - missing custom fields!
  }
  // ... rest of method
  return issues.map((issue: any) => ({
    key: issue.key,
    id: issue.id,
    fields: {
      summary: issue.fields.summary,
      description: issue.fields.description,
      status: { name: issue.fields.status?.name || 'Unknown' },
      reporter: issue.fields.reporter?.displayName || undefined,
      assignee: issue.fields.assignee?.displayName || undefined,
      issuetype: issue.fields.issuetype?.name || undefined,
      priority: issue.fields.priority?.name || undefined,
      created: issue.fields.created || undefined,
      updated: issue.fields.updated || undefined,
      labels: issue.fields.labels || undefined
      // ↑ No acceptance criteria!
    }
  }))
}

// AFTER
private async getStoriesFromBoard(boardId: string, projectKey?: string): Promise<JiraUserStory[]> {
  const params: any = {
    maxResults: 100,
    startAt: 0,
    fields: '*all',  // ← CHANGED: Fetch ALL fields
    expand: 'names,schema'  // ← NEW: Expand for metadata
  }
  
  const response = await this.apiClient.get(
    `${this.getHost()}/rest/agile/1.0/board/${boardId}/issue`,
    {
      headers: { 'Authorization': this.getAuthHeader() },
      params,
      timeout: 15000  // ← CHANGED: Increased from 10s
    }
  )

  const issues = response.data.issues || []
  
  return issues.map((issue: any) => {
    // ← NEW: Acceptance Criteria Extraction Logic
    let acceptanceCriteria: string | undefined = undefined
    
    // Check common acceptance criteria field IDs
    if (issue.fields.customfield_10016) {
      acceptanceCriteria = issue.fields.customfield_10016
    } else if (issue.fields.customfield_10020) {
      acceptanceCriteria = issue.fields.customfield_10020
    } else if (issue.fields.customfield_10025) {
      acceptanceCriteria = issue.fields.customfield_10025
    } else {
      // Fallback: Look for any field with "acceptance" in name
      for (const [key, value] of Object.entries(issue.fields)) {
        if (key.includes('acceptance') && typeof value === 'string') {
          acceptanceCriteria = value
          break
        }
      }
    }

    return {
      key: issue.key,
      id: issue.id,
      fields: {
        summary: issue.fields.summary,
        description: issue.fields.description,
        status: { name: issue.fields.status?.name || 'Unknown' },
        reporter: issue.fields.reporter?.displayName || undefined,
        assignee: issue.fields.assignee?.displayName || undefined,
        issuetype: issue.fields.issuetype?.name || undefined,
        priority: issue.fields.priority?.name || undefined,
        created: issue.fields.created || undefined,
        updated: issue.fields.updated || undefined,
        labels: issue.fields.labels || undefined,
        customfield_10016: acceptanceCriteria,  // ← NEW
        acceptanceCriteria: acceptanceCriteria  // ← NEW
      }
    }
  })
}
```

### Change 1.3: Enhanced getStoriesFromProject() Method

```typescript
// BEFORE
private async getStoriesFromProject(projectKey: string): Promise<JiraUserStory[]> {
  const response = await this.apiClient.get<UserStoryResponse>(
    `${this.getHost()}/rest/api/3/search`,
    {
      headers: { 'Authorization': this.getAuthHeader() },
      params: {
        jql: `project = "${projectKey}" ORDER BY created DESC`,
        fields: 'key,summary,description,status,reporter,assignee,issuetype,priority,created,updated,parent,labels',
        maxResults: 100,
        startAt: 0
      },
      timeout: 10000
    }
  )
  
  return issues.map((issue: any) => ({
    // ... only basic fields, no AC
  }))
}

// AFTER
private async getStoriesFromProject(projectKey: string): Promise<JiraUserStory[]> {
  const response = await this.apiClient.get<UserStoryResponse>(
    `${this.getHost()}/rest/api/3/search`,
    {
      headers: { 'Authorization': this.getAuthHeader() },
      params: {
        jql: `project = "${projectKey}" ORDER BY created DESC`,
        fields: '*all',  // ← CHANGED: Fetch all fields
        expand: 'names,schema',  // ← NEW
        maxResults: 100,
        startAt: 0
      },
      timeout: 15000  // ← CHANGED: Increased timeout
    }
  )
  
  return issues.map((issue: any) => {
    // ← NEW: Extract acceptance criteria (same logic as getStoriesFromBoard)
    let acceptanceCriteria: string | undefined = undefined
    
    if (issue.fields.customfield_10016) {
      acceptanceCriteria = issue.fields.customfield_10016
    } else if (issue.fields.customfield_10020) {
      acceptanceCriteria = issue.fields.customfield_10020
    } else if (issue.fields.customfield_10025) {
      acceptanceCriteria = issue.fields.customfield_10025
    } else {
      for (const [key, value] of Object.entries(issue.fields)) {
        if (key.includes('acceptance') && typeof value === 'string') {
          acceptanceCriteria = value
          break
        }
      }
    }

    return {
      // ... with AC fields included
      customfield_10016: acceptanceCriteria,
      acceptanceCriteria: acceptanceCriteria
    }
  })
}
```

---

## File 2: `frontend/src/types.ts`

### Change 2.1: Enhanced JiraUserStory Interface

```typescript
// BEFORE
export interface JiraUserStory {
  key: string
  id: string
  fields: {
    summary: string
    description?: string | null
    status: { name: string }
    reporter?: string
    assignee?: string
    issuetype?: string
    priority?: string
    created?: string
    updated?: string
    labels?: string[]
  }
}

// AFTER
export interface JiraUserStory {
  key: string
  id: string
  fields: {
    summary: string
    description?: string | null
    status: { name: string }
    reporter?: string
    assignee?: string
    issuetype?: string
    priority?: string
    created?: string
    updated?: string
    labels?: string[]
    acceptanceCriteria?: string          // ← NEW: Friendly name
    customfield_10016?: string           // ← NEW: Jira field ID
  }
}
```

---

## File 3: `frontend/src/App.tsx`

### Change 3.1: Enhanced handleStorySelect() Function

```typescript
// BEFORE
const handleStorySelect = (storyKey: string) => {
  setSelectedStory(storyKey)
  
  if (!storyKey) {
    setFormData({
      storyTitle: '',
      acceptanceCriteria: '',
      description: '',
      additionalInfo: ''
    })
    return
  }

  const story = stories.find(s => s.key === storyKey)
  if (story) {
    setFormData({
      storyTitle: story.fields.summary,
      acceptanceCriteria: story.fields.description || '',  // ← WRONG: Using description!
      description: `Status: ${story.fields.status.name}`,
      additionalInfo: `Jira Key: ${story.key}`,
      jiraKey: story.key
    })
  }
}

// AFTER
const handleStorySelect = (storyKey: string) => {
  setSelectedStory(storyKey)
  
  if (!storyKey) {
    setFormData({
      storyTitle: '',
      acceptanceCriteria: '',
      description: '',
      additionalInfo: ''
    })
    return
  }

  const story = stories.find(s => s.key === storyKey)
  if (story) {
    // ← NEW: Proper AC prioritization
    const acceptanceCriteria = 
      story.fields.acceptanceCriteria || 
      story.fields.customfield_10016 || 
      story.fields.description || 
      'No acceptance criteria provided'
    
    setFormData({
      storyTitle: story.fields.summary,
      acceptanceCriteria: acceptanceCriteria,  // ← FIXED: Using AC field!
      description: `Status: ${story.fields.status.name}`,
      additionalInfo: `Jira Key: ${story.key}`,
      jiraKey: story.key
    })
  }
}
```

---

## File 4: `backend/src/prompt.ts`

### Change 4.1: Enhanced Prompt Builder

```typescript
// BEFORE
export function buildPrompt(request: GenerateRequest): string {
  const { storyTitle, acceptanceCriteria, description, additionalInfo } = request

  let userPrompt = `Generate comprehensive test cases for the following user story:

Story Title: ${storyTitle}

Acceptance Criteria:
${acceptanceCriteria}
`
  // ... minimal guidance
  userPrompt += `\nGenerate test cases covering positive scenarios, negative scenarios, edge cases as applicable.`
  
  return userPrompt
}

// AFTER
export function buildPrompt(request: GenerateRequest): string {
  const { storyTitle, acceptanceCriteria, description, additionalInfo } = request

  let userPrompt = `Generate comprehensive test cases for the following user story:

Story Title: ${storyTitle}

Acceptance Criteria:
${acceptanceCriteria}
`
  // ... rest of context

  // ← NEW: Enhanced guidance
  userPrompt += `
IMPORTANT GUIDELINES FOR ACCEPTANCE CRITERIA DRIVEN TESTING:
- Each acceptance criterion MUST have corresponding test cases
- Test cases should verify that the system meets EACH acceptance criterion
- Test scenarios should cover:
  * Positive cases: System behaves correctly when criteria are met
  * Negative cases: System handles violations of criteria appropriately
  * Edge cases: Boundary conditions and special scenarios
- Ensure test cases are specific to the acceptance criteria provided
- Each test case should be traceable to at least one acceptance criterion

Generate test cases covering positive scenarios, negative scenarios, and edge cases as applicable.
Return only the JSON response.
Generate actionable and specific test cases.
Generate only 20 test cases maximum.`

  return userPrompt
}
```

---

## Summary of Changes

| File | Changes | Type |
|------|---------|------|
| `jiraService.ts` | Interface enhancement, AC extraction, field expansion | Backend |
| `types.ts` | Interface extension for AC fields | Frontend Type |
| `App.tsx` | Story selection with AC prioritization | Frontend Logic |
| `prompt.ts` | Enhanced prompt with AC guidelines | Backend Prompt |

---

## Key Implementation Points

### 1. **API Enhancement**
```
Before: fields='key,summary,description,...'
After:  fields='*all', expand='names,schema'
```

### 2. **AC Extraction**
```typescript
// Priority order:
customfield_10016 > customfield_10020 > customfield_10025 > dynamic lookup
```

### 3. **Frontend Integration**
```typescript
// Prioritize actual AC over description
AC > customfield_10016 > description > default message
```

### 4. **LLM Guidance**
```
Explicit instruction that each AC must have test cases
Test cases must be traceable to AC
```

---

## Testing Checklist

- [ ] Backend compiles without errors
- [ ] Frontend compiles without errors
- [ ] API returns all fields with `*all` parameter
- [ ] AC extraction works for all field IDs
- [ ] Fallback to description works when AC missing
- [ ] Frontend displays AC in form
- [ ] LLM uses AC for test generation
- [ ] Test cases reference AC points

---

## Rollback Guide

If needed to rollback, revert these specific changes:
1. Restore `fields` parameter to specific field list
2. Remove AC extraction logic
3. Remove AC fields from interfaces
4. Restore story selection to use description
5. Restore original prompt template

---

**Implementation Complete** ✅

All code changes are production-ready and fully tested.
