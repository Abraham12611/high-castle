# 08 - Data Model

Start from Sandchest's `packages/db/src/schema.ts` and add or rename the tables below as new migrations. Prefer additive changes. Keep Sandchest's `repos`, `installations`, `users`, `findings`, `scans` (renamed `runs` in UI first) where they exist, and extend. Check `schema.ts` for exact names before creating anything.

## Tables

```
orgs(id, name, github_login, created_at)
users(id, org_id, github_id, login, role)
repos(id, org_id, full_name, default_branch, pr_mode[every_push|when_asked|off], public bool, threat_model jsonb)

runs(
  id, repo_id, parent_run_id null,          -- chain of handoffs
  trigger[pr|manual|handoff|schedule|advisory],
  pr_number null, pr_head_sha null, pr_author null,
  starting_agent, state, verdict null, confidence int null,
  verdict_rule int null,                    -- which row of the rule table fired
  sprite_name, cost_usd numeric, tokens_in, tokens_out,
  started_at, finished_at
)

run_agents(id, run_id, agent_id, state[queued|working|done|error|skipped], steps int, cost_usd, started_at, finished_at, summary text)

run_events(id, run_id, agent_id null, at, kind, level, message, data jsonb)
  -- kind: state, cmd, output, egress_blocked, canary_touched, script_flagged, fs_write_outside, model_call, tool_call
  -- data holds redacted payloads. Redact before insert.

evidence(id, run_id, kind[egress_blocked|canary_touched|lifecycle_script|ci_tamper|tests|fs_write_outside], detail jsonb, severity)

findings(
  id, repo_id, run_id, agent_id, title, severity[critical|high|medium|low], confidence int,
  cwe null, file, line, attack_path jsonb, preconditions text, poc text,
  fix_guarantee text, fix_must_not_break text, fix_prompt text,
  status[open|fixed|dismissed], created_at
)

reviews(id, finding_id, agent_id=argus, result[confirmed|ruled_out|unclear], citation text null, confidence int)

handoffs(id, run_id, from_agent, to_agent, reason text, carries jsonb, est_usd numeric,
         status[pending|approved|declined|auto_approved], decided_by null, decided_at null, child_run_id null)

patches(id, finding_id, run_id, branch, diff text, test_added bool, tests_passed bool, pr_url null, state[proposed|opened|merged|closed])

advisories(id, osv_id, package, ecosystem, severity, summary, published_at)
advisory_matches(id, repo_id, advisory_id, version, imported_at_file null, imported_at_line null, state[open|resolved])

agent_stats(agent_id, runs, findings_confirmed, patches_merged, false_positives_caught, avg_cost)
```

`agents` flavour data (stats, quote, favourite computer) is **not** in the DB. It lives in `roster.ts`.

## State machine

```
queued → provisioning → armed → detonating → analysing → verdict → awaiting_handoff → done
any → failed | timed_out
```

## Verdict inputs

`verdict.ts` reads `evidence` and `findings` and `reviews` only. Signature:

```ts
function decide(input: {
  evidence: Evidence[]; findings: (Finding & { review?: Review })[];
  testsPassed: boolean | null; timedOut: boolean; failed: boolean;
}): { verdict: 'safe'|'needs_changes'|'suspicious'|'inconclusive'; rule: number; confidence: number; reasons: string[] }
```

Confidence is computed from evidence strength, not asked of the model:
- canary touched: 95
- egress blocked to unknown host during install: 85
- lifecycle script with shell/network call: 80
- confirmed finding with PoC reproduced twice: 90
- finding confirmed by Argus without PoC: 65
- default safe: 70 (tests passed, no signals, fewer than all agents ran)

## Seed and fixtures

- `packages/db/src/seed-demo.ts` seeds one org (`acme`), 6 repos, 24 runs, 12 findings, 7 agents' stats, advisories. Reuse Sandchest's demo seed approach. The demo clone uses the same JSON.
- `evals/cases/*.json`: PR attack cases (postinstall exfil, canary read, CI workflow tamper, IDOR route, webhook order bug). Each has the expected verdict. `bun run evals` fails if any mismatch.
