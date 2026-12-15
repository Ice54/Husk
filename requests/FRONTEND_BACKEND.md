# Frontend → backend requests

Use this file as the handoff queue when a frontend change needs a desktop-backend capability, data field, or IPC event. Frontend agents should not edit `desktop/electron/` to work around missing behavior. The backend owner updates each request’s status and the JSON contract when it is implemented.

## Request template

Copy this block under **Open requests** and fill it in:

```md
### FE-### — Short title
- Status: Open
- Priority: Normal
- Frontend location: `desktop/src/...`
- Current behavior:
- Requested backend behavior:
- Proposed JSON contract: `{ "cmd": "...", ... }` / `{ "evt": "...", ... }`
- Acceptance criteria:
- Notes / screenshots:
```

Keep requests specific and user-visible. Do not include secrets, tokens, or private save paths.

## Open requests

_No open requests._

## Completed requests

_No completed requests._
