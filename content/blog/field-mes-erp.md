---
title: Building an MES + ERP that runs in your browser
slug: building-mes-erp-browser
hero: /img/blog/building-mes-erp-browser/hero.webp
date: 2026-12-02
order: 7
summary: FIELD is a fictional factory in a browser: a TypeScript MES and ERP demo built around different plant roles, traceable dashboard numbers, and a worked order that tests the arithmetic behind the screens.
---

**Try it:** [FIELD runs in your browser](/field/), no install. The code is on [GitHub](https://github.com/JasmanTan1/field).

A dashboard is often the first thing someone notices in a manufacturing system. A wall of live machine states can make a factory's activity understandable in a few seconds. That is the wow factor I wanted for FIELD, a fictional plant that runs in a browser. But a good-looking number only earns its place if someone can explain where it came from.

I work with MES, SQL Server and SAP by day. For this project I wanted to explore the whole path from a production event to the decision it supports: what an operator needs at a machine, what a supervisor needs across a line, and what a manager needs to investigate a shift. I also wanted to follow an order into inventory and cost, because a factory does not stop at the edge of an MES screen.

FIELD uses invented parts, people, orders and numbers. It is a portfolio demo, not a representation of a real plant or its data. Its MES records shop-floor activity; its ERP-lite side models enough planning, inventory, quality and finance to show what happens to that activity downstream. A simulator gives the screens a changing plant to observe.

## Start with the person, not the chart

The same production data can answer very different questions. An operator standing at a terminal needs to know what machine and order they are working on, whether the machine is running or stopped, and what action is needed next. A supervisor needs to see where the area is falling behind and where to send help. A manager needs to understand the losses behind a result and compare shifts without losing the context of each one.

That distinction led to a deliberate omission: the operator terminal does not show cycle time or target versus actual. It shows machine and operator status, work instructions and the immediate production task. Operators can be part of a crew, rather than being treated as a single person attached to a screen. Handling units have a configured quantity for the operation, and partial units and label reprints need an explicit workflow. A reprint is a useful example of why a button is not the whole feature: the original label, the reason and the new print job need to stay connected.

![Two Press 04 terminal screens with a crate count, crew status and print history](/img/blog/building-mes-erp-browser/operator-terminal-comparison.webp "The r3 operator terminal mockup (top) and the built terminal (bottom) both put the running state and current crate count up front. The built screen shows a ten-part crate and a reprinted label.")

Target versus actual belongs on the supervisor's wall and area views, where it helps someone responsible for the whole line decide what to investigate. The wall has a different job from a desktop report: a person should be able to identify a machine and its state from across the floor. Status words and icons carry meaning alongside colour. The mockup includes a separate exception view so an active problem can be made prominent without making the normal machine grid disappear.

![Twelve machine tiles with status icons and a red die-jam alert for Press 07](/img/blog/building-mes-erp-browser/wall-andon.webp "The built North Hall wall andon shows all twelve machines and calls out a simulated die jam at Press 07.")

The manager's question is different again: can I prove this OEE? Overall equipment effectiveness combines availability, performance and quality. A percentage alone is easy to dispute. FIELD's design exposes the planned time, running time and productive time behind it, then lets the user drill into stops, counts and corrections. Setup is treated as an availability loss under the example policy; a different policy needs an effective version, not a silent rewrite of history.

![OEE factors and a waterfall chart from planned busy time to productive time](/img/blog/building-mes-erp-browser/oee-proof.webp "The built OEE proof for simulated Press 04 shows how setup, stops, speed loss and scrap account for the time between planned work and productive work.")

For mixed products, simply averaging percentages can give a misleading answer. The intended calculation adds durations first: productive time divided by planned busy time gives OEE for the combined window. The r3 design fixture, for example, specifies 267 minutes planned and 184 minutes 48 seconds productive, giving 69.2%. That is a storyboard example, not a measurement from a real line. Its value is that a reviewer can follow the arithmetic and ask which events made up those minutes.

The dashboard gallery brings together ten views, from wall andon and OEE proof to genealogy and crew. Each starts with a question, and the views should tell a consistent story about the same event.

![FIELD dashboard gallery with ten tiles spanning floor, management, quality and admin views](/img/blog/building-mes-erp-browser/dashboard-gallery.webp "The built dashboard gallery gives each role an entry point into the same fictional plant.")

## One engine, several places to run

::diagram field-mes-erp-engines "The same domain and repository code runs against SQL Server and PostgreSQL, and in the browser demo against PGlite inside a web worker, away from the page's main thread."

The application is written in TypeScript, using Kysely for database queries. The shared domain and repository code can run against SQL Server and PostgreSQL, with database-specific adapters where the engines differ. For the browser demo, PGlite runs PostgreSQL in WebAssembly inside a worker. The worker keeps database and simulation work away from the page's main thread, while the interface asks it for data and submits actions.

This architecture serves two purposes. I can exercise the same business ideas against familiar server databases, and a visitor can explore a self-contained plant without setting up a database server. It does not mean that every operational property of SQL Server, PostgreSQL and an embedded browser database is identical. The code needs dialect-specific handling and tests on the actual engines, especially around transactions and concurrent writes.

The simulator advances the fictional production story: machines change state, counts arrive and orders move through operations. A stop, incomplete handling unit or delayed posting becomes a repeatable scenario for people and tests.

The core flow is simple:

1. An order and its routing define what should be made and where.
2. The simulated shop floor records machine states, counts, crew and handling units as work happens.
3. Accepted events feed the MES views and a posting queue for ERP updates.
4. ERP records material consumption, receipts and quality decisions, then relates production activity to inventory and cost.
5. A user follows the order or drills into a dashboard number to inspect the evidence.

![Five steps from order and routing, through floor events and MES posting, to ERP movements and review](/img/blog/building-mes-erp-browser/order-flow.svg "The same order connects floor activity, ERP postings and the records behind each dashboard result.")

A disconnected terminal complicates step three. Store-and-forward means capturing work locally and sending it when the connection returns. The capture time must remain distinct from the time the receiving system accepts it; otherwise a late post can be assigned to the wrong shift or interpreted under the wrong rules. Retrying must also be safe: an acknowledgement can be lost even when the receiving side accepted a message. Stable posting keys and visible acknowledgements help prevent a retry from becoming a second receipt or confirmation.

That is a model for a difficult integration problem, not a claim that a browser demo has solved every plant network failure. The design notes call for recovery and handover cases to be exercised across windows, including interruption between capture and acknowledgement. Real equipment, printers and ERP connections need their own adapters and operational testing.

## An order as a test oracle

The ERP side could have been a collection of screens with plausible totals. Instead, I wrote an invented worked example before building the flow, then used its expected results as a test oracle: a known answer against which the implementation can be checked.

The example makes Bracket A. Its standard cost is SGD 1.8857 per finished part, calculated for a costing lot of 500 from material, run time and setup. The production order plans 260 good parts. The fictional press makes 268 strokes: 260 good and eight rejects. Packing produces 26 cases of ten, arranged on 13 pallets. Steel comes from two lots, so the order also gives the trace view something concrete to follow.

The cost test checks more than a final total. For the 260 good parts, target cost is SGD 490.27 and actual cost is SGD 572.06, leaving an unfavourable variance of SGD 81.79. In this example, SGD 32.80 is lot-size variance, SGD 4.42 is scrap and SGD 44.57 is activity variance; material quantity and price variances are zero. The categories sum to the total. Scrap is separated before the remaining activity calculation so the same loss is not counted twice.

These numbers follow the fixture's rates, standards, rounding and accounting choices. A change to one layer has consequences elsewhere. If a confirmation loses the reject count, the scrap calculation should fail. A duplicate receipt should upset reconciliation. The test also checks that a later master-rate change does not silently reprice the historical order.

The order links roles: planning, warehouse, quality and finance. The trace screen gives them a common reference from sales order through production, receipt and delivery.

![Eight order milestones arranged across sales, planning, MES, warehouse, quality and finance](/img/blog/building-mes-erp-browser/trace-one-order.webp "The built Trace one order view follows the completed Bracket A order from sales to settlement. The SGD 81.84 on the settlement card is the posted balance. The worked example above uses the SGD 81.79 analytical variance.")

## How AI agents built it

I directed the project and made the product decisions. AI agents helped research, design, review and implement it. The useful unit of work was not “build an ERP” in one prompt. It was a sequence with an inspectable result at each step: research the roles, make mockups, ask another agent to attack the design, fix the findings, then build and test slices against the agreed example.

The MES r3 mockups went through two recorded revision rounds after the initial design. The first revision addressed 19 review findings; the second addressed eight high and six medium findings. The fixes included separating blocked and starved states from a tool lock, limiting tool-life overrides, making OEE time-weighted, and clarifying handling-unit and correction flows. The ERP mockups also had two recorded revision passes: the first lists eight high and nine medium findings fixed, and the second lists five high findings. These are counts from the project history, not a measure of how many defects remained undiscovered.

The review changed what got built. A tool-life warning needs rules for when production stops, who may override it, and whether another override is allowed. An OEE screen needs to explain how a late correction changes an earlier report. These questions are cheaper to raise in a storyboard than after screens have embedded inconsistent assumptions.

Implementation was split into MES and ERP engine and screen slices, then brought together. The recorded integrated run after the first FIELD fixes passed 145 of 145 tests with SQL Server and PostgreSQL configured. A later integration run reported 153 of 154: one inbound lot-status test failed in the full suite but passed alone five out of five times in each of two reruns. The history identifies shared database state as the suspected flake and calls for a fix. A passing isolated retry is useful evidence for diagnosis; it is not a passing full suite. I have not rerun those historical builds for this draft.

This process needs human judgment. An agent can explain an incorrect calculation convincingly or leave a related posting inconsistent. I check claims against the example, findings, test output and code. A valuable review question is “what happens when the normal sequence breaks?”

## What the demo does and does not establish

FIELD demonstrates a way to connect plant events, role-specific screens, a browser database and an ERP-style order flow. It is useful for exploring data models and testing whether a story reconciles from the floor to finance. The fictional simulator is also useful precisely because its inputs are known: a person can inspect the cause of an exception without needing access to a plant.

It is not validated GxP software. The project includes a pharma pack design and prototype mechanisms such as audit chains, electronic signatures and review by exception, but those features do not establish regulatory compliance. A real deployment would need site-specific requirements, validation, security controls, protected audit records, qualified infrastructure, procedures, device integration and evidence that the complete system works in its intended use.

There is also a difference between a storyboard, a test passing in a controlled fixture and an operator using a physical terminal with gloves, a scanner and a real printer. The design notes explicitly leave device sign-off and some recovery acceptance work to be done. I would want those checks, realistic failure exercises and reconciliation with a real ERP before making operational claims.

The project started with dashboards because they make the plant visible. The harder and more interesting work is making that visibility trustworthy: defining what each person needs, retaining the events behind the answer, and checking that the same order still makes sense when it reaches inventory and cost.
