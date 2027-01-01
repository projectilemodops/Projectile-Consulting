// Cloudflare Pages function: /api/chat
import { handleChat } from '../../lib/chat-core.mjs';
import { onCloudflare } from '../../lib/cloudflare.mjs';

export const onRequestPost = onCloudflare(handleChat);
