import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Les appels /api/... sont envoyés au serveur karaoké (npm run serveur, port 3001).
    proxy: { '/api': 'http://localhost:3001' },
  },
})
