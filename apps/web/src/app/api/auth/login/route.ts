import { InvalidCredentials, loginOwner, type AuthStore } from "../../../../lib/auth";
import { getAuthStore } from "../../../../lib/server-auth-store";
import { redirectWithinSite } from "../../../../lib/same-origin-redirect";

export async function handleLogin(request: Request, store: AuthStore): Promise<Response> {
  const form = await request.formData();
  const email = form.get("email");
  const password = form.get("password");
  if (typeof email !== "string" || typeof password !== "string") {
    return Response.json({ error: "Email and password are required" }, { status: 400 });
  }

  try {
    const plainHttpDev = process.env.NODE_ENV === "development" && new URL(request.url).protocol === "http:";
    const session = await loginOwner({ email, password }, store, undefined, { secureCookie: !plainHttpDev });
    const response = redirectWithinSite("/sites");
    response.headers.set("Set-Cookie", session.cookie);
    return response;
  } catch (error) {
    if (error instanceof InvalidCredentials) {
      return Response.json({ error: error.message }, { status: 401 });
    }
    throw error;
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleLogin(request, getAuthStore());
}
