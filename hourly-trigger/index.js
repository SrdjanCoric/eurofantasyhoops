// Starts the "scheduled" workflow on main through GitHub's workflow_dispatch API.
// The workflow itself decides what is due; this only replaces GitHub's unreliable timer.
const URL =
  "https://api.github.com/repos/SrdjanCoric/eurofantasyhoops/actions/workflows/scheduled.yml/dispatches";

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(start(env));
  },
};

async function start(env) {
  if (!env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN secret is not set");
  const response = await fetch(URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "efh-hourly-trigger",
    },
    body: JSON.stringify({ ref: "main" }),
  });
  // 204 means GitHub queued the run. Anything else is logged (status only, never the token)
  // and thrown so the Worker's cron history shows the failure.
  if (response.status !== 204) {
    throw new Error(`GitHub refused the dispatch: HTTP ${response.status}`);
  }
}
