# Contributing to M.H. AI Sync

Bug reports, small fixes, documentation improvements, and compatibility examples are welcome. Open an issue to discuss a new integration, configuration format, or change to existing CLI behavior.

## Set up the project

You need Git and Node.js 18 or later. Node.js 22 or 24 is recommended for development. The project has no runtime dependencies.

```sh
git clone https://github.com/mhnadali/mh-ai-sync.git
cd mh-ai-sync
npm test
node bin/index.js status --check
node bin/index.js audit --strict
npm run test:package
```

Run individual suites with `node test_phase10.js` or another `test*.js` file. For tests that generate agent files, use a temporary workspace with synthetic data. The generated instructions tracked in this repository come from `mhai.config.json`. Update the canonical file and regenerate the outputs when changing its instructions.

## Submit a change

1. Fork the repository, create a branch, and stay current with `main`.
2. Keep the change focused and cover new behavior or the reported regression. For a format change, include a minimal fixture and review the generated output.
3. Run the relevant checks above. Update the README when setup, commands, or public behavior changes.
4. Open a pull request against `main`. Describe how to verify the change and link the issue if one exists. Follow the [code of conduct](CODE_OF_CONDUCT.md).

Never include credentials, private project instructions, or unsanitized logs in contributions. Follow the [security policy](SECURITY.md) for sensitive findings.
