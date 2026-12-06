---
title: When an MES dashboard gets slower, start with the data design
slug: mes-dashboard-data-design
hero: /img/blog/mes-dashboard-data-design/hero.webp
date: 2026-12-01
order: 4
summary: A database-agnostic MES demo (TypeScript + Kysely) on SQL Server and PostgreSQL. At 10M rows a summary-table design kept dashboard refreshes near 20 ms while the naive design reached 24 s; one core of good design beat six cores of bad; and archiving dead rows without maintenance made one case 40x slower.
---

A production dashboard can be fast on the day it launches and slow a year later, even when the plant has not changed much. Events keep arriving, finished orders stay in the live tables, and a query that once scanned a modest history has more work to do on every refresh.

I built a small experiment to explore that problem from the perspective of an MES engineer. The question was practical: can we keep a dashboard responsive while production events arrive, and what happens as the history and backlog grow?

The answer in this demo was that data design mattered much more than adding CPU. Archiving helped too, but the experiment exposed a catch: moving old data and maintaining the remaining tables need to be planned together.

## The question: why do MES dashboards choke?

An MES dashboard asks for a small answer from a large stream: how well are the lines running this shift, what happened in the last day, and what downtime is recent? Meanwhile, the system must continue accepting events from the plant.

A straightforward report can repeatedly read raw production events and calculate its answer from scratch. That is easy to understand, but the database may have to visit a great deal of history to produce a handful of numbers. More users refreshing at once multiply that work. Old orders and their events add more history to search, even when they are no longer useful to a live screen.

Blocking and server capacity can matter in a real installation. Check the actual work first.

## The setup

::diagram mes-dashboard-data-flow "Both designs take the same events. The tuned one also keeps hourly line totals in the event transaction, so a refresh reads the totals and only checks raw events at the edges of the time window."

The demo simulates four lines and 40 machines. A writer targets 200 events per second while eight concurrent clients refresh two dashboard endpoints. A refresh includes both HTTP responses. Each configuration has a warm-up and at least 80 measured refreshes over at least 15 seconds; p50 is the median and p95 describes a slower refresh near the tail.

The application uses a shared TypeScript repository and Kysely with the same application logic on SQL Server and PostgreSQL. The baseline calculates reports from raw events. The tuned design maintains hourly line totals in the event transaction and uses them for reporting, correcting the edges of the requested time window against event timestamps. Each database also receives engine-specific indexes and settings. This compares complete designs, so it does not isolate the benefit of any one change.

The data is synthetic. The databases ran in Docker on one six-core mini PC, with SQL Server Developer edition. Each configuration was run once, so the numbers show what happened in this experiment, not a guaranteed result for another plant. The writer and dashboard are simplified models; they cannot represent every production workload or integration.

## Result 1: design beats size

At ten million starting events, the baseline dashboard took seconds at the median. The tuned dashboard returned in milliseconds while the writer continued running near its target.

| Database, 10M events | Baseline p50 | Baseline p95 | Tuned p50 | Tuned p95 |
| --- | ---: | ---: | ---: | ---: |
| SQL Server | 23.8 s | 46.3 s | 21.6 ms | 33.4 ms |
| PostgreSQL | 9.6 s | 22.2 s | 13.6 ms | 17.7 ms |

The tuned results remained in roughly the same range as the million-event core experiment below. That does not guarantee flat scaling: the time window, data distribution, indexes, hardware and workload all matter. Prepared totals can change the work a live report performs.

There is a cost. The tuned databases maintain extra indexes and hourly totals as events arrive. Measure storage, write throughput and operational overhead alongside dashboard latency.

The checked-in [results file](../bench/results.md) currently contains the same ten-million-event table as [the separate 10M file](../bench/results-10m.md). The requested standalone million-event benchmark figures therefore cannot be checked from that file; the core experiment supplies the million-event measurements used here.

## Result 2: design beats hardware

The next experiment capped the database containers at different CPU quotas, beginning with one million events in each database. Earlier runs left some writer events behind, so later quotas did not start at precisely the same row count. A quota limits CPU time; it does not necessarily change the number of schedulers SQL Server reports seeing.

| CPU quota | SQL Server baseline p50 | SQL Server tuned p50 | PostgreSQL baseline p50 | PostgreSQL tuned p50 |
| ---: | ---: | ---: | ---: | ---: |
| 1 core | 13.1 s | 21.0 ms | 16.8 s | 12.0 ms |
| 2 cores | 7.1 s | 19.7 ms | 5.9 s | 11.4 ms |
| 4 cores | 1.3 s | 21.5 ms | 1.8 s | 11.8 ms |
| 6 cores | 1.0 s | 23.7 ms | 1.0 s | 11.8 ms |

