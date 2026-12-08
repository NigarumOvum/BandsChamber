import { errorResponse, jsonResponse, parseJsonBody } from "@/lib/api";
import { requireApiUser } from "@/lib/auth";
import { getDawProject, saveDawProject } from "@/lib/music/db";
import type { MusicDawProjectScope } from "@/lib/music/types";

function parseScope(typeValue: unknown, idValue: unknown): MusicDawProjectScope | null {
  if (typeValue !== "solo" && typeValue !== "band" && typeValue !== "song") {
    return null;
  }
  if (idValue !== undefined && typeof idValue !== "string") {
    return null;
  }
  if (typeValue !== "solo" && !idValue) {
    return null;
  }
  return {
    type: typeValue,
    ...(typeof idValue === "string" ? { id: idValue } : {}),
  };
}

function getErrorStatus(message: string) {
  if (message === "Unauthorized") return 401;
  if (message.includes("not found") || message.includes("access denied")) return 404;
  if (message.includes("permission")) return 403;
  return 400;
}

export async function GET(request: Request) {
  try {
    const user = await requireApiUser(request);
    const url = new URL(request.url);
    const scope = parseScope(url.searchParams.get("scopeType"), url.searchParams.get("scopeId") ?? undefined);
    if (!scope) return errorResponse("Invalid DAW project scope", 400);
    const project = await getDawProject(user.id, scope);
    return jsonResponse({ project });
  } catch (error) {
    const message = (error as Error).message || "Failed to load DAW project";
    return errorResponse(message, getErrorStatus(message));
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireApiUser(request);
    const body = await parseJsonBody<Record<string, unknown>>(request, {});
    const scope = parseScope(body.scopeType, body.scopeId);
    if (!scope) return errorResponse("Invalid DAW project scope", 400);
    if (typeof body.title !== "string") return errorResponse("DAW project title is required", 400);
    const project = await saveDawProject(user.id, {
      ...scope,
      title: body.title,
      content: body.content,
    });
    if (!project) throw new Error("DAW project could not be saved");
    return jsonResponse({ project });
  } catch (error) {
    const message = (error as Error).message || "Failed to save DAW project";
    return errorResponse(message, getErrorStatus(message));
  }
}
