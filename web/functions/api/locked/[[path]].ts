// GET /api/locked/<path>: Cloudflare Pages runs this for every address under /api/locked/. The member
// files and the blocks of access-levels.json are packed into it by `pnpm build` (scripts/pack-locked-data.ts),
// so they are bundled with the function on upload and are never static files of the site.
import { answerLocked, type LockedEnv } from "../../../lib/locked-function.ts";
import { blocks, files } from "../../../.locked-data/index.js";

export const onRequest = (context: { request: Request; env: LockedEnv }): Promise<Response> =>
  answerLocked(context.request, context.env, { files, blocks });
