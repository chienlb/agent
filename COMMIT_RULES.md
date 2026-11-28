# Trace — Commit Rules

## 1. Commit message format

Follow Conventional Commits:

```text
<type>(<scope>): <description>

[optional body]

[optional footer]
```

- Use English, imperative mood, lowercase description, no trailing period.
- Keep the subject concise (prefer 72 characters or fewer).
- Each commit should represent one logical change.
- Use a body to explain why a non-obvious change was made.
- Never commit API keys, `.env`, credentials, personal data, or generated build output.

## 2. Types

| Type | Purpose |
|---|---|
| feat | New feature |
| fix | Bug fix |
| docs | Documentation |
| style | Formatting only, no behavior change |
| refactor | Internal restructuring without behavior change |
| perf | Performance improvement |
| test | Add or update tests |
| build | Build system or dependencies |
| ci | CI/CD configuration |
| chore | Maintenance or scaffolding |
| revert | Revert an earlier commit |

## 3. Scopes

Use the affected module or subsystem. Prefer these scopes where applicable:

`config`, `core`, `auth`, `users`, `workspaces`, `conversations`, `files`, `credentials`, `usage`, `llm`, `openai`, `anthropic`, `gemini`, `groq`, `agents`, `runtime`, `orchestration`, `memory`, `knowledge`, `context`, `engines`, `tools`, `mcp`, `workflows`, `prompts`, `guardrails`, `evaluation`, `database`, `redis`, `queue`, `storage`, `security`, `transport`, `observability`, `workers`, `common`, `deps`, `docker`, `ci`.

Scope is optional under Conventional Commits; prefer it for module-specific changes. Add new scopes when new modules are introduced.

## 4. Examples

```text
chore: initialize agentora project architecture
build(deps): install ai provider sdks
feat(llm): define provider interface
feat(openai): implement openai adapter
feat(anthropic): implement claude adapter
feat(gemini): add streaming support
feat(groq): integrate groq provider
feat(runtime): implement agent execution loop
feat(memory): add vectorless retrieval
feat(tools): validate tool arguments
fix(llm): handle provider rate limits
perf(context): reduce redundant token usage
refactor(llm): extract response mappers
test(runtime): cover cancellation scenarios
docs(architecture): document module boundaries
ci: add pull request checks
```

## 5. Breaking changes

Mark incompatible changes with `!` before the colon and explain migration requirements in a footer.

```text
feat(llm)!: change normalized message format

BREAKING CHANGE: Replace the content string with structured content blocks.
```

## 6. Before committing

- [ ] Review `git diff --staged`.
- [ ] Verify no secrets or unrelated files are staged.
- [ ] Run `pnpm lint` and `pnpm build` when available.
- [ ] Run relevant tests (`pnpm test` or `pnpm test:e2e`) when available.
- [ ] Include required database migrations and documentation changes.
- [ ] Ensure the commit message describes the actual change.

## 7. Enforcement

This file is a policy document, not an executable Git hook. For automated enforcement, configure Commitlint with `@commitlint/config-conventional` and a Husky `commit-msg` hook, and validate commits in CI. The scope list above is advisory unless an explicit scope rule is configured.

Reference: https://www.conventionalcommits.org/en/v1.0.0/
