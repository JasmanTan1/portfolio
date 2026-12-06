---
title: Why I shelved my detective game
slug: critter-shelved
hero: /img/blog/critter-shelved/hero.webp
date: 2026-12-02
order: 8
summary: I built a one-thumb detective game with cozy animal dioramas. All five cases had a unique solution and 103 checks passed. Then I noticed how I actually played.
---

“I spam click everything to find as many clues as I can, then just answer it 1 shot”

That was my last playtest note on Critter, a detective game I designed to play with one thumb, with cozy little rooms and animal suspects. In the first case, a honey cake goes missing from a baker’s kitchen. There’s a plate with crumbs on it, a bread bin by the stove and three small animals with stories to tell. I wanted to look around, get a hunch and go back to the room to see if I was right. In practice I tapped around until I had enough clues, opened the accusation sheet and took a shot.

I directed the project and made the design decisions. AI coding agents did most of the building, from the case logic to the rooms and tests. I read their reports, played the builds and decided what to try next. The agents could turn a playtest note into a working change quickly. That made it easy for me to keep asking for one more round.

![The baker’s kitchen in portrait, with the Night Replay slider and three animal suspects below it](/img/blog/critter-shelved/room-portrait.webp "The first case, The Crumb Trail, in a 390 × 844 portrait viewport.")

## Three versions of the same idea

**v6 was a text game.** You read a case, looked at the suspects and asked for “echoes” of traces left in different places. An echo might tell you what kind of fur was left behind. I wanted each one to narrow the possibilities a little, so you had to put a few details together. You guessed who took the item and where it ended up. The ranks encouraged you to make an early call with some uncertainty left. On my phone, the chat layout sent the cards and places scrolling out of sight. Comparing two pieces of evidence meant going back up to find one of them. I wanted the case to fit on one screen.

**v8 tried liar logic.** Read what the animals said, then use physical clues like paw prints or how high an animal could jump to check their stories. The thief would lie. A high shelf, for instance, could narrow down which animals could have reached the missing food. The first case worked for me as a tutorial. By the second, I could get the answer without looking closer. It felt like a knights-and-knaves puzzle, the kind where you work out who is telling the truth by comparing statements. I wanted the room itself to give me a reason to look.

**v9 made the room a 3D diorama.** Drag with one thumb and it snaps to one of eight views. Tap and the camera moves closer. A clue can sit behind a piece of furniture or come into view when fragments line up from the right angle. With Night Replay you can move from 10 pm to 6 am and see what changes in the room. The last step was an accusation with three parts. **WHO** got up to mischief, **WHY** they lied and **HOW** they did it. The sheet could account for a second animal hiding mischief of its own.

![Diagram showing text and echoes in v6, liar logic and animal clues in v8, and 3D rooms and Night Replay in v9. Every version had the player gather evidence and make an accusation.](/img/blog/critter-shelved/versions.svg "The tools for finding evidence changed. The basic play stayed the same.")

## What the tests proved

By v9 we had five cases and a solver that tried the possible answers against the evidence. In one pass it found six answers that fit each of the last two cases. A separate visibility check found eight clues with no clear line of sight. We adjusted the cases until every one had a single answer supported by evidence the player could reach. That mattered to me. If you do the work and two stories still fit, getting the right one comes down to luck.

I also had AI agents review the game by trying to break it. They found that you could give up, read the solution and enter it for an A. Night Replay let you log certain clues before the thing that left them had even happened. We fixed those, and we changed the scoring so a correct accusation without enough evidence to prove it got a “Lucky guess” result and a capped score. The last build passed 103 out of 103 automated browser checks across eight screen sizes. The solver passed all five cases.

![The accusation sheet showing Who, Why and How, with Hedgehog selected and the other answers blank](/img/blog/critter-shelved/accusation.webp "The v9 accusation sheet asks for the animals involved, their motives and their methods.")

## What my thumb did

“I was expecting for bread bin to open” was one of my notes. The game zoomed in on a bin that looked like it should open. We made it open. When I wrote “I think, this time, it's too hard”, there were concrete things to fix there too. We enlarged the touch targets for clues and made sure the hints didn’t run out while a required clue was still missing. Turning the phone sideways gave the room more space. Then came “it looks weird on the pc”, so we reworked the wide layout and tucked the notebook behind a button. Each change made sense when I played that part of the game.

![The baker’s kitchen on an 844 × 390 landscape screen with the suspects and controls on the right](/img/blog/critter-shelved/room-landscape.webp "Turning the phone sideways gives the room about two-thirds of the screen.")

The last note was different. I was describing a strategy that worked. A wrong accusation cost points. A hint cost points. Tapping another object cost nothing. The safest thing to do was keep tapping and turning until I had enough in the notebook, then submit once. I could have the proof in the notebook without ever forming a hunch about where to look next. I’d built a scavenger hunt, with most of the thinking squeezed into the last screen.

Making a clue harder to tap would only make that hunt slower. I could give each case a limited number of inspections. Then I’d have to choose whether the bread bin was worth one of my taps. That choice only works if the room gives me a reason to choose one object over another. A limit on blind tapping would make missing a clue feel worse.

The other approach is to let me gather everything and put more of the puzzle in the answer. *The Case of the Golden Idol* and *Return of the Obra Dinn* are inspirations for that. Imagine a sentence with blanks for who moved an object, where they put it and why they moved it. Two names can fit the first blank on its own. Working out where the object ended up might rule one of them out. The evidence can be right in front of you and you still have to build a story that holds together.

![The final PC layout with a large kitchen view and the notebook collapsed to a button beside the room](/img/blog/critter-shelved/room-pc.webp "On PC, the last layout gave the kitchen more space and opened the notebook on demand.")

## Why I stopped

::diagram critter-shelved-decision "Tapping cost nothing, so the safest play was to sweep the room and submit once. I weighed two fixes, then shelved Critter to test a different way to play."

“I'm honestly thinking if I should shelf Critter. We've tried a few but doesn't feel like it would work.”

The rooms looked better, the cases got fairer and the buttons worked. From v6 to v9, I still spent most of my time getting evidence and saved the decision for the end. Fourteen rounds on v9 made the game easier to use. That work was already done, and doing another round just because I’d spent so much time on it would have been sunk cost. What I wanted to test next was a different way to play.

For my next game I’ll start with one case in text or on paper. I’ll hand someone the clues and see if they can tell me what happened and point to the detail that changed their mind. I’ll decide when to stop before I start building. If players keep sweeping up clues and guessing after a change to the rules, that’s a reason to shelve the idea. As soon as there’s a phone version, I’ll watch someone play it with a real thumb and see what they actually do. A passing test suite tells me the game works as written. I have to play it to find out if I want another case.

Critter is still playable at [jasmantan.com/critter](/critter/).
