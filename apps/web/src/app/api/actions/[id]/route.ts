import { runAction } from "../../../../server/actions";
import { createActionDeps } from "../../../../server/actions-deps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return runAction(req, (await params).id, createActionDeps());
}
