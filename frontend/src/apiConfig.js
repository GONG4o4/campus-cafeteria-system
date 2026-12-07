// Backend address. Set VITE_API_URL in frontend/.env (or in Vercel's
// environment variables) to your deployed backend, e.g.
// VITE_API_URL=https://campus-cafeteria-api.onrender.com
// Falls back to the local backend during development.
export const API_ORIGIN = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/+$/, '')
