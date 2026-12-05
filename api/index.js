// Vercel serverless entry: runs the Express backend for every /api/* and
// /uploads/* request (see vercel.json rewrites).
const app = require('../backend/server');
const { ensureSuperAdmin } = require('../backend/services/bootstrapAdmin');

let adminReady = null;

module.exports = async (req, res) => {
    if (!adminReady) {
        adminReady = ensureSuperAdmin().catch((error) => {
            console.error('Super admin setup failed:', error.message);
        });
    }

    await adminReady;
    return app(req, res);
};
