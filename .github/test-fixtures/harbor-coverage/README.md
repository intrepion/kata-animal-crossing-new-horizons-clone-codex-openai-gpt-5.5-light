# Harbor Sprout coverage

This opt-in report merges the existing island simulation and real localhost Chromium smoke checks with inventory, loan, crafting, movement boundaries, startup errors, save recovery, and player-preference edge cases. It instruments all four authored runtime TypeScript files in a temporary copy of the current commit, leaving the checkout and deployed bundle unchanged. The Verify game workflow also runs this report in an informational pull-request step; that step does not gate merging or deployment.

From the repository root, with Node 24+, Git, tar, and a Playwright Chromium installation:

```sh
npm ci
npm ci --prefix .github/test-fixtures/harbor-coverage --ignore-scripts
npx playwright install chromium --only-shell
node .github/test-fixtures/harbor-coverage/report.cjs
```

Set `HARBOR_CHROMIUM` to an existing Chromium executable to opt into using a system browser instead. The checks run only on localhost and do not run the repository's separate file-launch test. Coverage is informational, not a threshold or deployment gate.