More CPU helped the baseline substantially. Yet even at one core, the tuned design was much faster than the baseline at six. The workload also affected ingestion: under the one-core SQL Server baseline, the writer managed about 39 events per second against its target of 200. With the tuned design at that quota it managed about 195.

A slow report can consume capacity that the writer also needs. Check for avoidable work before assuming more hardware is the answer.

## Result 3: dead rows and the archive trap

The backlog experiment added 250,000 finished empty orders and three million old events to each database, then moved those rows out of the live tables. It measured the dashboard before the backlog, with it, after the archive, and after maintenance. Writer events accumulated between stages.

| Configuration | Before backlog p50 | With backlog p50 | After archive p50 | After maintenance p50 |
| --- | ---: | ---: | ---: | ---: |
| SQL Server baseline | 1,023 ms | 1,578 ms | 1,037 ms | 1,061 ms |
| SQL Server tuned | 19.0 ms | 20.7 ms | 784.9 ms | 20.7 ms |
| PostgreSQL baseline | 946 ms | 1,277 ms | 1,306 ms | 1,026 ms |
| PostgreSQL tuned | 11.5 ms | 11.9 ms | 11.6 ms | 11.6 ms |

The extra history slowed the baseline by roughly 30–55%. SQL Server's baseline recovered after the archive. PostgreSQL's baseline did not recover until maintenance. PostgreSQL uses multi-version concurrency control (MVCC): deleting or moving rows does not immediately make the old physical space disappear from the table. In this run, table pages and buffer reads stayed high after the move. Maintenance included vacuum and statistics refresh plus an index rebuild; ordinary vacuum makes space reusable but may leave the table file large.

The most dramatic result was the tuned SQL Server spike: its median jumped from 19 ms before the backlog to 785 ms immediately after archive, then returned to about 21 ms after index maintenance. The measurements do not establish every cause of the spike.

The practical rule is **archive and maintain together, or don't archive**: treat the move, the resulting index and table state, and a verification step as one operational plan. That is a prompt to design and test the whole procedure, not a claim that every engine needs the same maintenance after every archive.

## What surprised us

The long dashboard times did not come with much observed blocking. At ten million events, the sampler recorded one SQL Server baseline sample with a lock wait and none in the other configurations. It sampled every 200 ms, so it could miss short waits. Still, the observed pattern and the baseline's scanning workload point toward the cost of reading and calculating, rather than sustained blocking, as the main explanation in this test.

The archive process needs a design of its own. Finding the events belonging to eligible orders needs an appropriate index, and processing in batches needs a way to advance through the eligible set. The demo uses keyset pagination and an index for finding an order's events. The supplied benchmark files do not contain timings for the archive job itself, so they cannot establish its duration or speedup.

Fewer live rows do not automatically mean fewer pages to examine. The SQL Server spike also shows why an archive needs a maintenance and measurement plan.

## What I would do in a real plant

Start with the questions the dashboard must answer and the freshness and accuracy those decisions require. Measure end-to-end refresh latency, including the slow tail, while realistic writes and users are active. Record writer throughput too: a responsive screen is not a success if event ingestion falls behind.

Inspect actual query plans and reads before choosing indexes or summaries. Keep raw events when they are needed for traceability, but avoid recalculating the same aggregates on every refresh when a trustworthy summary can serve the question. Define how late events and corrections update that summary, and check its answers against the raw history.

Set retention rules with operations and the people who use historical records. Test archive eligibility, restart behavior, indexes, maintenance duration and recovery on representative data. Monitor table and index growth over time, and rehearse the process under a realistic load. Validate the result on the actual database, storage and workload before making hardware or service-level commitments.

## How to reproduce

Use the [README](../README.md) for Node, Docker, local database setup and connection environment. Use disposable local database servers and fresh database prefixes; the preparation scripts create and load databases, and the benchmark writes events. Allow sufficient disk space and run the benchmark soon after loading so the seeded history remains in the dashboard window.

```bash
bash bench/prepare.sh MesDemo1m 1000000
npm run bench -- --quick --prefix MesDemo1m --concurrency 8 --requests 80 --seconds 15 --rate 200

bash bench/prepare.sh MesDemo10m 10000000
npm run bench -- --prefix MesDemo10m --concurrency 8 --requests 80 --seconds 15 --rate 200 --output bench/results-10m.md

bash bench/prepare.sh MesCores 1000000
bash bench/cores.sh MesCores

bash bench/prepare.sh MesBacklog 1000000
bash bench/backlog.sh MesBacklog
```

The benchmark writes to `bench/results.md` by default, so use an explicit output path if you want to preserve a previous result. See the [core results](../bench/cores.md) and [backlog results](../bench/backlog.md) for the detailed measurements and maintenance procedures.
