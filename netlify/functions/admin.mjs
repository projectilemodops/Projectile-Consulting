// Netlify function: POST /api/admin (blog admin)
import { handleAdmin } from '../../lib/admin-core.mjs';

export default async (request) => handleAdmin(request, process.env);

export const config = { path: '/api/admin' };
