---
name: architecture
version: 1.7.2
description: Design deep modules with narrow interfaces and sketch two competing structural options before writing code across module boundaries.
---

# Architecture

Shape boundaries before locking callers into brittle internals.

## Principles

1. **Model the domain**: Represent state machines, variants, and invariants in typed structures or lookup tables rather than scattered conditionals.
2. **Design it twice**: Sketch two genuinely different shapes (types, module boundaries, ownership) before picking one.
3. **Prefer deep modules**: Small public surface hiding rich, cohesive implementation behind clear boundary validation.
4. **Keep callers decoupled**: Stable domain modules must never import volatile transport, CLI, or UI details.
5. **Single owner per state**: Every mutable table, lock, or record has one authoritative writer.
