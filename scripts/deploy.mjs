// One-command deploy: push HEAD to origin/main, trigger the Pages workflow, wait for it, and confirm the live site serves this build.
// (GitHub did not start the workflow from push events on this repo, so the workflow is dispatched explicitly; a push trigger and an hourly cron stay in the workflow as backups.)
import { execSync } from 'node:child_process';
const REPO = 'zhabMS/redmond-defense', LIVE = 'https://zhabms.github.io/redmond-defense/';
const sh = (c) => execSync(c, { stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
const rev = sh('git rev-parse --short HEAD');
console.log('pushing', rev);
sh('git push origin HEAD:main');
// the pre-push hook (npm run hooks) also dispatches; a second dispatch is harmless (the workflow cancels the older run)
sh(`gh workflow run pages.yml --repo ${REPO} --ref main`);
await new Promise((r) => setTimeout(r, 6000));
const runId = sh(`gh run list --repo ${REPO} --workflow pages.yml --limit 1 --json databaseId --jq ".[0].databaseId"`);
console.log('waiting for run', runId);
try { sh(`gh run watch ${runId} --repo ${REPO} --exit-status`); } catch { console.error('deploy run failed'); process.exit(1); }
for (let i = 0; i < 20; i++) {
  const live = await fetch(LIVE + 'version.txt?t=' + Date.now()).then((r) => r.text()).catch(() => '');
  console.log('live:', live.trim());
  if (live.startsWith(rev)) { console.log('OK: live site is on', rev); process.exit(0); }
  await new Promise((r) => setTimeout(r, 5000));
}
console.error('live site did not update to', rev); process.exit(1);
