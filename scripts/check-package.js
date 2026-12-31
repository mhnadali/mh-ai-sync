const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { name, version } = require('../package.json');

const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'mhai-package-'));
const installed = path.join(temp, 'installed');
const workspace = path.join(temp, 'workspace');

function npm(args) {
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, npm_config_cache: path.join(temp, 'cache') }
  });
}

function runCli(alias, ...args) {
  const bin = path.join(installed, 'node_modules', '.bin');
  const options = { cwd: workspace, encoding: 'utf8' };
  if (process.platform === 'win32') {
    const pathKey = Object.keys(process.env).find(key => key.toLowerCase() === 'path') || 'Path';
    const env = { ...process.env, [pathKey]: `${bin}${path.delimiter}${process.env[pathKey] || ''}` };
    return execFileSync(process.env.ComSpec, ['/d', '/c', `${alias}.cmd`, ...args], { ...options, env });
  }
  return execFileSync(path.join(bin, alias), args, options);
}

try {
  fs.mkdirSync(installed);
  fs.mkdirSync(workspace);
  const [packed] = JSON.parse(npm(['pack', '--json', '--ignore-scripts', '--pack-destination', temp]));
  assert.equal(packed.name, name);
  assert.equal(packed.version, version);
  assert.ok(packed.files.some(file => file.path === 'bin/index.js'));
  npm(['install', '--prefix', installed, '--offline', '--ignore-scripts', '--no-audit', '--no-fund', path.join(temp, packed.filename)]);

  for (const alias of ['mhai', 'mh-ai-sync']) {
    assert.ok(runCli(alias, 'help').includes(version), `${alias} displays the package version`);
  }
  runCli('mhai', 'init');
  runCli('mhai', 'build');
  runCli('mh-ai-sync', 'status', '--check');
  console.log(`Verified ${packed.filename} with both CLI aliases.`);
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
