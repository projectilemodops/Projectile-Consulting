// Netlify function: POST /api/diagnose
import { handleDiagnose } from '../../lib/diagnosis-core.mjs';

export default async (request) => handleDiagnose(request, process.env);

export const config = { path: '/api/diagnose' };
