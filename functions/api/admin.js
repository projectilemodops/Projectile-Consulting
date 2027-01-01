// Cloudflare Pages function: /api/admin
import { handleAdmin } from '../../lib/admin-core.mjs';
import { onCloudflare } from '../../lib/cloudflare.mjs';

export const onRequestPost = onCloudflare(handleAdmin);
