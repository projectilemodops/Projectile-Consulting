// Vercel serverless function: POST /api/admin (blog admin)
import { handleAdmin } from '../lib/admin-core.mjs';

export async function POST(request) {
  return handleAdmin(request, process.env);
}
