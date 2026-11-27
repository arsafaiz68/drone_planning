/** Netlify Function: GET/PUT /api/planning (lihat server/planningHandler.ts). */
import { handlePlanning } from '../../server/planningHandler.ts';

export default (req: Request) => handlePlanning(req);
