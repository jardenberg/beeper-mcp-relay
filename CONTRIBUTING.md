# Contributing

Open an issue describing the problem and expected behavior before undertaking a large change. Use synthetic fixtures and remove private account data from reports.

Use Node.js 22 or later. Run `npm ci`, `npm run check`, and `npm pack --dry-run`. Keep the tool contract backward compatible. Explain catalog or authentication changes and include focused regression checks. Bump `package.json` and update `CHANGELOG.md` in the same release. The build generates the runtime version from the package version.

Keep the macOS agent independent of cloud SDKs. Use supported Beeper CLI interfaces. Do not expose arbitrary commands, caller-selected URLs, or credential extraction.

Submit pull requests with the problem, resulting behavior and relevant checks.
