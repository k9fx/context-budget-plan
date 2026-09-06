# context-budget-plan

Plan token budgets across context-window sections. Read an INI file, weigh each section by requested tokens and priority, and cap every allocation at the section's request.

```ini
[system]
tokens = 400
priority = 8

[retrieved-docs]
tokens = 2400
priority = 3
```

Run:

```sh
node --experimental-strip-types src/cli.ts plan.ini --window 8192
```

Output is a table with requested, allocated, and unused tokens per section. Add `--json` for machine-readable results. Tests: `npm test`.
