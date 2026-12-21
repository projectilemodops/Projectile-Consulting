// Netlify function: POST /api/ask (needs a Git or CLI deploy; drag-and-drop does not run functions)
import { handle } from '../../lib/ask-core.mjs';

export default async (request) => handle(request, process.env);

export const config = { path: '/api/ask' };
