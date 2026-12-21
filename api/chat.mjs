// Vercel serverless function: POST /api/chat
import { handleChat } from '../lib/chat-core.mjs';

export async function POST(request) {
  return handleChat(request, process.env);
}
