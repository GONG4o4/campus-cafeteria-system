// Backend address. Set VITE_API_URL to a backend on another domain, e.g.
// VITE_API_URL=https://campus-cafeteria-api.onrender.com
// When the frontend and backend are deployed together (this Vercel setup),
// leave it unset: production builds then call the API on the same site.
// Local development falls back to http://localhost:3000.
const configured = import.meta.env.VITE_API_URL

export const API_ORIGIN = (
  configured !== undefined && configured !== ''
    ? configured
    : import.meta.env.PROD ? '' : 'http://localhost:3000'
).replace(/\/+$/, '')
