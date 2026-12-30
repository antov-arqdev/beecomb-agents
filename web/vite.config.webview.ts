// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
import { defineConfig } from 'vite'
import { createBuildConfig } from './vite.config.shared'

export default defineConfig(createBuildConfig({
  outDir: '../extension/dist/webview',
  entry: 'webview-entry.tsx',
  name: 'BeecombWebview',
  define: {
    'process.env.BEECOMB_STANDALONE': '"0"',
  },
}))
