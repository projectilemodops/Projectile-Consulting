// Cloudflare Pages function: /api/diagnose
import { handleDiagnose } from '../../lib/diagnosis-core.mjs';
import { onCloudflare } from '../../lib/cloudflare.mjs';

export const onRequestPost = onCloudflare(handleDiagnose);
