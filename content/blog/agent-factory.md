---
title: The Agent Factory: how one person ships many apps with a team of AI agents
slug: agent-factory
hero: /img/blog/agent-factory/hero.webp
date: 2026-12-01
order: 5
summary: How one person ships many apps with a team of AI agents: an orchestrator that writes briefs, builder and reviewer lanes, guard hooks, a second brain, and gates that need proof. 1,461 agent jobs in November, about 25% first-pass, and the incidents that shaped the rules.
---

**One line:** A home-built pipeline where one AI writes the work orders, other AIs build and review, and nothing counts as done until a gate has seen proof.

## The problem

I have a day job and a family. At home I run a self-hosted media server with web, Android and TV apps, plus small games and a desktop pet. That is far more code than my evenings allow. So AI agents do most of the typing, and I spend my time on decisions.

The hard part was never getting an AI to write code. The hard part was trusting what it says it did.

## The architecture

::diagram agent-factory-architecture "The architecture at a glance. Claude turns the owner's ideas into briefs; sandboxed workers build, review read-only and design inside guard hooks; proof gates send RED work back to Claude and GREEN work to the owner, whose word is needed to merge, deploy, install or publish."

**The orchestrator (Claude).** It talks to me and writes a short brief per job: the repo, the one thing to build, the tests to add, the house rules, and the status word to end with (DONE, DONE-UNVERIFIED or BLOCKED).

**Worker lanes (Codex CLI, sandboxed).** One launcher script starts each job detached, on its own branch and worktree, and checks it is still alive after five seconds.
- **terra**: the everyday builder. It writes code and tests.
- **sol-build**: the same write access on a stronger model, for hard or fiddly jobs.
- **sol** and **astra**: read-only. Sol reviews code. Astra attacks designs.
- Workers never commit, merge or rebase. The orchestrator commits after checking.

**Claude Fable.** Design and art, one batched call at a time.

**Gates that demand proof.**
- Tests must pass at the exact commit being shipped. The gate log names the commit, and it is compared with the branch tip.
- A failing test may be retried alone only if it is on a known-flaky list, and it must pass alone twice. A failure that repeats in the same classes is a bug, not a flake.
- A new test must fail without the fix. Otherwise it proves nothing.
- Results are GREEN, RED or INFRA. Zero tests run is INFRA, never a pass. We read test counts, not exit codes.

**Human gates.** Merges, deploys, installs on a device, and anything public need my word, per item. If I am asleep, the orchestrator makes small design calls, logs each one, and lists them in a morning report.

**A second brain.** A markdown wiki plus an append-only log. Every verified job adds one log line. Decisions live there, not in chat history.

**Memory that survives compaction.** After long sessions were compacted, the AI used to "feel different". Now a hook writes a checkpoint first (running jobs, dirty worktrees, recent log lines, my last messages verbatim), and a SessionStart hook injects a short identity card plus that checkpoint back into context.

**Guard hooks.** Every agent shell command passes four checks first: a wait-loop guard (no loops that can run forever, like a `pgrep -f` loop that matches its own shell), a destructive-command guard (`rm -rf` or killing by name must be argued first), a secrets guard on commits, and a protected-files guard so an agent cannot "fix" a failing check by weakening it.

**The flow, in one picture:**

1. **Owner** gives ideas and decisions.
2. **Orchestrator (Claude)** reads and writes the second brain (wiki + log), and writes a brief for each job.
3. **Builders** (a fast build lane and a lane for hard jobs) do the work; **read-only reviewers** look for holes; a **design model** does art and mockups in one batch, then gets reviewed.
4. **Gates** check the work: tests at the exact commit, new tests that fail without the fix, flaky tests that must pass alone twice. RED goes back to the orchestrator; GREEN goes to the owner.
5. **Owner's word** is required to merge, deploy or install. Then it is live.
6. **Guard hooks** wrap every command the orchestrator and the builders run.

## Incidents, and the guards they left behind

Rule: when a problem happens twice, it gets an enforced guard (a hook, a script check, a test), not just a note.

**1. A finished job looked alive.** The check-in loop asked "is this job's PID still running?" The job had finished long ago. Linux had given its PID to an unrelated container process. So for hours the status said a review was "running" that was already merged and live.
*Learned:* a PID is a number, not an identity.
*Guard:* every alive check also reads `/proc/PID/cmdline` and requires it to be the expected program.

