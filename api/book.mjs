// Vercel serverless function: POST /api/book
import { handleBook } from '../lib/booking.mjs';

export async function POST(request) {
  return handleBook(request, process.env);
}

export async function GET(request) {
  return handleBook(request, process.env);
}
