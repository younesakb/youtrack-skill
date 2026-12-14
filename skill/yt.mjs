#!/usr/bin/env node
// small youtrack api helper used by the skill
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const COMMANDS = ['envcheck', 'check', 'projects', 'newproject', 'fields', 'get', 'create', 'update', 'comment', 'link'];
const USAGE = 'Usage: yt.mjs <check|projects|newproject|fields|get|create|update|comment|link> [--id X] [--project P] ' +
    '[--summary S] [--name N] [--description D|--description-file F] [--command Q] [--text T|--text-file F] ' +
    '[--deployed-to W] [--commit C] [--dry-run]';
const IS_WIN = process.platform === 'win32';

// don't use process.exit() after a fetch: on windows node crashes with a libuv assertion (exit 127)
// while the keep-alive socket closes. throw instead and set exitCode
class Exit extends Error {
    constructor(code) { super(`exit ${code}`); this.code = code; }
}
process.on('uncaughtException', (e) => {
    if (e instanceof Exit) { process.exitCode = e.code; return; }
    process.stderr.write(`${e?.stack || e}\n`);
    process.exitCode = 1;
});

function quit(code = 0) {
    throw new Exit(code);
}

function fail(msg, code = 1) {
    process.stderr.write(msg + '\n');
    quit(code);
}

let parsed;
try {
    parsed = parseArgs({
        allowPositionals: true,
        options: {
            id: { type: 'string' }, project: { type: 'string' }, summary: { type: 'string' }, name: { type: 'string' },
            description: { type: 'string' }, 'description-file': { type: 'string' },
            command: { type: 'string' }, text: { type: 'string' }, 'text-file': { type: 'string' },
            'deployed-to': { type: 'string' }, commit: { type: 'string' }, 'dry-run': { type: 'boolean' },
        },
    });
} catch (e) {
    fail(e.message + '\n' + USAGE, 2);
}
const opt = parsed.values;
const cmd = parsed.positionals[0];
const dryRun = !!opt['dry-run'];
if (!COMMANDS.includes(cmd)) fail(USAGE, 2);

// mac/linux fallback, written by the installer. needed when the agent was started from the dock
// or an IDE and never loaded .zshrc (same path as in install.mjs)
const CONFIG_FILE = path.join(os.homedir(), '.config', 'youtrack-skill', 'config.json');
let fileConfig;
function readConfigFile() {
    if (fileConfig === undefined) {
        try { fileConfig = JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) || {}; } catch { fileConfig = {}; }
    }
    return fileConfig;
}

