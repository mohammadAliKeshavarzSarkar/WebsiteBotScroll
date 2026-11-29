export function redirectWithinSite(path: string, status: 303 | 307 = 303): Response {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) {
    throw new TypeError("Redirect destination must be an app path");
  }
  return new Response(null, { status, headers: { Location: path } });
}
