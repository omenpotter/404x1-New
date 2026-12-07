import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Static validation of the ARKBS Labs multi-agent framework files (no agent is executed here).
const ROLES = ['explorer', 'developer', 'qa-engineer', 'security-auditor', 'ui-ux-specialist', 'performance-engineer', 'database-engineer', 'blockchain-engineer', 'independent-reviewer'];
const read = (p) => fs.readFileSync(path.resolve(p), 'utf8');
const front = (src) => Object.fromEntries((src.match(/^---\n([\s\S]*?)\n---/)?.[1] || '').split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));

describe('framework files', () => {
  it('has nine Claude agents with valid frontmatter, alias models and a read-only/written tool split', () => {
    for (const r of ROLES) {
      const f = front(read(`.claude/agents/${r}.md`));
      expect(f.name, r).toBe(r); expect(f.description.length, r).toBeGreaterThan(20);
      expect(['opus', 'sonnet', 'haiku'], r).toContain(f.model);
      const tools = f.tools.split(',').map((t) => t.trim());
      const readOnly = ['explorer', 'security-auditor', 'independent-reviewer'].includes(r);
      expect(tools.includes('Edit') || tools.includes('Write'), r).toBe(!readOnly);
    }
    expect(fs.readdirSync('.claude/agents').filter((f) => f.endsWith('.md')).length).toBe(9);
  });
  it('has matching Codex agents (TOML, no hard-coded model IDs) and depth/concurrency limits', async () => {
    const toml = (await import('smol-toml').catch(() => null));
    for (const r of ROLES) {
      const t = read(`.codex/agents/${r}.toml`);
      expect(t, r).toMatch(new RegExp(`^name = "${r}"`, 'm'));
      expect(t, r).toMatch(/^description = /m); expect(t, r).toMatch(/developer_instructions = """/);
      expect(t, r).toMatch(/model_reasoning_effort = "(low|medium|high)"/);
      expect(t, r).not.toMatch(/^model = /m);
      expect(t, r).toMatch(/sandbox_mode = "(read-only|workspace-write)"/);
      if (toml) expect(() => toml.parse(t)).not.toThrow();
    }
    const c = read('.codex/config.toml');
    expect(c).toMatch(/max_threads = 2/); expect(c).toMatch(/max_depth = 1/);
  });
  it('routes models only by alias and records the verified IDs; CLAUDE.md imports AGENTS.md', () => {
    for (const f of fs.readdirSync('.claude/agents')) expect(read(`.claude/agents/${f}`)).not.toMatch(/claude-(opus|sonnet|haiku|fable)-\d/);
    const mr = read('docs/ai-framework/MODEL_ROUTING.md');
    for (const id of ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5']) expect(mr).toContain(id);
    expect(read('CLAUDE.md')).toMatch(/^@AGENTS\.md/m);
    expect(read('AGENTS.md')).toMatch(/Max 2 specialists at once; no recursive delegation/);
    for (const d of ['MODEL_ROUTING', 'SECURITY_POLICY', 'TOKEN_OPTIMISATION', 'QUALITY_STANDARDS', 'PROJECT_STATE', 'HANDOVER']) expect(fs.existsSync(`docs/ai-framework/${d}.md`), d).toBe(true);
  });
  it('does not install RTK or Headroom', () => {
    const pkg = JSON.parse(read('package.json')); const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).join(' ');
    expect(deps).not.toMatch(/rtk|headroom/i);
  });
  it('documents the 15-step workflow, the report template and the owner-approval list', () => {
    const q = read('docs/ai-framework/QUALITY_STANDARDS.md'); const sp = read('docs/ai-framework/SECURITY_POLICY.md');
    expect(q).toMatch(/1 understand requirements/); expect(q).toMatch(/15 one consolidated report/); expect(q).toMatch(/actual token usage where available/);
    expect(sp).toMatch(/database migrations and schema deployment/); expect(sp).toMatch(/transaction signing/);
    expect(read('docs/ai-framework/MODEL_ROUTING.md')).toMatch(/Astra, Sol, Luna/);
  });
});
