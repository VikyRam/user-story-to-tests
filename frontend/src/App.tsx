import { useState, useEffect } from 'react'
import { generateTests, fetchJiraProjects, fetchJiraStories, checkJiraHealth, fetchJiraBoard, fetchJiraProjectsWithCredentials, fetchJiraStoriesWithCredentials } from './api'
import { GenerateRequest, GenerateResponse, TestCase, JiraProject, JiraUserStory } from './types'
import { DownloadButtons } from './components/DownloadButtons'
import { JiraCredentialsModal } from './components/JiraCredentialsModal'
import { PromptTemplateEditor } from './components/PromptTemplateEditor'

function App() {
  // Jira connection state
  const [connectionStatus, setConnectionStatus] = useState<'idle' | 'testing' | 'success' | 'failed'>('idle')
  const [connectionMessage, setConnectionMessage] = useState<string>('')
  const [showCredentialsModal, setShowCredentialsModal] = useState<boolean>(false)
  const [activeCredentials, setActiveCredentials] = useState<any | null>(null)
  
  // Jira state
  const [projects, setProjects] = useState<JiraProject[]>([])
  const [stories, setStories] = useState<JiraUserStory[]>([])
  const [selectedProject, setSelectedProject] = useState<string>('')
  const [selectedStory, setSelectedStory] = useState<string>('')
  const [manualBoardId, setManualBoardId] = useState<string>('')
  const [projectsLoading, setProjectsLoading] = useState<boolean>(true)
  const [storiesLoading, setStoriesLoading] = useState<boolean>(false)

  // Form and results state
  const [formData, setFormData] = useState<GenerateRequest>({
    storyTitle: '',
    acceptanceCriteria: '',
    description: '',
    additionalInfo: ''
  })
  const [results, setResults] = useState<GenerateResponse | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [expandedTestCases, setExpandedTestCases] = useState<Set<string>>(new Set())

  // Test Jira connection with default credentials
  const handleTestConnection = async () => {
    setConnectionStatus('testing')
    setConnectionMessage('')
    
    try {
      const result = await checkJiraHealth()
      if (result.isHealthy) {
        setConnectionStatus('success')
        setConnectionMessage('✓ Jira connection successful!')
      } else {
        setConnectionStatus('failed')
        setConnectionMessage(`✗ Connection failed: ${result.message}`)
      }
    } catch (err) {
      setConnectionStatus('failed')
      setConnectionMessage(`✗ Error testing connection: ${err instanceof Error ? err.message : 'Unknown error'}`)
    }
  }

  // Handle custom credentials modal save
  const handleCredentialsSaved = async (credentials: any) => {
    setActiveCredentials(credentials)
    setShowCredentialsModal(false)
    
    // Fetch projects with custom credentials
    try {
      setProjectsLoading(true)
      setError(null)
      const projectList = await fetchJiraProjectsWithCredentials(credentials)
      setProjects(projectList)
      
      // Auto-select first project if available
      if (projectList.length > 0) {
        setSelectedProject(projectList[0].key)
      }
    } catch (err) {
      setError(`Failed to load projects with custom credentials: ${err instanceof Error ? err.message : 'Unknown error'}`)
    } finally {
      setProjectsLoading(false)
    }
  }

  // Clear custom credentials and revert to default
  const handleClearCustomCredentials = () => {
    setActiveCredentials(null)
    setConnectionStatus('idle')
    setConnectionMessage('')
    setSelectedProject('') // Clear selected project
    setStories([]) // Clear stories
    
    // Reload default projects
    const loadProjects = async () => {
      try {
        setProjectsLoading(true)
        setError(null)
        const projectList = await fetchJiraProjects()
        setProjects(projectList)
        
        // Auto-select first project if available
        if (projectList.length > 0) {
          setSelectedProject(projectList[0].key)
        }
      } catch (err) {
        setError(`Failed to load projects: ${err instanceof Error ? err.message : 'Unknown error'}`)
      } finally {
        setProjectsLoading(false)
      }
    }
    loadProjects()
  }

  // Load Jira projects on component mount
  useEffect(() => {
    const loadProjects = async () => {
      try {
        setProjectsLoading(true)
        setError(null)
        let projectList: JiraProject[]
        if (activeCredentials) {
          projectList = await fetchJiraProjectsWithCredentials(activeCredentials)
        } else {
          projectList = await fetchJiraProjects()
        }
        setProjects(projectList)
        
        // Auto-select first project if available
        if (projectList.length > 0) {
          setSelectedProject(projectList[0].key)
        }
      } catch (err) {
        console.error('Failed to load projects:', err)
        setError(`Failed to load Jira projects: ${err instanceof Error ? err.message : 'Unknown error'}`)
      } finally {
        setProjectsLoading(false)
      }
    }

    loadProjects()
  }, [activeCredentials])

  // Load stories when project is selected
  useEffect(() => {
    const loadStories = async () => {
      if (!selectedProject) {
        setStories([])
        return
      }

      try {
        setStoriesLoading(true)
        setError(null)
        let storiesList: JiraUserStory[]
        if (activeCredentials) {
          storiesList = await fetchJiraStoriesWithCredentials(selectedProject, activeCredentials)
        } else {
          storiesList = await fetchJiraStories(selectedProject)
        }
        setStories(storiesList)
        setSelectedStory('') // Reset story selection when project changes
      } catch (err) {
        console.error('Failed to load stories:', err)
        setError(`Failed to load stories: ${err instanceof Error ? err.message : 'Unknown error'}`)
        setStories([])
      } finally {
        setStoriesLoading(false)
      }
    }

    loadStories()
  }, [selectedProject, activeCredentials])

  // Populate form when story is selected
  const handleStorySelect = (storyKey: string) => {
    setSelectedStory(storyKey)
    
    if (!storyKey) {
      // Reset form if story is deselected
      setFormData({
        storyTitle: '',
        acceptanceCriteria: '',
        description: '',
        additionalInfo: ''
      })
      return
    }

    // Find selected story and populate form
    const story = stories.find(s => s.key === storyKey)
    if (story) {
      // Extract AC - prioritize extracted field from backend, then fallback to custom fields
      let ac: any = story.fields.acceptanceCriteria || story.fields.customfield_10056 || story.fields.customfield_10016
      
      // If AC is an object, try to extract string value (in case backend didn't process it)
      if (ac && typeof ac === 'object') {
        ac = ac.value || ac.content || ac.text || JSON.stringify(ac)
      }
      
      // Trim whitespace and check if we have valid content
      const acString = ac ? String(ac).trim() : ''
      const hasValidAC = acString && acString.length > 0 && acString !== 'undefined'
      
      // Use actual description from story, not status
      let desc: any = story.fields.description || `Status: ${story.fields.status.name}`
      if (desc && typeof desc === 'object') {
        desc = desc.value || desc.content || desc.text || JSON.stringify(desc)
      }
      const descString = desc ? String(desc).trim() : `Status: ${story.fields.status.name}`
      
      setFormData({
        storyTitle: story.fields.summary,
        acceptanceCriteria: hasValidAC ? acString : '',
        description: descString,
        additionalInfo: `Jira Key: ${story.key}`,
        jiraKey: story.key
      })
      
      // Log warning if AC is missing
      if (!hasValidAC) {
        console.warn(`[AC WARNING] Story ${story.key} has no acceptance criteria. Raw field data:`, {
          acceptanceCriteria: story.fields.acceptanceCriteria,
          customfield_10056: story.fields.customfield_10056,
          customfield_10016: story.fields.customfield_10016
        })
      }
    }
  }

  // Handle manual board ID entry
  const handleManualBoardLoad = async (boardId: string) => {
    if (!boardId || boardId.trim() === '') {
      setError('Please enter a board ID')
      return
    }

    setManualBoardId(boardId)
    setStoriesLoading(true)
    setError(null)

    try {
      // First, fetch the board details
      console.log(`Fetching board ${boardId} details...`)
      const board = await fetchJiraBoard(boardId)
      
      // Add board to projects list if not already there
      const boardKey = `BOARD_${boardId}`
      const boardExists = projects.some(p => p.key === boardKey)
      if (!boardExists) {
        const updatedProjects = [...projects, board]
        setProjects(updatedProjects)
      }

      // Now fetch stories from the board
      console.log(`Fetching stories from board ${boardId}...`)
      const storiesList = await fetchJiraStories(boardKey)
      setStories(storiesList)
      setSelectedProject(boardKey)
      
      if (storiesList.length > 0) {
        setFormData({
          storyTitle: `Stories from ${board.name}`,
          acceptanceCriteria: `Loaded ${storiesList.length} story(ies) from board ${board.name}`,
          description: `Board ID: ${boardId}`,
          additionalInfo: `Board Key: ${boardKey}`
        })
      } else {
        setError(`No stories found in board ${board.name} (ID: ${boardId})`)
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Unknown error'
      setError(`Failed to load board ${boardId}: ${errorMsg}`)
      setStories([])
    } finally {
      setStoriesLoading(false)
    }
  }

  const toggleTestCaseExpansion = (testCaseId: string) => {
    const newExpanded = new Set(expandedTestCases)
    if (newExpanded.has(testCaseId)) {
      newExpanded.delete(testCaseId)
    } else {
      newExpanded.add(testCaseId)
    }
    setExpandedTestCases(newExpanded)
  }

  const handleInputChange = (field: keyof GenerateRequest, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!formData.storyTitle.trim() || !formData.acceptanceCriteria.trim()) {
      setError('Story Title and Acceptance Criteria are required')
      return
    }

    setIsLoading(true)
    setError(null)
    
    try {
      const response = await generateTests(formData)
      setResults(response)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate tests')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div>
      <style>{`
        * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }
        
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif;
          background-color: #f5f5f5;
          color: #333;
          line-height: 1.6;
        }
        
        .container {
          max-width: 95%;
          width: 100%;
          margin: 0 auto;
          padding: 20px;
          min-height: 100vh;
        }
        
        @media (min-width: 768px) {
          .container {
            max-width: 90%;
            padding: 30px;
          }
        }
        
        @media (min-width: 1024px) {
          .container {
            max-width: 85%;
            padding: 40px;
          }
        }
        
        @media (min-width: 1440px) {
          .container {
            max-width: 1800px;
            padding: 50px;
          }
        }
        
        .header {
          text-align: center;
          margin-bottom: 40px;
        }
        
        .title {
          font-size: 2.5rem;
          color: #2c3e50;
          margin-bottom: 10px;
        }
        
        .subtitle {
          color: #666;
          font-size: 1.1rem;
        }
        
        .form-container {
          background: white;
          border-radius: 8px;
          padding: 30px;
          box-shadow: 0 2px 10px rgba(0,0,0,0.1);
          margin-bottom: 30px;
        }
        
        .form-group {
          margin-bottom: 20px;
        }
        
        .form-label {
          display: block;
          font-weight: 600;
          margin-bottom: 8px;
          color: #2c3e50;
        }
        
        .form-input, .form-textarea {
          width: 100%;
          padding: 12px;
          border: 2px solid #e1e8ed;
          border-radius: 6px;
          font-size: 14px;
          transition: border-color 0.2s;
        }
        
        .form-input:focus, .form-textarea:focus {
          outline: none;
          border-color: #3498db;
        }
        
        .form-select {
          width: 100%;
          padding: 12px;
          border: 2px solid #e1e8ed;
          border-radius: 6px;
          font-size: 14px;
          transition: border-color 0.2s;
          background-color: white;
          cursor: pointer;
        }

        .form-select:focus {
          outline: none;
          border-color: #3498db;
        }

        .form-select:disabled {
          background-color: #f5f5f5;
          cursor: not-allowed;
          opacity: 0.6;
        }

        .jira-section {
          background: #f8f9fa;
          border: 2px solid #e1e8ed;
          border-radius: 6px;
          padding: 20px;
          margin-bottom: 20px;
          border-left: 4px solid #3498db;
        }

        .jira-section-title {
          font-weight: 600;
          color: #2c3e50;
          margin-bottom: 15px;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .jira-icon {
          color: #3498db;
          font-size: 16px;
        }

        .form-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 15px;
          margin-bottom: 15px;
        }

        @media (max-width: 768px) {
          .form-row {
            grid-template-columns: 1fr;
          }
        }

        .loading-spinner {
          display: inline-block;
          width: 14px;
          height: 14px;
          border: 2px solid #e1e8ed;
          border-top-color: #3498db;
          border-radius: 50%;
          animation: spin 0.6s linear infinite;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        .submit-btn:hover:not(:disabled) {
          background: #2980b9;
        }
        
        .submit-btn:disabled {
          background: #bdc3c7;
          cursor: not-allowed;
        }
        
        .error-banner {
          background: #e74c3c;
          color: white;
          padding: 15px;
          border-radius: 6px;
          margin-bottom: 20px;
        }
        
        .loading {
          text-align: center;
          padding: 40px;
          color: #666;
          font-size: 18px;
        }
        
        .results-container {
          background: white;
          border-radius: 8px;
          padding: 30px;
          box-shadow: 0 2px 10px rgba(0,0,0,0.1);
        }
        
        .results-header {
          margin-bottom: 20px;
          padding-bottom: 15px;
          border-bottom: 2px solid #e1e8ed;
        }
        
        .results-title {
          font-size: 1.8rem;
          color: #2c3e50;
          margin-bottom: 10px;
        }
        
        .results-meta {
          color: #666;
          font-size: 14px;
        }
        
        .table-container {
          overflow-x: auto;
        }
        
        .results-table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 20px;
        }
        
        .results-table th,
        .results-table td {
          padding: 12px;
          text-align: left;
          border-bottom: 1px solid #e1e8ed;
        }
        
        .results-table th {
          background: #f8f9fa;
          font-weight: 600;
          color: #2c3e50;
        }
        
        .results-table tr:hover {
          background: #f8f9fa;
        }
        
        .category-positive { color: #27ae60; font-weight: 600; }
        .category-negative { color: #e74c3c; font-weight: 600; }
        .category-edge { color: #f39c12; font-weight: 600; }
        .category-authorization { color: #9b59b6; font-weight: 600; }
        .category-non-functional { color: #34495e; font-weight: 600; }
        
        .priority-high { color: #e74c3c; font-weight: 600; background: #ffe0e0; padding: 4px 8px; border-radius: 4px; display: inline-block; }
        .priority-medium { color: #f39c12; font-weight: 600; background: #fff5e6; padding: 4px 8px; border-radius: 4px; display: inline-block; }
        .priority-low { color: #27ae60; font-weight: 600; background: #e8f8f5; padding: 4px 8px; border-radius: 4px; display: inline-block; }
        
        .test-case-id {
          cursor: pointer;
          color: #3498db;
          font-weight: 600;
          padding: 8px 12px;
          border-radius: 4px;
          transition: background-color 0.2s;
          display: inline-flex;
          align-items: center;
          gap: 8px;
        }
        
        .test-case-id:hover {
          background: #f8f9fa;
        }
        
        .test-case-id.expanded {
          background: #e3f2fd;
          color: #1976d2;
        }
        
        .expand-icon {
          font-size: 10px;
          transition: transform 0.2s;
        }
        
        .expand-icon.expanded {
          transform: rotate(90deg);
        }
        
        .expanded-details {
          margin-top: 15px;
          background: #fafbfc;
          border: 1px solid #e1e8ed;
          border-radius: 8px;
          padding: 20px;
        }
        
        .step-item {
          background: white;
          border: 1px solid #e1e8ed;
          border-radius: 6px;
          padding: 15px;
          margin-bottom: 12px;
          box-shadow: 0 1px 3px rgba(0,0,0,0.05);
        }
        
        .step-header {
          display: grid;
          grid-template-columns: 80px 1fr 1fr 1fr;
          gap: 15px;
          align-items: start;
        }
        
        .step-id {
          font-weight: 600;
          color: #2c3e50;
          background: #f8f9fa;
          padding: 4px 8px;
          border-radius: 4px;
          text-align: center;
          font-size: 12px;
        }
        
        .step-description {
          color: #2c3e50;
          line-height: 1.5;
        }
        
        .step-test-data {
          color: #666;
          font-style: italic;
          font-size: 14px;
        }
        
        .step-expected {
          color: #27ae60;
          font-weight: 500;
          font-size: 14px;
        }
        
        .step-labels {
          display: grid;
          grid-template-columns: 80px 1fr 1fr 1fr;
          gap: 15px;
          margin-bottom: 10px;
          font-weight: 600;
          color: #666;
          font-size: 12px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        }

        .connection-test-section {
          background: #f0f4f8;
          border: 2px solid #3498db;
          border-radius: 6px;
          padding: 20px;
          margin-bottom: 15px;
          border-left: 4px solid #3498db;
        }

        .connection-test-title {
          font-weight: 600;
          color: #2c3e50;
          margin-bottom: 15px;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .connection-test-controls {
          display: flex;
          gap: 12px;
          align-items: center;
          flex-wrap: wrap;
        }

        .test-btn {
          background: #3498db;
          color: white;
          border: none;
          padding: 10px 20px;
          border-radius: 6px;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          transition: background-color 0.2s;
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .test-btn:hover:not(:disabled) {
          background: #2980b9;
        }

        .test-btn:disabled {
          background: #bdc3c7;
          cursor: not-allowed;
        }

        .connection-status {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 8px 12px;
          border-radius: 6px;
          font-size: 14px;
          font-weight: 500;
        }

        .connection-status.idle {
          color: #666;
          background: transparent;
        }

        .connection-status.testing {
          color: #f39c12;
          background: #fff5e6;
        }

        .connection-status.success {
          color: #27ae60;
          background: #e8f8f5;
        }

        .connection-status.failed {
          color: #e74c3c;
          background: #ffe0e0;
        }

        .connection-status-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          display: inline-block;
        }

        .connection-status.idle .connection-status-dot {
          background: #bdc3c7;
        }

        .connection-status.testing .connection-status-dot {
          background: #f39c12;
          animation: pulse 1s infinite;
        }

        .connection-status.success .connection-status-dot {
          background: #27ae60;
        }

        .connection-status.failed .connection-status-dot {
          background: #e74c3c;
        }

        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }

        .credentials-section {
          background: #f5f5f5;
          border: 2px solid #3498db;
          border-radius: 6px;
          padding: 20px;
          margin-top: 15px;
          border-left: 4px solid #e74c3c;
        }

        .credentials-toggle-btn {
          background: #e67e22;
          color: white;
          border: none;
          padding: 8px 16px;
          border-radius: 4px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: background-color 0.2s;
        }

        .credentials-toggle-btn:hover {
          background: #d35400;
        }

        .credentials-form {
          display: grid;
          grid-template-columns: 1fr 1fr 1fr;
          gap: 12px;
          margin-top: 15px;
        }

        @media (max-width: 768px) {
          .credentials-form {
            grid-template-columns: 1fr;
          }
        }

        .credentials-form .form-input {
          font-size: 13px;
          padding: 10px;
        }

        .credentials-form label {
          font-size: 12px;
          font-weight: 600;
          margin-bottom: 5px;
        }

        .credential-input-group {
          display: flex;
          flex-direction: column;
        }

        .test-custom-btn {
          background: #27ae60;
          color: white;
          border: none;
          padding: 10px 20px;
          border-radius: 4px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: background-color 0.2s;
          align-self: flex-end;
          margin-top: 10px;
        }

        .test-custom-btn:hover {
          background: #229954;
        }

        .test-custom-btn:disabled {
          background: #bdc3c7;
          cursor: not-allowed;
        }

        .credentials-info {
          background: #fff3cd;
          border: 1px solid #ffc107;
          border-radius: 4px;
          padding: 12px;
          margin-top: 12px;
          font-size: 12px;
          color: #856404;
        }
      `}</style>
      
      <div className="container">
        <div className="header">
          <h1 className="title">User Story to Tests</h1>
          <p className="subtitle">Generate comprehensive test cases from your user stories</p>
        </div>
        
        <form onSubmit={handleSubmit} className="form-container">
          <div className="jira-section">
            <div className="jira-section-title">
              <span className="jira-icon">🔗</span>
              Fetch from Jira
              {activeCredentials && (
                <span style={{
                  marginLeft: 'auto',
                  backgroundColor: '#17a697',
                  color: 'white',
                  padding: '4px 8px',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: '600'
                }}>
                  ✓ Custom Credentials Active
                </span>
              )}
            </div>

            {/* Connection Test Section */}
            <div className="connection-test-section">
              <div className="connection-test-title">
                🧪 Test Jira Connection
              </div>
              <div className="connection-test-controls">
                <button
                  type="button"
                  className="test-btn"
                  onClick={handleTestConnection}
                  disabled={connectionStatus === 'testing'}
                >
                  {connectionStatus === 'testing' ? (
                    <>
                      <span className="loading-spinner"></span>
                      Testing...
                    </>
                  ) : (
                    'Test Default Credentials'
                  )}
                </button>
                <button
                  type="button"
                  className="credentials-toggle-btn"
                  onClick={() => setShowCredentialsModal(true)}
                >
                  ⚙️ Custom Jira Credentials
                </button>
                {activeCredentials && (
                  <button
                    type="button"
                    className="credentials-toggle-btn"
                    onClick={handleClearCustomCredentials}
                    style={{ background: '#95a5a6' }}
                  >
                    ↺ Reset to Default
                  </button>
                )}
                {connectionStatus !== 'idle' && (
                  <div className={`connection-status ${connectionStatus}`}>
                    <span className="connection-status-dot"></span>
                    {connectionMessage}
                  </div>
                )}
              </div>
              
              {/* Jira Credentials Modal */}
              <JiraCredentialsModal 
                isOpen={showCredentialsModal}
                onClose={() => setShowCredentialsModal(false)}
                onSuccess={handleCredentialsSaved}
              />
            </div>
            
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="project" className="form-label">
                  Jira Project {projectsLoading && <span className="loading-spinner"></span>}
                </label>
                <select
                  id="project"
                  className="form-select"
                  value={selectedProject}
                  onChange={(e) => setSelectedProject(e.target.value)}
                  disabled={projectsLoading || projects.length === 0}
                >
                  <option value="">
                    {projectsLoading ? 'Loading projects...' : projects.length === 0 ? 'No projects found' : 'Select a project...'}
                  </option>
                  {projects.map(project => (
                    <option key={project.key} value={project.key}>
                      {project.name} ({project.key})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="story" className="form-label">
                  User Story {storiesLoading && <span className="loading-spinner"></span>}
                </label>
                <select
                  id="story"
                  className="form-select"
                  value={selectedStory}
                  onChange={(e) => handleStorySelect(e.target.value)}
                  disabled={!selectedProject || storiesLoading || stories.length === 0}
                >
                  <option value="">
                    {!selectedProject ? 'Select a project first' : storiesLoading ? 'Loading stories...' : stories.length === 0 ? 'No stories found' : 'Select a story...'}
                  </option>
                  {stories.map(story => (
                    <option key={story.key} value={story.key}>
                      {story.fields.summary} ({story.key})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label htmlFor="boardId" className="form-label">
                  Or Enter Board ID Directly (e.g., 5)
                </label>
                <div style={{ display: 'flex', gap: '10px' }}>
                  <input
                    type="text"
                    id="boardId"
                    className="form-input"
                    value={manualBoardId}
                    onChange={(e) => setManualBoardId(e.target.value)}
                    placeholder="e.g., 5 for /rest/agile/1.0/board/5/issue"
                    onKeyPress={(e) => {
                      if (e.key === 'Enter') {
                        handleManualBoardLoad(manualBoardId)
                      }
                    }}
                    style={{ flex: 1 }}
                  />
                  <button
                    type="button"
                    className="submit-btn"
                    onClick={() => handleManualBoardLoad(manualBoardId)}
                    disabled={storiesLoading || !manualBoardId.trim()}
                    style={{ padding: '12px 20px', whiteSpace: 'nowrap', flex: 0 }}
                  >
                    Load Board
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="storyTitle" className="form-label">
              Story Title *
            </label>
            <input
              type="text"
              id="storyTitle"
              className="form-input"
              value={formData.storyTitle}
              onChange={(e) => handleInputChange('storyTitle', e.target.value)}
              placeholder="Enter the user story title..."
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="description" className="form-label">
              Description
            </label>
            <textarea
              id="description"
              className="form-textarea"
              value={formData.description}
              onChange={(e) => handleInputChange('description', e.target.value)}
              placeholder="Additional description (optional)..."
            />
          </div>
          
          <div className="form-group">
            <label htmlFor="acceptanceCriteria" className="form-label">
              Acceptance Criteria *
            </label>
            <textarea
              id="acceptanceCriteria"
              className="form-textarea"
              value={formData.acceptanceCriteria}
              onChange={(e) => handleInputChange('acceptanceCriteria', e.target.value)}
              placeholder="Enter the acceptance criteria..."
              required
            />
          </div>

          <PromptTemplateEditor />

          <div className="form-group">
            <label htmlFor="additionalInfo" className="form-label">
              Additional Info
            </label>
            <textarea
              id="additionalInfo"
              className="form-textarea"
              value={formData.additionalInfo}
              onChange={(e) => handleInputChange('additionalInfo', e.target.value)}
              placeholder="Any additional information (optional)..."
            />
          </div>
          
          <button
            type="submit"
            className="submit-btn"
            disabled={isLoading}
          >
            {isLoading ? 'Generating...' : 'Generate'}
          </button>
        </form>

        {error && (
          <div className="error-banner">
            {error}
          </div>
        )}

        {isLoading && (
          <div className="loading">
            Generating test cases...
          </div>
        )}

        {results && (
          <div className="results-container">
            <div className="results-header">
              <h2 className="results-title">Generated Test Cases</h2>
              <div className="results-meta">
                {results.cases.length} test case(s) generated
                {results.model && ` • Model: ${results.model}`}
                {results.promptTokens > 0 && ` • Tokens: ${results.promptTokens + results.completionTokens}`}
              </div>
            </div>
            
            <div className="table-container">
              <table className="results-table">
                <thead>
                  <tr>
                    <th>Test Case ID</th>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Priority</th>
                    <th>Expected Result</th>
                  </tr>
                </thead>
                <tbody>
                  {results.cases.map((testCase: TestCase) => (
                    <>
                      <tr key={testCase.id}>
                        <td>
                          <div 
                            className={`test-case-id ${expandedTestCases.has(testCase.id) ? 'expanded' : ''}`}
                            onClick={() => toggleTestCaseExpansion(testCase.id)}
                          >
                            <span className={`expand-icon ${expandedTestCases.has(testCase.id) ? 'expanded' : ''}`}>
                              ▶
                            </span>
                            {testCase.id}
                          </div>
                        </td>
                        <td>{testCase.title}</td>
                        <td>
                          <span className={`category-${testCase.category.toLowerCase()}`}>
                            {testCase.category}
                          </span>
                        </td>
                        <td>
                          <span className={`priority-${testCase.priority.toLowerCase()}`}>
                            {testCase.priority}
                          </span>
                        </td>
                        <td>{testCase.expectedResult}</td>
                      </tr>
                      {expandedTestCases.has(testCase.id) && (
                        <tr key={`${testCase.id}-details`}>
                          <td colSpan={5}>
                            <div className="expanded-details">
                              <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '20px', marginBottom: '20px', paddingBottom: '20px', borderBottom: '1px solid #e1e8ed'}}>
                                <div>
                                  <p style={{color: '#666', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '5px'}}>Category</p>
                                  <span className={`category-${testCase.category.toLowerCase()}`}>{testCase.category}</span>
                                </div>
                                <div>
                                  <p style={{color: '#666', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '5px'}}>Priority</p>
                                  <span className={`priority-${testCase.priority.toLowerCase()}`}>{testCase.priority}</span>
                                </div>
                                <div>
                                  <p style={{color: '#666', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '5px'}}>Test Data</p>
                                  <span style={{color: '#2c3e50', fontStyle: 'italic'}}>{testCase.testData || 'N/A'}</span>
                                </div>
                              </div>
                              <h4 style={{marginBottom: '15px', color: '#2c3e50'}}>Test Steps for {testCase.id}</h4>
                              <div className="step-labels">
                                <div>Step ID</div>
                                <div>Step Description</div>
                                <div>Test Data</div>
                                <div>Expected Result</div>
                              </div>
                              {testCase.steps.map((step, index) => (
                                <div key={index} className="step-item">
                                  <div className="step-header">
                                    <div className="step-id">S{String(index + 1).padStart(2, '0')}</div>
                                    <div className="step-description">{step}</div>
                                    <div className="step-test-data">{testCase.testData || 'N/A'}</div>
                                    <div className="step-expected">
                                      {index === testCase.steps.length - 1 ? testCase.expectedResult : 'Step completed successfully'}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  ))}
                </tbody>
              </table>
            </div>
            
            <DownloadButtons results={results} storyTitle={formData.storyTitle} />
          </div>
        )}
      </div>
    </div>
  )
}

export default App