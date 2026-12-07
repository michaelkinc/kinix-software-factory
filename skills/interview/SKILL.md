---
name: interview
description: KSF interview technique for turning an idea into a shared understanding — a distillate of Matt Pocock's grilling (design-tree rounds with recommendations) and Superpowers brainstorming (open vision questions, reflect-back). Used by the chief in /ksf:new and /ksf:feature.
---

# Interview

Goal: a shared understanding with nothing silently assumed — before anyone designs or builds. Inspired by Matt Pocock's *grilling* and obra's *Superpowers brainstorming* (see README credits); written for KSF.

## Part 1 — Vision (open, one question at a time)
- Ask open questions without offering answers: who is it for, what problem, what does success look like, what happens today without it.
- **One question per message.** Follow the energy of the answer; dig where it is vague.
- Every 3–4 answers, reflect back what you understood in ≤200 words: the problem, the users, the core journey, what is out. Ask "Is that right?" Continue until it is.
- Never ask what you can find out yourself (repo, docs, the web). Look it up, then state it.

## Part 2 — Decision tree (rounds, recommendations)
Map the decisions as a tree: each decision unlocks the ones hanging off it. The **frontier** = decisions whose prerequisites are settled. Ask the whole frontier in one round:

```
**Q1 — <title>**: <the question, options if useful>
➡️ Recommendation: <your answer and the one-line reason>
```

- Word each question so "ano"/"yes" accepts the recommendation.
- Recommend the boring, simple option unless the human's goals demand more. Say what each option costs later.
- A question that depends on another open question belongs to the next round.
- After each round, recompute the frontier. Stop when it is empty. There is no question limit — but never pad.

Typical branches: users and roles · core journeys · data and its lifetime · auth · integrations · platforms (web/mobile) · non-functional bar (latency, offline, privacy) · non-goals · stack preferences · hosting · what "done" means for the MVP.

## Part 3 — Close
Write the agreed understanding as a short brief (problem, users, journeys, decisions with reasons, non-goals, open risks). The human confirms it before anything is designed. Save it to `.ksf/notes/` so it survives the session.