// env var first, then the saved value. on windows setx only shows up after a restart,
// so read HKCU\Environment directly
function getEnv(name) {
    if (process.env[name]) return process.env[name];
    if (!IS_WIN) {
        const v = readConfigFile()[name];
        return typeof v === 'string' ? v.trim() : '';
    }
    try {
        const out = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', name],
            { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        const m = out.match(new RegExp(`^\\s*${name}\\s+REG_(?:EXPAND_)?SZ\\s+(.*)$`, 'mi'));
        return m ? m[1].trim() : '';
    } catch {
        return '';
    }
}

function setHint(name, example) {
    return IS_WIN
        ? `setx ${name} "${example}"`
        : `run the installer again (it asks for it), or add  export ${name}="${example}"  to your shell profile`;
}

// never print the token
const rawUrl = getEnv('YOUTRACK_URL');
const token = getEnv('YOUTRACK_API_TOKEN');

if (cmd === 'envcheck') {
    console.log(`YOUTRACK_URL: ${rawUrl ? 'set' : 'NOT SET'}`);
    console.log(`YOUTRACK_API_TOKEN: ${token ? 'set' : 'NOT SET'}`);
    quit(0);
}

function apiBase(url) {
    let b = url.trim().replace(/\/+$/, '');
    if (!/\/api$/.test(b)) b += '/api';
    return b;
}

// setup check, always exits 0
if (cmd === 'check') {
    console.log(rawUrl ? `YOUTRACK_URL       : set (${rawUrl.trim()})` : 'YOUTRACK_URL       : not set');
    console.log(token ? 'YOUTRACK_API_TOKEN : set (hidden)' : 'YOUTRACK_API_TOKEN : not set');
    if (!rawUrl) {
        console.log('\nURL: the address you open YouTrack with in the browser, without /api, e.g.\n' +
            '  https://yourcompany.youtrack.cloud  |  https://yourcompany.myjetbrains.com/youtrack  |  http://youtrack.internal:8080\n' +
            'Set it once:  ' + setHint('YOUTRACK_URL', 'https://your-youtrack-address'));
    }
    if (!token) {
        console.log('\nToken: in YouTrack open your avatar > Profile > Account Security > New token\n' +
            '(scope YouTrack), copy it (starts with perm:) and set it once:  ' + setHint('YOUTRACK_API_TOKEN', 'perm:...'));
    }
    if (rawUrl && token) {
        try {
            const res = await fetch(apiBase(rawUrl) + '/users/me?fields=login,name', {
                headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
                signal: AbortSignal.timeout(8000),
            });
            if (res.ok) {
                const me = await res.json();
                console.log(`\nSTATUS: READY - connected as ${me.name} (${me.login}).`);
            } else {
                const why = {
                    401: 'the token was rejected (expired or wrong) - create a new one and set it again',
                    403: 'the token has no YouTrack scope/permission',
                    404: 'nothing found at that address - check the URL (cloud: no /youtrack; myjetbrains: keep /youtrack)',
                }[res.status] || `the server answered HTTP ${res.status} - check the URL`;
                console.log(`\nSTATUS: NOT CONNECTED - ${why}.`);
            }
        } catch (e) {
            console.log(`\nSTATUS: NOT CONNECTED - could not reach the server (${e.cause?.message || e.message}) - check the URL and network/VPN.`);
        }
    } else {
        console.log('\nSTATUS: SETUP NEEDED - set the missing value(s) above.');
    }
    quit(0);
}

if (!dryRun && (!rawUrl || !token)) {
    fail('YOUTRACK_URL and YOUTRACK_API_TOKEN must both be set:\n  ' +
        setHint('YOUTRACK_URL', 'https://your-youtrack.example') + '\n  ' +
        setHint('YOUTRACK_API_TOKEN', 'perm:...'), 2);
}
const base = apiBase(rawUrl || 'https://youtrack.example');
const siteUrl = base.replace(/\/api$/, '');

function readBody(inline, file) {
    if (file) return readFileSync(file, 'utf8').replace(/^﻿/, '').trimEnd();
    return inline || '';
}

function httpFail(status, text) {
    let e = text, d = '';
    try { const j = JSON.parse(text); e = j.error; d = j.error_description; } catch { /* not JSON */ }
    if (!e && !d) e = 'request failed';
    fail(`HTTP ${status}: ${e ?? ''} - ${d ?? ''}`);
}

async function request(method, p, body) {
    const json = body == null ? undefined : JSON.stringify(body);
    const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
    if (json) headers['Content-Type'] = 'application/json; charset=utf-8';
    try {
        const res = await fetch(base + p, { method, headers, body: json, signal: AbortSignal.timeout(30000) });
        return { status: res.status, ok: res.ok, text: await res.text() };
    } catch (e) {
        fail(`Could not reach ${base} (${e.cause?.message || e.message}) - check the URL and network/VPN`);
    }
}

async function api(method, p, body = null) {
    if (dryRun && method !== 'GET') {
        console.log(`${method} ${base + p}`);
        if (body != null) console.log(JSON.stringify(body, null, 2));
        return null;
    }
    const r = await request(method, p, body);
    if (!r.ok) httpFail(r.status, r.text);
    return r.text ? JSON.parse(r.text) : null;
}

async function getProjectList() {
    let last;
    for (const p of ['/admin/projects?fields=id,shortName,name&$top=500', '/projects?fields=id,shortName,name&$top=500']) {
        const r = await request('GET', p);
        if (r.ok) return JSON.parse(r.text);
        if (r.status !== 403) httpFail(r.status, r.text);
        last = r;
    }
    httpFail(last.status, last.text);
}

async function resolveProjectId(short) {
    if (dryRun) return `<project-id-of-${short}>`;
    const m = (await getProjectList()).find(x => x.shortName === short);
    if (!m) fail(`Project '${short}' not found. Run: yt.mjs projects`);
    return m.id;
}

async function applyCommand(issueId, query) {
    await api('POST', '/commands', { query, issues: [{ idReadable: issueId }] });
    if (!dryRun) console.log(`Applied: ${query}`);
}

// number/date fields come back as plain values, not objects. dates are ms timestamps
function fieldText(cf) {
    const v = cf.value;
    if (v == null) return '';
    if (cf.$type === 'DateIssueCustomField' && typeof v === 'number') {
        const s = fmtDate(v);
        return cf.projectCustomField?.field?.fieldType?.id === 'date' ? s.slice(0, 10) : s;
    }
    return (Array.isArray(v) ? v : [v]).map(o => {
        if (typeof o === 'string') return o;
        if (typeof o === 'number' || typeof o === 'boolean') return String(o);
        for (const k of ['name', 'login', 'presentation', 'text']) if (o && o[k]) return String(o[k]);
        return '';
    }).filter(Boolean).join(', ');
}

function git(args, what) {
    try {
        return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
            .replace(/\r/g, '').replace(/\n+$/, '').split('\n');
    } catch {
        fail(`git ${args.join(' ')} failed (${what}).`);
    }
}

function need(value, what) { if (!value) fail(`Missing ${what}`, 2); }

const pad = n => String(n).padStart(2, '0');
function fmtDate(ms) {
    const d = new Date(Number(ms));
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const id = opt.id;
if (id && !/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(id)) fail(`Invalid --id '${id}' (expected like PROJ-12)`, 2);

switch (cmd) {
    case 'projects': {
        for (const p of await getProjectList()) console.log(`${p.shortName.padEnd(10)} ${p.name}`);
        break;
    }
    case 'newproject': {
        // needs admin rights
        need(opt.project, '--project (short name, e.g. WEB)'); need(opt.name, '--name');
        if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(opt.project)) fail(`Invalid short name '${opt.project}' (letters, digits, _; start with a letter)`, 2);
        if (!dryRun && (await getProjectList()).some(x => x.shortName === opt.project)) fail(`Project '${opt.project}' already exists.`);
        const leader = dryRun ? '<my-user-id>' : (await api('GET', '/users/me?fields=id')).id;
        const r = await api('POST', '/admin/projects?fields=id,shortName,name',
            { name: opt.name, shortName: opt.project.toUpperCase(), leader: { id: leader } });
        if (!dryRun) console.log(`Created project ${r.shortName} - ${r.name}`);
        break;
    }
    case 'fields': {
        need(opt.project, '--project');
        const pid = await resolveProjectId(opt.project);
        const cfs = await api('GET', `/admin/projects/${pid}/customFields?fields=field(name),bundle(values(name,archived))&$top=100`);
        for (const cf of cfs || []) {
            const vals = (cf.bundle?.values || []).filter(v => !v.archived).map(v => v.name);
            console.log(vals.length ? `${cf.field.name}: ${vals.join(' | ')}` : `${cf.field.name}: (free value / user)`);
        }
        break;
    }
    case 'get': {
        need(id, '--id');
        const f = 'idReadable,summary,description,project(shortName),customFields($type,name,projectCustomField(field(fieldType(id))),value(name,login,presentation,text)),comments(text,author(login),created)';
        const i = await api('GET', `/issues/${id}?fields=${f}`);
        console.log(`Id:      ${i.idReadable}`);
        console.log(`Summary: ${i.summary}`);
        console.log(`Project: ${i.project.shortName}`);
        for (const cf of i.customFields || []) {
            const t = fieldText(cf);
            if (t) console.log(`${cf.name}: ${t}`);
        }
        console.log('\nDescription:');
        console.log(i.description ?? '');
        const cs = i.comments || [];
        if (cs.length) {
            console.log('\nLast comments:');
            for (const c of cs.slice(-5)) console.log(`- [${fmtDate(c.created)}] ${c.author?.login}: ${c.text}`);
        }
        break;
    }
    case 'create': {
        need(opt.project, '--project'); need(opt.summary, '--summary');
        const b = { project: { id: await resolveProjectId(opt.project) }, summary: opt.summary };
        const d = readBody(opt.description, opt['description-file']);
        if (d) b.description = d;
        const r = await api('POST', '/issues?fields=id,idReadable', b);
        const newId = r ? r.idReadable : `${opt.project}-<new>`;
        // print the id before applying fields - if that fails the issue is already created
        if (!dryRun) { console.log(`Created ${newId}`); console.log(`${siteUrl}/issue/${newId}`); }
        if (opt.command) await applyCommand(newId, opt.command);
        break;
    }
    case 'update': {
        need(id, '--id');
        const b = {};
        if (opt.summary) b.summary = opt.summary;
        const d = readBody(opt.description, opt['description-file']);
        if (d) b.description = d;
        if (!Object.keys(b).length && !opt.command) fail('Nothing to update: give --summary, --description, or --command', 2);
        if (Object.keys(b).length) {
            await api('POST', `/issues/${id}?fields=idReadable`, b);
            if (!dryRun) console.log(`Updated summary/description of ${id}`);
        }
        if (opt.command) await applyCommand(id, opt.command);
        break;
    }
    case 'comment': {
        need(id, '--id');
        const t = readBody(opt.text, opt['text-file']);
        need(t, '--text or --text-file');
        await api('POST', `/issues/${id}/comments?fields=id`, { text: t });
        if (!dryRun) console.log(`Comment added to ${id}`);
        break;
    }
    case 'link': {
        // --commit: hash (default HEAD), a..b, or N for the last N commits
        need(id, '--id');
        let c = (opt.commit || 'HEAD').trim();
        // otherwise git would take it as an option (--output=...)
        if (c.startsWith('-')) fail(`Invalid --commit '${c}' (expected a hash, a number or a..b)`, 2);
        let logArgs = null;
        if (/^\d+$/.test(c)) { logArgs = ['-n', c, 'HEAD']; c = `last ${c}`; }
        else if (c.includes('..')) logArgs = [c];
        const inRepo = 'run from inside a git repository';
        const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], inRepo)[0];
        const repo = path.basename(git(['rev-parse', '--show-toplevel'], inRepo)[0]);
        const lines = [];
        if (logArgs) {
            const log = git(['log', '--reverse', '--pretty=%h%x09%s', ...logArgs], 'unknown commit, or not inside a git repository')
                .filter(Boolean);
            if (!log.length) fail(`No commits in ${c}`);
            lines.push(`**Commits** (${log.length}):`);
            for (const l of log) { const [h, sj] = l.split('\t'); lines.push(`- \`${h}\` ${sj}`); }
            lines.push('');   // blank line ends the markdown list
        } else {
            const hash = git(['rev-parse', '--short', c], 'unknown commit, or not inside a git repository')[0];
            const msg = git(['log', '-1', '--pretty=%B', c], 'unknown commit, or not inside a git repository')
                .filter(l => !/^\s*Co-Authored-By:/i.test(l));
            lines.push(`**Commit** \`${hash}\` - ${msg[0]}`);
            const body = msg.slice(1).join('\n').trim();
            if (body) lines.push('', body, '');
        }
        lines.push(`**Branch:** ${branch}`, `**Repo:** ${repo}`);
        if (opt['deployed-to']) lines.push(`**Deployed to:** ${opt['deployed-to']}`);
        const extra = readBody(opt.text, opt['text-file']);
        if (extra) lines.push('', extra);
        await api('POST', `/issues/${id}/comments?fields=id`, { text: lines.join('\n') });
        if (!dryRun) console.log(`Commit link comment added to ${id}`);
        break;
    }
}
