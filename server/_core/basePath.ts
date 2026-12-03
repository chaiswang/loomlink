export function normalizeServerBasePath(value: string | undefined): string {
  if (!value || value === "/") return "";
  const clean = value.trim().replace(/^\/+|\/+$/g, "");
  if (
    !clean ||
    clean
      .split("/")
      .some(
        part =>
          part === "." || part === ".." || !/^[A-Za-z0-9._~-]+$/.test(part)
      )
  )
    throw new Error("Invalid MARKETMATE_BASE_PATH");
  return `/${clean}`;
}

export function getServerBasePath(
  env: NodeJS.ProcessEnv = process.env
): string {
  return normalizeServerBasePath(env.MARKETMATE_BASE_PATH);
}

export function stripApplicationBasePath(
  requestUrl: string,
  basePath: string
): string {
  if (!basePath) return requestUrl;
  const pathname = requestUrl.split("?", 1)[0];
  if (pathname !== basePath && !pathname.startsWith(`${basePath}/`))
    return requestUrl;
  const remainder = requestUrl.slice(basePath.length);
  return !remainder || remainder.startsWith("?") ? `/${remainder}` : remainder;
}
