import { exportFile } from "@vision/holo/store";
import { currentUser, db } from "@/lib/server/db";
import { projectOwner } from "@/lib/server/views";

export const dynamic = "force-dynamic";

/** Downloads a file HOLO made (PDF, DOCX or the Markdown ZIP). Only the project's owner can (D15). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; exportId: string }> }) {
  const { id, exportId } = await params;
  const user = await currentUser();
  if (!/^[0-9a-f-]{36}$/.test(id) || !/^[0-9a-f-]{36}$/.test(exportId) || (await projectOwner(id)) !== user.id) return new Response("Not found", { status: 404 });
  const f = await exportFile(db(), id, exportId);
  if (!f) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(f.bytes), {
    headers: {
      "content-type": f.mime,
      "content-length": String(f.bytes.length),
      "content-disposition": `attachment; filename="${f.filename.replace(/[^\w.-]/g, "_")}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
