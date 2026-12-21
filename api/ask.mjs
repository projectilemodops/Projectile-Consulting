// Vercel serverless function: POST /api/ask
import { handle } from '../lib/ask-core.mjs';

export async function POST(request) {
  return handle(request, process.env);
}

export async function GET(request) {
  return handle(request, process.env);
}
