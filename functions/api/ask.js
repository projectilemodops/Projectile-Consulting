// Cloudflare Pages function: /api/ask
import { handle } from '../../lib/ask-core.mjs';
import { onCloudflare } from '../../lib/cloudflare.mjs';

export const onRequestPost = onCloudflare(handle);
