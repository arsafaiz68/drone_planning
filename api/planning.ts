/** Vercel Function: GET/PUT /api/planning (lihat server/planningHandler.ts). */
import { handlePlanning } from '../server/planningHandler.js';

export function GET(req: Request) {
  return handlePlanning(req);
}

export function PUT(req: Request) {
  return handlePlanning(req);
}
