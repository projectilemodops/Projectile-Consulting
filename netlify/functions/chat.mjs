// Netlify function: POST /api/chat
import { handleChat } from '../../lib/chat-core.mjs';

export default async (request) => handleChat(request, process.env);

export const config = { path: '/api/chat' };
