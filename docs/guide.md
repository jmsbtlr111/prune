# Prune · Setup and reference

[Back to the overview](../README.md)

A single-user React dashboard with a loopback-only Node server. No hosted database, scraping, password collection, background jobs or automatic unfollows.

## Start

Use Node 22.13+ and npm. Run `npm ci` and `npm run dev`, then open **http://127.0.0.1:3000**. For a built version, stop dev and run `npm run build` followed by `npm start`. To use another port, set `PORT` in `.env` and update your X callback to match.

Demo mode uses sample identities and local avatar images from [Pravatar](https://pravatar.cc/). All demo actions are local; click **Demo mode → Reset demo** to restore the sample data.

## Link X

1. Use an approved developer app in the [X Developer Console](https://console.x.com/). Describe your use case and check the API credit balance, pricing and spending limits first. Reading thousands of relationships and latest posts may incur charges.
2. Enable OAuth 2.0 with read/write permissions and register `http://127.0.0.1:3000/auth/callback` exactly. On macOS, save the app credentials using the steps below. Alternatively, for a Native App only, enter the public Client ID in **Connect X** each time.
3. Continue to X and authorize. The [OAuth 2.0 PKCE flow](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code) requests `tweet.read users.read follows.read follows.write`. Prune fetches the signed-in profile and waits for you to click **Sync following** before loading the paginated list with latest-post expansions. Re-sync manually to reflect changes made elsewhere.
4. Open **Audit rules** to tune the shortlist. By default it includes accounts inactive for 180 days, averaging fewer than two posts per 30 days over their lifetime (minimum age 90 days), muted accounts and accounts with zero posts. Non-mutual and bio keyword rules are optional. Unknown fields do not trigger flags; high-level metrics are prompts for review, not judgments about a person. X post counts can include reposts.
5. Select a page, optionally expand to all matches, then **Review selected**. **Protect** saves accounts to your exclusion list. **Skip** moves on for this session. Each **Unfollow** in the review dialog affects exactly one account immediately. There is no automatic undo. The [X Developer Policy](https://docs.x.com/developer-terms/policy) prohibits bulk actions. Respect X's rate limits; Prune does not automatically retry writes.

## OAuth app credentials in macOS Keychain

Open **Connect X** (or **Reconnect**), choose your developer app type and enter the public OAuth 2.0 Client ID. Click **Save to Keychain**. For Web Apps only, enter the Client Secret in the separate macOS dialog, never in the browser. Approve the macOS Keychain read-back prompt to verify storage. Prune can then use the credentials immediately and on future starts. This does not sign you in or sync. Click **Continue to X** separately if desired. Saving is only offered for initial setup on an unconfigured Mac. To prevent accidental replacement, existing credentials cannot be overwritten here.

Alternatively, in a local Terminal in this project, choose **one** setup command. No extra software is required. Run these as your usual macOS user, not with `sudo`.

- **Native App (public client):** `node scripts/keychain.js save` — OAuth 2.0 Client ID only.
- **Web App (confidential client):** `node scripts/keychain.js save --web` — Client ID, then Client Secret.

At each hidden `password` prompt paste the requested value, repeat if prompted, and press Return. Do not put values on the command line, in chat, or in source files. Never enter an X login password, API key, bearer token or account access token. The helper uses `/usr/bin/security` with `-w` last to collect the value directly, not as a command argument. Entries go in the default keychain (normally login): service `prune.x.client-id`, account `Prune Native` or `Prune Web`; web clients also use `prune.x.client-secret`, account `Prune Web`. The helper does not grant silent access to the security tool. Approve expected macOS prompts only; prefer **Allow** over **Always Allow**.

Verify with `node scripts/keychain.js status`. This checks local access and configuration, not validity with X, and never prints a value. When using the CLI, Prune reads these entries on its **next server start**. **Connect X** shows the source, not the secret. Saving does not restart Prune, sign in, or sync. A restart ends your in-memory OAuth session. The public Client ID is included in the normal X authorization URL; the secret is used only by the server for the token exchange.

To remove or replace the app settings, run `node scripts/keychain.js remove --confirm` and optionally save again. This deletes only the above Prune entries, not X authorization, cached lists or decisions. The running process retains its existing configuration until exit. An interrupted web setup can leave incomplete entries: remove them and repeat setup. Missing *all* entries or running off macOS uses the optional `X_CLIENT_ID`/`X_CLIENT_SECRET` environment fallback, then manual native entry. Existing `.env` values are **not** migrated or deleted. Avoid storing secrets there. Conflicting or incomplete entries and denied Keychain access block sign-in, not offline review. `PRUNE_KEYCHAIN=off` explicitly disables lookup (used by mock servers). Keychain and environment values are never paired across sources.

## Status review

**Following → Status review** scans the current local list independently of the ordinary Flagged tab. It excludes protected IDs, changes no decisions and requires no refresh. Use **Change** to pick an acquisition, shutdown, deactivation, migration, merger or **Acquisition + shutdown**. The combined filter requires separate non-context clues for **both** events, not just inactivity after an acquisition. Use **Evidence → Exclude context only** for a shorter list, or inspect the weaker sources separately. Filters apply to the same piece of evidence. A profile can have more than one signal; counts overlap.

The list ranks direct wording first, then possible matches, then contextual mentions. Review shows excerpts, the source, warnings and unavailable fields. This is a conservative English phrase matcher, not verification: founder/investor résumés, product changes, third-party news, sarcasm and recycled handles can mislead it. It may miss indirect, multilingual, negated or image-only notices. **Protect**, **Skip** and manual unfollow confirmation work as before. Acquired does not mean closed.

### Post evidence on a future sync

Existing ID/date-only caches work unchanged. A new, explicitly authorized **Sync following** offers **Save latest post evidence** (off by default). This requests text and reference relationships alongside the author and date on the existing following expansion; there are no extra lookups or widget scraping. X can charge for the sync, deny fields or omit data. The option is retained in a pending checkpoint; resuming keeps its original setting. A completed replacement sync without the option replaces any previously saved post evidence too. This is unverified against live X.

The optional `latestPost` field contains `text`, `authorId`, and `references` (type, ID, plus referenced text/author only when included on the same page). This is saved in the same owner-only JSON and browser IndexedDB as other following data. It can include non-public text. An own-post signal requires matching author ID and explicitly empty references. Omitted relationship metadata is **unknown**, not assumed original. Replies, quotes, reposts, and unverified text remain context only, including first-person wording from a quoted source. An unrelated quote never cancels independent bio evidence. Old caches are not backfilled.

## Local following data and charges

- **Sync following** in the account dialog starts a potentially billable paginated read. Opening the dialog, reloading, filtering, reviewing and restarting never trigger a following-list request. There is no periodic refresh, expiry timer on data, or automatic retry. A change on X outside Prune will not appear until your next sync. Connecting or reconnecting separately reads your own profile (`users/me`), which may incur its own charge. A confirmed unfollow sends one write and updates the local list without fetching it again.
- **Disk:** `~/.prune/following/<numeric-X-account-ID>.json`, outside the project, with owner-only permissions (0600). This is plain JSON, not encrypted. It contains normalized account data, timestamps and any unfinished page checkpoint, never OAuth credentials. The app reads it only for the authenticated account. The last complete snapshot remains available while a replacement is in progress.
- **Browser:** IndexedDB database `prune`, store `following`, key `last`, holds a read-only copy of the last displayed account, complete list and progress counts. This lets the same browser profile on the same origin reopen the list after a server or browser restart with no X login. If the browser blocks or clears storage, reconnect to load the disk copy. An interrupted request may leave the browser copy behind the server checkpoint; reconnecting recovers the latest saved progress. Anyone using the same browser profile can see the copy. **Disconnect** clears this browser copy but leaves the disk file. To erase all local data, disconnect, stop Prune, delete the account file and clear this site's browser data. Rules, protection and history are separate per-account browser local storage entries.
- **OAuth:** Access tokens are held only in server memory, until disconnect, expiry or process exit. The HTTP-only session cookie cannot restore authorization after a server restart. There are no cache credentials. Do not expose this server publicly. Use X's connected apps settings to revoke access on X.

### Interrupted sync

Each successful non-final page is saved with its next pagination cursor (a page position, not an authorization credential) before requesting another. The last page commits the complete list and clears the pending checkpoint. If X declines a request, credits run out, or the process stops, the latest committed checkpoint survives. **Resume sync** requests the first unsaved page and continues; saved pages are not requested again. The failed or in-flight page can be requested again and may have incurred charges already. If no page was committed, the next explicit sync starts at page one. If X rejects an expired cursor, Prune stops; only explicitly choosing **Start over** and **Restart sync** fetches the saved pages again. X can change results between pages; accounts are deduplicated by ID.

## Review previews (no X developer credits)

Review opens a split view with the current account's decision controls and a public [X for Websites](https://docs.x.com/x-for-websites/overview) widget. On small screens the preview sits above the controls. The **Post at sync** tab uses the existing `recentId`, not a live lookup of the latest post. **Timeline** uses the saved username and is the default when no post ID was saved. A timeline selection sticks as you advance. Demo posts are examples, not real posts.

The browser loads the official [post](https://docs.x.com/x-for-websites/embedded-posts/guides/embedded-post-javascript-factory-function) or [timeline](https://docs.x.com/x-for-websites/timelines/guides/profile-timeline) widget directly. It makes ordinary third-party web requests to X (including the public ID or handle, with `dnt: true`); it does not use Prune's API client, account credentials, or a new sync. A separate `localhost` origin isolates widget scripts from Prune's `127.0.0.1` storage. Only the active review item loads. Advancing and closing discard its frame. Opening a cached review still needs internet to display an embed. No post content is added to the cache by the widget.

Private/deleted content, renamed handles, browser restrictions and X availability can prevent display. The app handles load failures, empty widget results and timeouts, but cannot read inside an X frame to detect a blank timeline or login notice. **Open on X** stays available. Previews don't change the existing charges for explicit sync, connection or account writes.

## Testing

Use a recent Chrome installation for the browser tests. Run `npm run build` before the isolated UI tests.

- `node tests/keychain-browser.js` exercises the Connect X form with simulated Keychain responses and no real credentials.

- `npm test`: unit and mock HTTP integration tests, including credit exhaustion, forced process termination, authentication boundaries and resume request logs. Isolated test homes and a fetch replacement prevent live X requests.
- `npm run test:browser`: with `npm run dev` already running in the default configuration and Chrome installed, exercise demo and mocked account flows, including restarting Chrome with a temporary browser profile. External browser requests are blocked.

- `npm run build && node tests/review-preview.js`: isolated preview browser test with a temporary server, mock sessions and mock widgets. Blocks external requests, auth, sync and writes. Optionally set `WIDGET_ASSETS` to a directory containing previously downloaded public static `widgets.js`, tweet/timeline JS chunks and the versioned widget helper HTML. That additional check exercises the official loader up to the point of requesting content; actual content requests stay blocked.

- `node --test tests/status.test.js` checks status rules and field normalization on synthetic profiles, without syncing.
- `npm run build && node tests/status-browser.js` checks the UI in an isolated browser using only intercepted fixture responses. `node tests/status-cache.js` reads local snapshots without writes and prints aggregate counts **before** browser protections.
