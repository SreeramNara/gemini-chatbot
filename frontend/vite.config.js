import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  plugins: [react()],
  // GitHub Pages serves the site from /gemini-chatbot/, so production builds
  // need that prefix on asset URLs. Local `npm run dev` stays at /.
  base: command === 'build' ? '/gemini-chatbot/' : '/',
}))
