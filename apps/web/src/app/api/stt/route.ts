import { runStt } from "../../../server/voice";
import { createVoiceDeps } from "../../../server/voice-deps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: Request): Promise<Response> {
  return runStt(req, createVoiceDeps());
}
