# Reference

A description of the machinery: commands, options, endpoints, configuration keys, types,
error codes. The reader consults it while working.

## Rules

- Describe; never instruct or argue. Neutral and exact.
- Complete for its subject: every option, every field, every error.
- Mirror the structure of the thing it describes: one section per command, per endpoint,
  per type.
- The same shape for every entry, usually a table.
- Generate it from the source where you can (OpenAPI, CLI help, a schema), and check in CI
  that it is current.
- A short example per entry is fine. A walkthrough belongs in a how-to guide.

## Skeleton

```markdown
# <Subject> reference

<One sentence: what this page covers.>

## <Entry name>

<One sentence: what it is.>

| Field | Type | Default | Description |
|---|---|---|---|
| `<name>` | `<type>` | `<value>` | <What it does.> |

Example:

    <minimal example>
```
