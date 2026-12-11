---
name: build-right-engineering-principles
description: Engineering design and review standard for open-sirius. Use when choosing technologies, service boundaries or storage models; splitting modules or packages; creating or changing a public contract (event payloads, wire formats, HTTP APIs, Valkey keys, tables); writing a /speckit-plan; adding an adapter or test double; reviewing implementation quality or over-engineering risk; planning tests; handling side effects, errors, observability or security; or deciding whether a markdown rule needs an enforceable check.
---

# Build Right engineering principles

A design and review lens, not a workflow step. Spec Kit (`/speckit-*`) is the workflow; this skill is
what you apply inside it, mainly in `/speckit-plan`, before `/speckit-implement`, and when reviewing.

Adapted for Claude Code and this repository from
[pax-k/build-right](https://github.com/pax-k/build-right/tree/main/skills/build-right-engineering-principles)
(MIT; see [LICENSE](LICENSE)).

## Required reading

- Read [references/principles.md](references/principles.md) before making or reviewing a change that
  touches technology or storage choices, service or package boundaries, public contracts, adapters,
  side effects, errors, observability, security, testing strategy, over-engineering risk or
  enforceable policy.
- Skip it for routine doc edits and roadmap bookkeeping unless they raise one of those questions.
- The [constitution](../../../.specify/memory/constitution.md) outranks this skill. Its MUSTs are
  gates; these principles are guidance.

## How to apply it

1. Name the surface being changed: requirement (roadmap entry), boundary, module responsibility,
   dependency direction, contract, adapter, state, side effect, failure path, test, evidence or
   policy.
2. Walk the review checklist in the reference.
3. Separate guidance from enforcement. A principle is only guidance until a type, test, schema,
   check or gate backs it.
4. Prefer the smallest correction that keeps local patterns and reduces real risk. Don't add an
   abstraction just because a principle names one (deletion test; one adapter is hypothetical, two
   make a seam).
5. When the same finding repeats, propose an enforcement surface (a test, a check script, a
   constitution amendment) instead of more prose.
6. For a consequential public interface (a contract in a Principle V home), run **Design It Twice**
   from the reference before implementing, and record the choice in the plan's `research.md` or an
   ADR.
7. Record significant architecture or contract choices in an ADR (`docs/adr/template.md`) or
   ARCHITECTURE.md.

## Closeout

End a review or design pass with:

```text
Principles applied: <areas reviewed>
Required changes: <none | concise list>
Enforcement gap: <none | check/test/schema/gate needed>
Residual risk: <none | concise risk>
```

Never commit, push, merge, publish or deploy as part of applying this skill; do those only when the
user asks for that exact action.
