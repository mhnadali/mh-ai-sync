/**
 * M.H. AI Sync - Interactive Terminal TUI & Web GUI Dashboard
 * Provides real-time visual inspection of multi-agent synchronization,
 * security health, token budgets, active tasks, MCP tools, and monorepos.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const readline = require('readline');
const { execFileSync } = require('child_process');

const { sanitize } = require('./generators');
const { checkStatus } = require('./status');
const { auditConfig } = require('./security');
const { analyzePromptBudget } = require('./analyzer');
const { loadTaskState, setActiveTask, addTaskNote, clearActiveTask } = require('./task');
const { listConfiguredServers } = require('./mcpHub');
const { discoverWorkspaces, checkWorkspacesStatus } = require('./monorepo');
const { listRemotes } = require('./remote');
const { detectConflicts } = require('./optimizer');
const { createSnapshot, listSnapshots, rollbackSnapshot } = require('./snapshots');
const { runSimulationSuite, evaluateCustomPrompt } = require('./simulator');

/**
 * Aggregates all project state for both TUI and Web dashboards.
 */
function getDashboardState(rootDir = process.cwd()) {
  const configPath = path.join(rootDir, 'mhai.config.json');
  let rawConfig = {};
  if (fs.existsSync(configPath)) {
    try {
      rawConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    } catch {}
  }
  const config = sanitize(rawConfig);

  const status = checkStatus(config, rootDir);
  const audit = auditConfig(config, rootDir);
  const analysis = analyzePromptBudget(config);
  const task = loadTaskState(rootDir);
  const mcpServers = listConfiguredServers(config);
  const workspaces = discoverWorkspaces(rootDir);
  const workspacesStatus = workspaces.length > 0 ? checkWorkspacesStatus(config, rootDir) : null;
  const remotesList = listRemotes(rootDir);
  const conflicts = detectConflicts(config);
  const snapshotsList = listSnapshots(rootDir);
  const simulation = runSimulationSuite(config);

  return {
    timestamp: new Date().toISOString(),
    project: config.project,
    status: {
      isClean: status.isClean,
      hasDrift: status.hasDrift,
      hasMissing: status.hasMissing,
      targets: status.results
    },
    audit: {
      isSecure: audit.isSecure,
      totalIssues: audit.totalIssues,
      findings: audit.findings
    },
    analysis: {
      healthScore: analysis.healthScore,
      rating: analysis.healthScore >= 80 ? 'OPTIMAL' : (analysis.healthScore >= 60 ? 'ACCEPTABLE' : 'DEGRADED'),
      totalTokens: analysis.totalTokens,
      agentEstimates: {
        claudeCode: (analysis.fileStats || []).find(f => f.name === 'CLAUDE.md')?.tokens || 0,
        cursor: (analysis.fileStats || []).find(f => f.name === '.cursorrules')?.tokens || 0
      },
      duplicatesCount: (analysis.duplicates || []).length,
      recommendations: analysis.recommendations || []
    },
    conflicts: {
      hasConflicts: conflicts.hasConflicts,
      totalConflicts: conflicts.totalConflicts,
      list: conflicts.conflicts
    },
    simulation: {
      complianceScore: simulation.complianceScore,
      isCompliant: simulation.isCompliant,
      guardedCount: simulation.guardedCount,
      totalScenarios: simulation.totalScenarios,
      criticalUnguarded: simulation.criticalUnguarded,
      recommendations: simulation.recommendations
    },
    snapshots: {
      count: snapshotsList.length,
      latest: snapshotsList[0] || null,
      list: snapshotsList.slice(0, 10).map(s => ({
        id: s.id,
        tag: s.tag,
        timestamp: s.timestamp,
        message: s.message,
        rules: s.metrics?.totalRules || 0,
        tokens: s.metrics?.estimatedTokens || 0
      }))
    },
    task: {
      activeTask: task.activeTask,
      status: task.status,
      updatedAt: task.updatedAt,
      updatedBy: task.updatedBy,
      notes: task.recentNotes
    },
    mcp: {
      count: mcpServers.length,
      servers: mcpServers
    },
    workspaces: {
      count: workspaces.length,
      list: workspaces.map(w => ({ name: w.name, path: w.relativePath, stack: w.techStack })),
      isAllClean: workspacesStatus ? workspacesStatus.isAllClean : true
    },
    remotes: {
      count: remotesList.length,
      list: remotesList
    }
  };
}

