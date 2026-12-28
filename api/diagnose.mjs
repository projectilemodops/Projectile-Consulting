// Vercel serverless function: POST /api/diagnose
import { handleDiagnose } from '../lib/diagnosis-core.mjs';

export async function POST(request) {
  return handleDiagnose(request, process.env);
}
