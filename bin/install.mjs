#!/usr/bin/env node
// installer - copies the skill for each agent, asks for url/token if missing, then tests the connection
// flags: --claude-only, --agents-only
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, appendFileSync, existsSync, chmodSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import readline from 'node:readline';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EXAMPLE_URL = 'https://yourcompany.youtrack.cloud';
const IS_WIN = process.platform === 'win32';
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skill');
const claudeDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');

// claude code has its own folder, everyone else (codex, gemini, copilot, opencode...) reads ~/.agents/skills
const TARGETS = [
    { dir: path.join(claudeDir, 'skills', 'youtrack'), agents: 'Claude Code', skip: process.argv.includes('--agents-only') },
    { dir: path.join(os.homedir(), '.agents', 'skills', 'youtrack'), agents: 'Codex, Gemini CLI, GitHub Copilot, OpenCode and other Agent Skills tools',
        skip: process.argv.includes('--claude-only') },
].filter(t => !t.skip);
if (!TARGETS.length) { console.error('Nothing to install: --claude-only and --agents-only exclude each other.'); process.exit(2); }

const skillSrc = readFileSync(path.join(src, 'SKILL.md'), 'utf8');
for (const t of TARGETS) {
    // forward slashes so the path works in every shell
    t.yt = path.join(t.dir, 'yt.mjs').split(path.sep).join('/');
    mkdirSync(t.dir, { recursive: true });
    copyFileSync(path.join(src, 'yt.mjs'), path.join(t.dir, 'yt.mjs'));
    writeFileSync(path.join(t.dir, 'SKILL.md'), skillSrc.replaceAll('{{YT}}', t.yt));
    console.log(`\u2713 Installed the YouTrack skill to ${t.dir}  (${t.agents})`);
}
console.log('');
const ytPath = TARGETS[0].yt;

const runYt = (...args) => execFileSync(process.execPath, [ytPath, ...args], { encoding: 'utf8' });
const isSet = (name) => runYt('envcheck').includes(`${name}: set`);

function ask(question, { hidden = false } = {}) {
    if (hidden) return askMasked(question);
    return new Promise((resolve) => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
        rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); });
    });
}

// token prompt: prints * per char, otherwise people think the paste didn't work
function askMasked(question) {
    return new Promise((resolve) => {
        const stdin = process.stdin;
        process.stdout.write(question);
        stdin.setRawMode(true);
        stdin.resume();
        stdin.setEncoding('utf8');
        let value = '';
        const onData = (chunk) => {
            for (const ch of chunk) {
                if (ch === '\r' || ch === '\n') {
                    stdin.setRawMode(false);
                    stdin.pause();
                    stdin.removeListener('data', onData);
                    process.stdout.write('\n');
                    resolve(value.trim());
                    return;
                }
                if (ch === '\u0003') { process.stdout.write('\n'); process.exit(130); }
                if (ch === '\u0008' || ch === '\u007f') {
                    if (value.length) { value = value.slice(0, -1); process.stdout.write('\b \b'); }
                    continue;
                }
                if (ch < ' ') continue;
                value += ch;
                process.stdout.write('*');
            }
        };
        stdin.on('data', onData);
    });
}

// mac/linux: apps started from the dock or an IDE don't load .zshrc, so also keep the values here
// (same path as in yt.mjs)
const CONFIG_FILE = path.join(os.homedir(), '.config', 'youtrack-skill', 'config.json');

function saveToConfigFile(name, value) {
    let cfg = {};
    try { cfg = JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) || {}; } catch { /* new file */ }
    cfg[name] = value;
    mkdirSync(path.dirname(CONFIG_FILE), { recursive: true, mode: 0o700 });
    writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2) + '\n', { mode: 0o600 });
    chmodSync(CONFIG_FILE, 0o600);   // in case the file was already there
}

