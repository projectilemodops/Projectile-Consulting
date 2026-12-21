// Netlify function: POST /api/book
import { handleBook } from '../../lib/booking.mjs';

export default async (request) => handleBook(request, process.env);

export const config = { path: '/api/book' };
