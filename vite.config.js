import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base = GitHub Pages path; the build goes to docs/ so Pages can serve it from main.
export default defineConfig({
  plugins: [react()],
  base: '/client-portal-supabase/',
  build: { outDir: 'docs', emptyOutDir: true },
})