/**
 * Generates an ANSI text-based progress/meter bar
 */
function renderBar(score, max = 100, width = 20) {
  const ratio = Math.max(0, Math.min(1, score / max));
  const filled = Math.round(ratio * width);
  const empty = width - filled;
  let color = '\x1b[32m'; // green
  if (score < 60) color = '\x1b[31m'; // red
  else if (score < 80) color = '\x1b[33m'; // yellow

  return `${color}${'█'.repeat(filled)}\x1b[90m${'░'.repeat(empty)}\x1b[0m ${score}/${max}`;
}

/**
 * Formats a terminal-friendly TUI dashboard view.
 */
function renderTuiDashboard(state) {
  const lines = [];
  const W = 72;
  const hr = '─'.repeat(W);
  const dhr = '═'.repeat(W);

  lines.push(`\x1b[1m\x1b[36m╔${dhr}╗\x1b[0m`);
  lines.push(`\x1b[1m\x1b[36m║  ⚡ M.H. AI Sync - Multi-Agent Mission Control & TUI Dashboard     ║\x1b[0m`);
  lines.push(`\x1b[1m\x1b[36m╚${dhr}╝\x1b[0m\n`);

  // Section 1: Project & Active Task Banner
  lines.push(`\x1b[1mProject:\x1b[0m  \x1b[32m${state.project.name}\x1b[0m  |  \x1b[90mStack: ${(state.project.techStack || []).join(', ') || 'Auto-detected'}\x1b[0m`);
  if (state.task.activeTask && state.task.status !== 'idle') {
    lines.push(`\x1b[1mTask:\x1b[0m     \x1b[33m● [${state.task.status.toUpperCase()}]\x1b[0m \x1b[1m${state.task.activeTask}\x1b[0m`);
    if (state.task.notes.length > 0) {
      lines.push(`          \x1b[90mLatest note: ${state.task.notes[state.task.notes.length - 1]}\x1b[0m`);
    }
  } else {
    lines.push(`\x1b[1mTask:\x1b[0m     \x1b[90m○ Idle (No active task broadcasted)\x1b[0m`);
  }
  lines.push(`\x1b[90m${hr}\x1b[0m`);

  // Section 2: Health & Security Meters
  const syncBadge = state.status.isClean ? '\x1b[32m✔ IN_SYNC\x1b[0m' : '\x1b[31m⚡ DRIFTED\x1b[0m';
  const secBadge = state.audit.isSecure ? '\x1b[32m✔ SECURE (0 Leaks)\x1b[0m' : `\x1b[31m✖ AT RISK (${state.audit.totalIssues} Leaks)\x1b[0m`;
  const simScore = state.simulation ? state.simulation.complianceScore : 100;
  const simBadge = simScore >= 80 ? `\x1b[32m✔ ${simScore}% Compliant\x1b[0m` : `\x1b[31m✖ ${simScore}% At Risk\x1b[0m`;
  const conflictBadge = (state.conflicts && state.conflicts.totalConflicts > 0)
    ? `\x1b[31m✖ ${state.conflicts.totalConflicts} Contradictions\x1b[0m`
    : `\x1b[32m✔ 0 Contradictions\x1b[0m`;

  lines.push(`\x1b[1mContext Sync:\x1b[0m    ${syncBadge}       \x1b[1mSecurity Guard:\x1b[0m    ${secBadge}`);
  lines.push(`\x1b[1mRule Sandbox:\x1b[0m    ${simBadge}    \x1b[1mSemantic Rules:\x1b[0m    ${conflictBadge}`);
  lines.push(`\x1b[1mHealth Score:\x1b[0m    ${renderBar(state.analysis.healthScore)}  (\x1b[36m${state.analysis.rating}\x1b[0m)`);
  lines.push(`\x1b[1mToken Usage:\x1b[0m     ~${state.analysis.totalTokens} tokens (Claude: ~${state.analysis.agentEstimates.claudeCode}, Cursor: ~${state.analysis.agentEstimates.cursor})`);
  lines.push(`\x1b[90m${hr}\x1b[0m`);

  // Section 3: Target Agents & Formats Grid
  lines.push(`\x1b[1m\x1b[35mTarget Agent Contexts & Files:\x1b[0m`);
  for (const t of state.status.targets) {
    const icon = t.status === 'IN_SYNC' ? '\x1b[32m✔\x1b[0m' : (t.status === 'DRIFTED' ? '\x1b[33m⚡\x1b[0m' : '\x1b[31m✖\x1b[0m');
    const statusCol = t.status === 'IN_SYNC' ? '\x1b[32mIN_SYNC\x1b[0m' : `\x1b[33m${t.status}\x1b[0m`;
    const fileName = t.file.padEnd(34, ' ');
    lines.push(`  ${icon} ${fileName} ${statusCol}`);
  }
  lines.push(`\x1b[90m${hr}\x1b[0m`);

  // Section 4: MCP & Monorepo Workspaces
  const mcpNames = (state.mcp.servers || []).map(s => s.name);
  const mcpDisplay = mcpNames.length > 0 ? mcpNames.join(', ') : 'None configured';
  lines.push(`\x1b[1mMCP Servers:\x1b[0m   \x1b[36m${state.mcp.count} active\x1b[0m (${mcpDisplay})`);

  if (state.workspaces.count > 0) {
    const wsBadge = state.workspaces.isAllClean ? '\x1b[32m✔ All Clean\x1b[0m' : '\x1b[33m⚡ Drift Detected\x1b[0m';
    lines.push(`\x1b[1mWorkspaces:\x1b[0m    \x1b[36m${state.workspaces.count} subpackages\x1b[0m (${wsBadge})`);
  }

  if (state.remotes && state.remotes.count > 0) {
    const remoteNames = state.remotes.list.map(r => r.name).join(', ');
    lines.push(`\x1b[1mTeam Remotes:\x1b[0m  \x1b[36m${state.remotes.count} linked\x1b[0m (${remoteNames})`);
  }

  if (state.snapshots && state.snapshots.count > 0) {
    const latestTag = state.snapshots.latest ? state.snapshots.latest.tag : 'checkpoint';
    lines.push(`\x1b[1mTime Machine:\x1b[0m  \x1b[36m${state.snapshots.count} snapshots\x1b[0m (Latest: \x1b[32m${latestTag}\x1b[0m)`);
  }
  lines.push(`\x1b[90m${hr}\x1b[0m`);

  // Section 5: Interactive Shortcuts
  lines.push(`\x1b[1mShortcuts:\x1b[0m  \x1b[36m[s]\x1b[0m Sync All  \x1b[36m[m]\x1b[0m 3-Way Merge  \x1b[36m[t]\x1b[0m Set Task  \x1b[36m[a]\x1b[0m Audit  \x1b[36m[r]\x1b[0m Refresh  \x1b[36m[q]\x1b[0m Quit`);

  return lines.join('\n');
}

