import { errorResponse, jsonResponse, parseJsonBody } from "@/lib/api";
import {
  registerUser,
  requireAdminApiUser,
  setRegisteredUserActive,
  updateRegisteredUserProfile,
} from "@/lib/auth";

function respondWithError(error: unknown, fallback: string) {
  const message = (error as Error).message || fallback;
  const status = message === "Forbidden" ? 403 : message === "Unauthorized" ? 401 : 400;
  return errorResponse(message, status);
}

export async function POST(request: Request) {
  try {
    await requireAdminApiUser(request);
    const body = await parseJsonBody<{
      name?: string | null;
      email?: string;
      password?: string;
    }>(request, {});

    const result = await registerUser({
      name: body.name,
      email: body.email || "",
      password: body.password || "",
    });

    return jsonResponse({
      user: result.user,
      verificationUrl: result.verificationUrl,
    }, 201);
  } catch (error) {
    return respondWithError(error, "Failed to create user");
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireAdminApiUser(request);
    const body = await parseJsonBody<{ userId?: string; name?: string | null }>(request, {});
    const userId = body.userId || "";

    if (!userId) {
      throw new Error("User is required");
    }

    if ("isActive" in body) {
      if (typeof body.isActive !== "boolean") {
        throw new Error("User status is invalid");
      }

      await setRegisteredUserActive({
        targetUserId: userId,
        isActive: body.isActive,
        actingUserId: admin.id,
      });
      return jsonResponse({ ok: true });
    }

    if (!("name" in body)) {
      throw new Error("Name is required");
    }
    const name = typeof body.name === "string" ? body.name : null;
    await updateRegisteredUserProfile({
      targetUserId: userId,
      name,
      actingUserId: admin.id,
    });

    return jsonResponse({ ok: true });
  } catch (error) {
    return respondWithError(error, "Failed to update user");
  }
}
