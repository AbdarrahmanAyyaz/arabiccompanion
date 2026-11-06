# Shared learning data and mobile direction

The approved sequence is a responsive hosted web app usable from a phone, with regular app authentication such as Clerk, then a native mobile application later. The learner explicitly deferred auth setup. No Clerk app was created, no auth SDK or keys were configured, and no app or learner data was published during this work. An unused private hosting project was registered before that clarification; its retained identity does not indicate deployment.

## Usable now

- Words, vocabulary review, Chat and Live draw on the same saved library. Pending entries can be searched; only accepted flashcards enter graded recall. Ordinary tutoring remains open to any fuṣḥā topic.
- Practice offers a short word review and Book 2 grammar in the everyday plan. The older verb/pronoun warm-up and canonical Book 2 grading are preserved. Book choices scope flashcards by actual source labels; they do not fabricate Book 1 grammar coverage.
- Word progress has an optional due date and recall streak. Misses return after ten minutes; remembered answers use 1/3/7/14/30-day intervals. Older saves remain valid. Self-reported recall is not mastery.
- Settings can import a full exported learning backup. It unions stable IDs and collection membership, preserves distinct vowelled senses, and asks about competing edits to content, notes, counters or practice. Source absence is not deletion. A current-browser backup downloads before a local merge.
- Chat forks remain separate histories instead of concatenated turns. Repeated imports do not sum the same aggregate history twice. Unresolved variants remain available until a choice is made.

## Prepared, inactive account foundation

`cloud/learning-store.mjs` stores owner-scoped, compressed/chunked snapshots in D1. Compression/chunks accommodate the existing library, which exceeds a single D1 value's size. Writes use a compare-and-swap revision and a unique write token in one database batch, keeping twenty account revisions. Explicit imports and conflicting device copies can be retained as separate recovery backups. Every query is bound to the server-verified user ID.

`src/account-storage.js` isolates device caches by account. `src/account-sync.js` contains acknowledged-baseline merging, local-edit rebasing, conditional polling and conflict handling. Existing progress counters lack universal attempt IDs, so concurrent changes to the same history are choices rather than guessed arithmetic. A future attempt-event ledger can improve this.

`cloud/hosted-api.mjs` defaults to denying access: its authentication adapter is intentionally absent. Client IDs and hosting gateway headers are not login credentials. `X-Noor-Account` is only an assertion checked against an already verified identity to prevent an old tab from uploading into a changed account. It is not authentication. No bootstrap currently mounts the app in hosted mode.

`pnpm build` remains the normal local frontend build. `pnpm build:hosted` packages a Worker for future integration, without private notes, learning exports, environment files or credentials. `.openai/hosting.json` retains the unpublished project's identity and D1 binding; do not deploy this scaffold as a working authenticated app.

## Activation work when resumed

1. Choose and configure regular auth. Clerk is a candidate with React and Expo SDKs. Use its maintained server verifier, with issuer, expiry and authorized-party checks, and a session token on API calls. Verify ownership from that result, never a client-supplied ID. Do not add a ChatGPT login dependency.
2. Implement account bootstrap: load the account-specific cache and its acknowledged revision, preserve dirty or unknown-baseline data, and compare-and-swap cache hydration. Revision zero must use the empty-account baseline, not a newer account snapshot. Account changes must remount or lock the old UI before displaying another user's data.
3. Configure hosting, a domain/HTTPS, owner access and server-only model credentials. A publicly reachable app shell still requires authenticated, authorized data and paid-AI routes. Verify real auth and two independent devices before claiming sync works.
4. Merge each existing browser's full backup, preserving the main Notion library, retained older entries, course imports, personal cards and actual progress. Do not replace it with only a reference snapshot.
5. Add phone installability/offline behavior as needed. For a later Expo/React Native app, reuse the learning API, stable data IDs, curriculum modules and auth user IDs; use secure native token storage and validate native request/origin policy. Native voice/microphone behavior needs its own testing.

The current computer-local app remains the active experience. Phone access and automatic cross-device sync are future activation work, not delivered features.