**2. A release script failed when the release was fine.** All gates and the signed build passed, then the last step "failed". The cause: `grep -m1` stops reading after its first match, the writer gets SIGPIPE, and with `pipefail` the whole pipeline fails.
*Learned:* `pipefail` plus an early-exit reader gives you false failures.
*Guard:* checked the artifact by hand, archived it with checksums, and queued a script fix. We never trust one exit code alone.

**3. Going live with a new public site.** Earlier, after a tunnel restart, a small internal app answered publicly for about a minute because it had no access rule yet.
*Learned:* the access gate must exist before the route does.
*Guard:* new subdomains go live in a fixed order. I create the access rule. The orchestrator checks the hostname redirects to the login page, and only then routes traffic to the app. After that it re-checks every other site.

**4. Two reviewers stopped a game.** Before building the UI for a small deduction game, two adversarial reviewers from different model families attacked the design, each with the same brief and no conclusions. Both found the same core flaw: the scoring rewarded guessing over proof, and the end could be a coin flip. I paused the build and went back to planning.
*Learned:* two independent reviews that agree are strong evidence, and cheaper than building on a broken core loop.
*Guard:* designs go through draw, attack, revise, re-check, then my decision, then build.

**5. Reviews said NO-GO, the pipeline said GO.** The verdict parser missed blocking findings written as markdown table rows. Fourteen game slices passed reviews that had said NO-GO, until a later review caught it.
*Learned:* the glue code between agents needs tests too.
*Guard:* a test that a blocking finding in a table row overrides GO.

## What did not work, and the trade-offs

- **Agents are confidently wrong.** One reported GREEN from a gate on an older commit. One deleted tests and the suite stayed "green". One bumped a library unasked, and the breakage looked like a test race for five rounds. Each became a check: compare the commit, compare test counts, no version changes unless the brief names them.
- **Verification costs as much as building.** That is the price of trusting the output.
- **Big briefs fail.** A worker given eight items wrote a report and quit. One item per job works.
- **Budgets are real.** Plans run out; paid API fallback stays off until there is a hard spending cap.
- **My worst day.** A remote-run wrapper lost a command's quoting, a cleanup line ran with an empty variable, and it wiped the home folder of a borrowed build machine. Now the wrapper re-quotes arguments, deletes only inside one named folder, and refuses empty variables.
- **Estimates were wrong in a good way.** Measured game slices took a median of about 0.7 hours of pipeline time, against my 6-32 hour guesses.

## Results

- Jobs run: 1,461 agent build jobs in November 2026 (1,279 distinct tasks), median 4.3 minutes each (p90 17.4).
- First-pass rate (no fix round, no NO-GO): about 25% under a strict definition (a verified GREEN/BUILT with no named fix job). The other 75% is why the gates exist: most jobs needed a reviewer catch, a fix round or more evidence before shipping.
- Average fix rounds per task: 0.14 named fix jobs; 4.0% of jobs ended BLOCKED and 15.7% DONE-UNVERIFIED (finished but could not prove it, so they went to a reviewer). Briefs with an explicit Tests section passed first time far more often (66.7% vs 11.1%, small sample, an association not a proof).
- Shipped: a 1.0 release of a browser RPG, regular releases of a family media server and its native Android app, a desktop pet, a database-agnostic MES demo with a write-up, and the open-source kit below.

## What I would tell a team adopting this

1. **Make "done" mean proof.** Tests at the exact commit, counts not exit codes, new tests that fail without the fix.
2. **Keep a human gate on anything irreversible**, per item.
3. **Small jobs, one writer each.** One item per brief, one worktree per writer.
4. **Write it down outside the chat**, and restore it after compaction.
5. **Turn repeats into guards.** A note alone did not stop repeats for us.
6. **Review with a different model.** It catches what the builder cannot see in its own work.

*I came to this from C/C++ game development and manufacturing systems (MES, SQL Server, SAP), where a wrong "done" can stop a line. Same habit here: trust the evidence, not the report.*


The kit is open source: [github.com/JasmanTan1/agent-factory-kit](https://github.com/JasmanTan1/agent-factory-kit).
