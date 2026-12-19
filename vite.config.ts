import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Served from GitHub Pages under /sanjos/.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/sanjos/',
  plugins: [react(), tailwindcss()],
})
