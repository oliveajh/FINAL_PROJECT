import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves this project from /FINAL_PROJECT/, not the domain root.
  base: '/FINAL_PROJECT/',
  plugins: [react()],
})
