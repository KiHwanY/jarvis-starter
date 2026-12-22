import { runDeleteMemory } from "../../../../server/memories";
import { createMemoryDeps } from "../../../../server/memories-deps";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  return runDeleteMemory(req, (await params).id, createMemoryDeps());
}
