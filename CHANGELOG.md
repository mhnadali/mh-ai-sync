# Changelog

## 2.5.1

### Fixed

- Synchronization now stops before writing agent files when `mhai.config.json` is invalid or unreadable. Read-only reports no longer create project configuration.
- The initial build uses the same configuration it saves, so a subsequent status check compares the generated files against the actual source of truth.
- The web dashboard listens on IPv4 loopback and validates origins, action headers, and JSON payloads. Local API clients should send `X-Mhai-Request: 1` for `POST` actions.
- Dashboard responses omit stored snapshot configurations and MCP environment values, and the UI displays workspace content as text.

### Project and packaging

- Added contributor, support, conduct, and security guidance, plus GitHub issue and pull request templates.
- Added Windows and Linux CI with Node.js 22 and 24, a Node.js 18 compatibility job, and a tarball installation test covering `mhai` and `mh-ai-sync`.

Install the tarball from this release with `npm install --global ./mh-ai-sync-2.5.1.tgz`. Run `mhai status --check` in an existing workspace to check its outputs after upgrading.