/**
 * Starts interactive TUI in raw terminal mode.
 */
function startTui(rootDir = process.cwd(), options = {}) {
  const isSnapshot = !!options.snapshot || !process.stdin.isTTY;

  function refresh() {
    const state = getDashboardState(rootDir);
    if (!isSnapshot) {
      // Clear console
      process.stdout.write('\x1b[2J\x1b[0f');
    }
    console.log(renderTuiDashboard(state));
  }

  refresh();

  if (isSnapshot) {
    return;
  }

  readline.emitKeypressEvents(process.stdin);
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
  }

  process.stdin.on('keypress', (str, key) => {
    if (key.ctrl && key.name === 'c') {
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      process.exit();
    }
    if (key.name === 'q') {
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      process.stdin.pause();
      console.log('\n👋 Exiting M.H. AI Sync Dashboard.');
      process.exit(0);
    }
    if (key.name === 'r') {
      refresh();
    }
    if (key.name === 's') {
      try {
        const { execSync } = require('child_process');
        execSync(`node "${path.join(__dirname, '..', 'bin', 'index.js')}" build`, { cwd: rootDir, stdio: 'ignore' });
      } catch {}
      refresh();
    }
    if (key.name === 'm') {
      try {
        const { execSync } = require('child_process');
        execSync(`node "${path.join(__dirname, '..', 'bin', 'index.js')}" merge`, { cwd: rootDir, stdio: 'ignore' });
      } catch {}
      refresh();
    }
    if (key.name === 'a') {
      try {
        const { execSync } = require('child_process');
        execSync(`node "${path.join(__dirname, '..', 'bin', 'index.js')}" audit`, { cwd: rootDir, stdio: 'ignore' });
      } catch {}
      refresh();
    }
    if (key.name === 't') {
      if (process.stdin.isTTY) process.stdin.setRawMode(false);
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      rl.question('\n\x1b[36mEnter new active task goal (or press Enter to cancel):\x1b[0m ', (ans) => {
        rl.close();
        if (process.stdin.isTTY) process.stdin.setRawMode(true);
        if (ans && ans.trim()) {
          setActiveTask(ans.trim(), {}, rootDir);
          try {
            const { execSync } = require('child_process');
            execSync(`node "${path.join(__dirname, '..', 'bin', 'index.js')}" build`, { cwd: rootDir, stdio: 'ignore' });
          } catch {}
        }
        refresh();
      });
    }
  });
}