function shellProfile() {
    const home = os.homedir();
    const shell = path.basename(process.env.SHELL || '');
    if (shell === 'fish') {
        return { file: path.join(home, '.config', 'fish', 'conf.d', 'youtrack-skill.fish'),
            line: (n, v) => `set -gx ${n} '${v.replace(/(['\\])/g, '\\$1')}'`, re: (n) => `^set -gx ${n} .*$` };
    }
    const sh = { line: (n, v) => `export ${n}="${v.replace(/(["\\$`])/g, '\\$1')}"`, re: (n) => `^export ${n}=.*$` };
    if (shell === 'zsh') return { file: path.join(home, '.zshrc'), ...sh };
    // bash on mac is a login shell -> .bash_profile
    if (shell === 'bash') return { file: path.join(home, process.platform === 'darwin' ? '.bash_profile' : '.bashrc'), ...sh };
    return { file: path.join(home, '.profile'), ...sh };
}

let savedAny = false;
function save(name, value) {
    process.env[name] = value;
    savedAny = true;
    if (IS_WIN) {
        execFileSync('setx', [name, value], { stdio: 'ignore' });
        return;
    }
    saveToConfigFile(name, value);
    // and the shell profile, for normal terminals
    const { file, line, re } = shellProfile();
    const newLine = line(name, value);
    const cur = existsSync(file) ? readFileSync(file, 'utf8') : '';
    const rx = new RegExp(re(name), 'm');
    mkdirSync(path.dirname(file), { recursive: true });
    if (rx.test(cur)) writeFileSync(file, cur.replace(rx, () => newLine));   // fn so $& in the value isn't treated as a pattern
    else appendFileSync(file, `\n${newLine}\n`);
}

const interactive = process.stdin.isTTY && process.stdout.isTTY;
let needUrl = !isSet('YOUTRACK_URL');
let needToken = !isSet('YOUTRACK_API_TOKEN');

if ((needUrl || needToken) && interactive) {
    console.log('One-time setup (saved for your user account; the token is never shown):\n');
    if (needUrl) {
        console.log('  Address: the one you open YouTrack with in the browser, e.g.');
        console.log(`    ${EXAMPLE_URL}  |  https://yourcompany.myjetbrains.com/youtrack  |  http://youtrack.internal:8080`);
        const url = await ask('  YouTrack address (or press Enter to skip): ');
        if (url) save('YOUTRACK_URL', url.replace(/\/+$/, '').replace(/\/api$/, ''));
    }
    if (needToken) {
        console.log('  Token: YouTrack > your avatar > Profile > Account Security > New token (scope YouTrack)');
        console.log('  Paste it with right-click or Ctrl+V; you will see * for each character, then press Enter.');
        const t = await ask('  Paste your token (starts with perm:): ', { hidden: true });
        if (t) save('YOUTRACK_API_TOKEN', t);
    }
    console.log('');
}

let status = runYt('check');
// wrong token is the common first-run mistake, give one more try
if (interactive && /token was rejected|no YouTrack scope/.test(status)) {
    console.log(status.trim().split('\n').pop() + '\n');
    const t = await ask('  Paste a valid token (or press Enter to skip): ', { hidden: true });
    if (t) { save('YOUTRACK_API_TOKEN', t); status = runYt('check'); }
}
console.log(status.trim());

if (status.includes('STATUS: READY')) {
    console.log('\nAll set. Start it from your AI agent (restart the agent if the skill is not listed yet):');
    console.log('  Claude Code: /youtrack      GitHub Copilot: /youtrack      Codex: $youtrack');
    console.log('  Gemini CLI, OpenCode and others: just ask, e.g. "show youtrack issue PROJ-12"');
} else if (status.includes('SETUP NEEDED')) {
    console.log('\nRun this installer in a terminal to be asked for the missing values, or set them yourself:');
    console.log(IS_WIN ? `  setx YOUTRACK_URL "${EXAMPLE_URL}"\n  setx YOUTRACK_API_TOKEN "perm:..."`
        : `  export YOUTRACK_URL="${EXAMPLE_URL}"\n  export YOUTRACK_API_TOKEN="perm:..."   (in your shell profile, e.g. ~/.zshrc)`);
}
if (!IS_WIN && savedAny) {
    console.log(`Saved to ${CONFIG_FILE} (only your user can read it) and ${shellProfile().file}.`);
}
