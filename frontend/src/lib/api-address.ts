type Env = Record<string, string | undefined>;

interface RelatedProject {
  preview?: { branch?: string };
}

/** The API preview built from the same branch. Vercel fills this in for "relatedProjects" of vercel.json. */
function relatedPreview(env: Env): string | undefined {
  if (env.VERCEL_ENV !== "preview" || !env.VERCEL_RELATED_PROJECTS) return undefined;
  const [api] = JSON.parse(env.VERCEL_RELATED_PROJECTS) as RelatedProject[];
  return api?.preview?.branch && `https://${api.preview.branch}`;
}

/** Where next.config.ts forwards /api. Fixed when the web app is built. */
export function apiAddress(env: Env = process.env): string {
  const address = relatedPreview(env) || env.INTERNAL_API_URL || env.NEXT_PUBLIC_BACKEND_URL;
  // Without this, an online web app would look for the API on its own machine and only fail later.
  if (!address && env.VERCEL) throw new Error("INTERNAL_API_URL must hold the address of the API project");
  return (address || "http://localhost:8001").replace(/\/$/, "");
}

/** The commit that is running: RELEASE_VERSION from the deploy command, or what Vercel knows from Git. */
export function releaseVersion(env: Env = process.env): string {
  return (env.RELEASE_VERSION || env.VERCEL_GIT_COMMIT_SHA || "unknown").slice(0, 12);
}
