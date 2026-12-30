// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { createRoot } from 'react-dom/client'
import { AgentVisualizer } from './components/agent-visualizer'
import './globals.css'

// Standalone CLI entry — no VS Code API, connects to relay via SSE
const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element #root not found')
const root = createRoot(rootElement)
root.render(<AgentVisualizer />)
