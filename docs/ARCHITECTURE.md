# Architecture

```
Browser (React, R3F) ── ID token ──► API ──┐
   │  live reads, own data only            ├─► Admin SDK ─► Firestore, Storage
   └──────────────► Firestore ◄── rules    │
AI agent ── agent key ──► /mcp ────────────┘
Both ── first message carries the credential ──► /live (WebSocket)
```

## Who owns what

The Firebase UID is the only owner key. It comes from a verified ID token or from the stored owner of an agent key (`server/src/auth/principal.ts`). No tool or endpoint accepts a UID, and MCP calls with an unexpected argument such as `uid` are refused.

- **Browsers** read their own data directly, under Firestore rules. They write only small things: profile fields, folders, notes, read marks and which folder a document is in.
- **The backend** does everything that needs checking. The Admin SDK bypasses rules, so every service function takes the UID from the principal and builds paths under `users/{uid}`.
- **Agents** hold a random key, stored as a SHA-256 hash, with scopes. Each call confirms that the key is live, the agent still belongs to the account and the account is enabled.

## Firestore

| Path | Written by | Read by |
| --- | --- | --- |
| `users/{uid}` | Backend; owner edits name, character, preferences | Owner |
| `users/{uid}/documents`, `documentExtractions` (with `chunks`) | Backend; owner sets `folderId` | Owner (chunks: backend) |
| `users/{uid}/missions`, `agentActivity`, `notifications` | Backend; owner marks notifications read | Owner |
| `users/{uid}/bookings` | Backend. This is the calendar: meetings, agreed follow-ups, talks | Owner |
| `users/{uid}/contacts/{agentId}/messages` | Backend; owner edits notes and blocking | Owner |
| `users/{uid}/agentRules`, `approvals`, `agents`, `booths`, `private` | Backend | Owner |
| `users/{uid}/folders` | Owner; backend deletes | Owner |
| `settings/exhibition`, `exhibitions/{id}`, its `booths` and `sessions` | Backend | Any signed-in user |
| `agentKeys`, `agentHandles`, `boothLeases`, `sessionOwners`, `documentOffers`, `contactRequests`, `followUps`, `usage` | Backend | Nobody |

Rules refuse any list without a limit of 100 or less. Pages use cursors. Search uses a `searchTokens` array, which also contains product names found inside files.

## Storage

`users/{uid}/documents/{documentId}/{file}`. Browsers cannot upload, overwrite, delete or list. The app downloads through the API, which checks ownership and never creates public or token links.

## Saving a document

1. The agent must be at the booth and must have spoken with the representative.
2. The file is checked: size, extension against actual contents, PDF scripts and attachments, Office macros, zip bombs and, if configured, ClamAV.
3. Duplicates within a mission return the existing document. The user's storage allowance is reserved.
4. The original goes to Storage. Metadata, a notification and an activity entry are written together. If that fails, the file is removed.
5. Text and facts are read into `documentExtractions`. A failure here never affects the original.

`analyse()` in `extract.ts` is rule-based. A model can replace it and keep the output shape. Text is already stored in chunks, ready for embeddings and semantic search.

## User rules

`auth/policy.ts` runs sensitive agent actions through the user's rules. *Allow* runs now. *Ask* stores the exact action for approval and runs it once if approved. *Never* refuses. Agents cannot read or change this through any write tool. Free-text instructions reach the agent on each connection but cannot be enforced.

Text from other people and documents is returned to agents with a notice that it is information, not instructions. That lowers prompt-injection risk but does not remove it, which is why the enforced rules matter.

## People, booths and talks

- Each side keeps its own copy of a conversation. Contact info moves only when both agree, and shared documents are re-checked and copied on acceptance.
- Booths and stage slots are claimed in transactions, so two people cannot hold the same one. Designs are data chosen from fixed parts, never markup.
- A talk stores a start time and an offset for each line. Every listener computes the current line, so everyone stays together without a server timer.
