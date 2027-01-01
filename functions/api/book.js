// Cloudflare Pages function: /api/book
import { handleBook } from '../../lib/booking.mjs';
import { onCloudflare } from '../../lib/cloudflare.mjs';

export const onRequestGet = onCloudflare(handleBook);
export const onRequestPost = onCloudflare(handleBook);