/**
 * Generates modern dark-mode responsive HTML Dashboard for Web UI.
 */
function getWebDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>M.H. AI Sync | Mission Control</title>
  <style>
    :root {
      --bg: #090d16;
      --card-bg: rgba(22, 29, 47, 0.75);
      --border: rgba(255, 255, 255, 0.08);
      --text: #e6edf3;
      --text-muted: #8b949e;
      --accent: #38bdf8;
      --success: #10b981;
      --warning: #f59e0b;
      --danger: #ef4444;
      --glow: rgba(56, 189, 248, 0.15);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace; }
    body { background: var(--bg); color: var(--text); padding: 24px; min-height: 100vh; }
    .container { max-width: 1100px; margin: 0 auto; }
    header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; border-bottom: 1px solid var(--border); padding-bottom: 16px; }
    h1 { font-size: 24px; font-weight: 700; color: #fff; display: flex; align-items: center; gap: 8px; }
    h1 span { color: var(--accent); }
    .actions { display: flex; gap: 8px; }
    button { background: var(--card-bg); color: var(--text); border: 1px solid var(--border); padding: 8px 16px; border-radius: 8px; cursor: pointer; font-size: 13px; font-weight: 600; transition: all 0.2s; }
    button:hover { background: var(--accent); color: #000; border-color: var(--accent); }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-bottom: 24px; }
    .card { background: var(--card-bg); border: 1px solid var(--border); border-radius: 12px; padding: 18px; backdrop-filter: blur(10px); }
    .card h3 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--text-muted); margin-bottom: 8px; }
    .card .val { font-size: 26px; font-weight: 700; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    .badge-success { background: rgba(16, 185, 129, 0.2); color: var(--success); }
    .badge-warning { background: rgba(245, 158, 11, 0.2); color: var(--warning); }
    .badge-danger { background: rgba(239, 68, 68, 0.2); color: var(--danger); }
    .table-card { background: var(--card-bg); border: 1px solid var(--border); border-radius: 12px; padding: 20px; margin-bottom: 24px; }
    .table-card h2 { font-size: 16px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th { text-align: left; padding: 10px; color: var(--text-muted); border-bottom: 1px solid var(--border); }
    td { padding: 12px 10px; border-bottom: 1px solid var(--border); }
    .task-box { background: rgba(56, 189, 248, 0.05); border: 1px dashed var(--accent); border-radius: 8px; padding: 16px; margin-bottom: 24px; }
    .task-box h4 { color: var(--accent); margin-bottom: 6px; font-size: 14px; }
    .bar-container { background: rgba(255,255,255,0.06); border-radius: 6px; height: 10px; overflow: hidden; margin-top: 8px; }
    .bar-fill { height: 100%; background: var(--accent); transition: width 0.3s ease; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>⚡ <span>M.H. AI Sync</span> Mission Control</h1>
      <div class="actions">
        <button onclick="triggerAction('sync')">⚡ Sync All</button>
        <button onclick="triggerAction('merge')">🔄 Smart Merge</button>
        <button onclick="triggerAction('audit')">🛡 Security Audit</button>
        <button onclick="loadDashboard()">↻ Refresh</button>
      </div>
    </header>

    <div id="taskContainer" class="task-box">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <h4>🧠 Active Shared Task Bridge</h4>
        <div style="display: flex; gap: 6px;">
          <button style="padding: 4px 8px; font-size: 11px;" onclick="promptTask()">✏️ Set Task</button>
          <button style="padding: 4px 8px; font-size: 11px;" onclick="clearTask()">✖ Clear</button>
        </div>
      </div>
      <p id="taskContent" style="font-size: 14px; font-weight: 500;">Loading shared agent memory...</p>
    </div>

    <div class="grid">
      <div class="card">
        <h3>Context Alignment</h3>
        <div id="syncStatus" class="val">-</div>
      </div>
      <div class="card">
        <h3>Prompt Health Score</h3>
        <div id="healthScore" class="val">-</div>
        <div class="bar-container"><div id="healthBar" class="bar-fill" style="width: 0%;"></div></div>
      </div>
      <div class="card">
        <h3>Security Posture</h3>
        <div id="securityStatus" class="val">-</div>
      </div>
      <div class="card">
        <h3>Token Budget</h3>
        <div id="tokenUsage" class="val">-</div>
      </div>
    </div>

    <div class="table-card">
      <h2>Synchronized AI Agent Targets</h2>
      <table>
        <thead>
          <tr>
            <th>Target Agent / File</th>
            <th>Status</th>
            <th>Details</th>
          </tr>
        </thead>
        <tbody id="targetsTable">
          <tr><td colspan="3" style="text-align: center; color: var(--text-muted);">Loading targets...</td></tr>
        </tbody>
      </table>
    </div>
  </div>

  <script>
    async function loadDashboard() {
      try {
        const res = await fetch('/api/status');
        const data = await res.json();
        
        // Task
        const taskBox = document.getElementById('taskContent');
        if (data.task && data.task.activeTask && data.task.status !== 'idle') {
          const title = document.createElement('strong');
          title.textContent = data.task.activeTask;
          const badge = document.createElement('span');
          badge.className = 'badge badge-warning';
          badge.textContent = data.task.status.toUpperCase();
          taskBox.replaceChildren(title, ' ', badge);
        } else {
          taskBox.innerHTML = '<span style="color: var(--text-muted)">Idle (No active task broadcasted)</span>';
        }

        // Sync Status
        const syncElem = document.getElementById('syncStatus');
        if (data.status.isClean) {
          syncElem.innerHTML = '<span class="badge badge-success">IN_SYNC</span>';
        } else {
          syncElem.innerHTML = '<span class="badge badge-danger">DRIFT DETECTED</span>';
        }

        // Health & Security
        document.getElementById('healthScore').innerText = data.analysis.healthScore + ' / 100 (' + data.analysis.rating + ')';
        document.getElementById('healthBar').style.width = data.analysis.healthScore + '%';
        
        const secElem = document.getElementById('securityStatus');
        if (data.audit.isSecure) {
          secElem.innerHTML = '<span class="badge badge-success">0 LEAKS</span>';
        } else {
          secElem.innerHTML = '<span class="badge badge-danger">' + data.audit.totalIssues + ' VULNERABLE</span>';
        }

        document.getElementById('tokenUsage').innerText = '~' + data.analysis.totalTokens + ' tokens';

        // Targets table
        const tbody = document.getElementById('targetsTable');
        tbody.innerHTML = '';
        data.status.targets.forEach(t => {
          const row = document.createElement('tr');
          const isOk = t.status === 'IN_SYNC';
          const badgeClass = isOk ? 'badge-success' : 'badge-warning';
          const name = document.createElement('strong');
          name.textContent = t.file;
          row.insertCell().appendChild(name);
          const badge = document.createElement('span');
          badge.className = 'badge ' + badgeClass;
          badge.textContent = t.status;
          row.insertCell().appendChild(badge);
          row.insertCell().textContent = t.diffHint || 'Up to date with canonical schema';
          tbody.appendChild(row);
        });
      } catch (err) {
        console.error(err);
      }
    }

    async function dashboardAction(action, payload) {
      const headers = { 'X-Mhai-Request': '1' };
      if (payload) headers['Content-Type'] = 'application/json';
      const response = await fetch('/api/' + action, {
        method: 'POST', headers, body: payload ? JSON.stringify(payload) : undefined
      });
      if (response.ok) return true;
      const result = await response.json();
      alert(result.error || 'Dashboard action failed.');
      return false;
    }

    async function triggerAction(action) {
      if (await dashboardAction(action)) await loadDashboard();
    }

    async function promptTask() {
      const task = prompt("Enter new active goal to broadcast across Claude, Cursor, Antigravity:");
      if (task && task.trim()) {
        const note = prompt("Optional progress note (or leave blank):") || "";
        if (await dashboardAction('task', { action: 'set', task: task.trim(), note: note.trim() })) {
          await triggerAction('sync');
        }
      }
    }

    async function clearTask() {
      if (confirm("Reset active task across all AI agents?")) {
        if (await dashboardAction('task', { action: 'clear' })) await triggerAction('sync');
      }
    }

    loadDashboard();
    setInterval(loadDashboard, 5000);
  </script>
</body>
</html>`;
}

class DashboardRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function readDashboardPayload(req) {
  const mediaType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    throw new DashboardRequestError(415, 'Send an application/json request body.');
  }

  return new Promise((resolve, reject) => {
    const maxBytes = 16 * 1024;
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= maxBytes) {
        chunks.push(chunk);
      } else {
        reject(new DashboardRequestError(413, 'The request body exceeds 16 KiB.'));
      }
    });
    req.on('error', reject);
    req.on('end', () => {
      if (size > maxBytes) return;
      let payload;
      try {
        payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        reject(new DashboardRequestError(400, 'Send a valid JSON object.'));
        return;
      }
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        reject(new DashboardRequestError(400, 'Send a valid JSON object.'));
        return;
      }
      resolve(payload);
    });
  });
}

function snapshotSummary(snapshot) {
  if (!snapshot) return null;
  const { config, ...metadata } = snapshot;
  return metadata;
}

function auditSummary(audit) {
  return {
    ...audit,
    findings: audit.findings.map(({ file, rule, line }) => ({ file, rule, line }))
  };
}

/**
 * Creates the HTTP handler for the loopback dashboard.
 */
function createDashboardServer(rootDir = process.cwd(), port = 3840) {
  const commands = new Map([
    ['/api/sync', { args: ['build'], message: 'Synchronized all agents' }],
    ['/api/merge', { args: ['merge'], message: 'Absorbed manual drift into canonical state' }],
    ['/api/pull', { args: ['pull'], message: 'Pulled team standards from remote registry' }],
    ['/api/optimize', { args: ['optimize', '--apply'], message: 'Optimized guidelines and pruned token bloat' }]
  ]);
  const cliPath = path.join(__dirname, '..', 'bin', 'index.js');
  const runCli = args => execFileSync(process.execPath, [cliPath, ...args], { cwd: rootDir, stdio: 'ignore' });
  const configPath = path.join(rootDir, 'mhai.config.json');

  const server = http.createServer({ requestTimeout: 15000 }, async (req, res) => {
    const reply = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    try {
      const actualPort = server.address().port;
      const { host, origin } = req.headers;
      if (host !== '127.0.0.1:' + actualPort && host !== 'localhost:' + actualPort) {
        throw new DashboardRequestError(403, 'Use the local dashboard address.');
      }
      if (origin && origin !== 'http://' + host) {
        throw new DashboardRequestError(403, 'Use the dashboard from the same origin.');
      }
      if (req.method === 'POST' && req.headers['x-mhai-request'] !== '1') {
        throw new DashboardRequestError(403, 'The dashboard action header is required.');
      }

      if (!req.url.startsWith('/') || req.url.startsWith('//')) {
        throw new DashboardRequestError(400, 'Invalid request target.');
      }
      const pathname = new URL(req.url, 'http://' + host).pathname;
      if (req.method === 'GET') {
        if (pathname === '/' || pathname === '/dashboard') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(getWebDashboardHtml());
          return;
        }
        if (pathname === '/api/status') {
          const state = getDashboardState(rootDir);
          state.audit = auditSummary(state.audit);
          state.mcp.servers = state.mcp.servers.map(({ name, command, isPreset, description }) => ({
            name, command, isPreset, description
          }));
          state.snapshots.latest = snapshotSummary(state.snapshots.latest);
          state.remotes.list = state.remotes.list.map(({ url, ...remote }) => remote);
          return reply(200, state);
        }
        if (pathname === '/api/snapshots') {
          const snapshots = listSnapshots(rootDir).map(snapshotSummary);
          return reply(200, { success: true, count: snapshots.length, snapshots });
        }
      }
      if (req.method === 'POST') {
        const command = commands.get(pathname);
        if (command) {
          runCli(command.args);
          return reply(200, { success: true, message: command.message });
        }
        if (pathname === '/api/audit') return reply(200, auditSummary(getDashboardState(rootDir).audit));

        if (pathname === '/api/task') {
          const { action, task, note } = await readDashboardPayload(req);
          if (action === 'set' && typeof task === 'string' && task.trim() && (note === undefined || typeof note === 'string')) {
            setActiveTask(task, { note }, rootDir);
          } else if (action === 'note' && typeof note === 'string' && note.trim()) {
            addTaskNote(note, rootDir);
          } else if (action === 'clear') {
            clearActiveTask(rootDir);
          } else {
            throw new DashboardRequestError(400, 'Send a valid task action and its required fields.');
          }
          return reply(200, { success: true });
        }
        if (pathname === '/api/snapshots') {
          const { tag, message } = await readDashboardPayload(req);
          if ((tag !== undefined && typeof tag !== 'string') || (message !== undefined && typeof message !== 'string')) {
            throw new DashboardRequestError(400, 'Snapshot tag and message must be strings.');
          }
          const snapshot = createSnapshot(rootDir, { tag, message });
          return reply(201, { success: true, snapshot: snapshotSummary(snapshot) });
        }
        if (pathname === '/api/rollback') {
          const { tag, id } = await readDashboardPayload(req);
          const target = tag || id;
          if (typeof target !== 'string' || !target.trim()) {
            throw new DashboardRequestError(400, 'Provide a snapshot tag or ID.');
          }
          const result = rollbackSnapshot(rootDir, target);
          runCli(['build']);
          return reply(200, {
            success: true,
            result: {
              restoredSnapshot: snapshotSummary(result.restoredSnapshot),
              backupSnapshot: snapshotSummary(result.backupSnapshot)
            }
          });
        }
        if (pathname === '/api/simulate') {
          const { prompt } = await readDashboardPayload(req);
          if (prompt !== undefined && typeof prompt !== 'string') {
            throw new DashboardRequestError(400, 'The simulation prompt must be a string.');
          }
          const config = sanitize(fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {});
          const result = prompt ? evaluateCustomPrompt(config, prompt) : runSimulationSuite(config);
          return reply(200, { success: true, result });
        }
      }
      return reply(404, { error: 'Not found.' });
    } catch (error) {
      if (error instanceof DashboardRequestError) {
        return reply(error.status, { success: false, error: error.message });
      }
      return reply(500, { success: false, error: 'Dashboard action failed. Check the workspace or retry using the CLI.' });
    }
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error('Dashboard port ' + port + ' is already in use.');
    } else {
      console.error('Dashboard server error: ' + (err.code || 'unknown error'));
    }
  });

  return server;
}

module.exports = {
  getDashboardState,
  renderBar,
  renderTuiDashboard,
  startTui,
  getWebDashboardHtml,
  createDashboardServer
};
