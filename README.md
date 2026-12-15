# Prune

**Review who you follow on X, one account at a time.**

A following list can outlive the projects, companies, and interests that built it. If you’ve hit a following limit, scrolling through thousands of profiles to find accounts you no longer want to follow is slow. Prune runs on your computer and builds a shortlist you can check yourself. It never automatically unfollows anyone.

![Prune’s demo dashboard showing inactive, low-activity and muted accounts flagged for review](docs/screenshots/following.png)

*All screenshots use built-in demo profiles and sample posts.*

## Try it without an X account

You’ll need [Node.js](https://nodejs.org/) 22.13 or newer and npm.

```sh
git clone https://github.com/jmsbtlr111/prune.git
cd prune
npm ci
npm run dev
```

Open **[127.0.0.1:3000](http://127.0.0.1:3000)**. Demo mode lets you try every review decision without signing in or using X credits. Choose **Demo mode → Reset demo** to start over.

## Review a shortlist

1. **Choose your rules.** Flag long silences, infrequent posting, muted accounts, or words in a bio. Unknown activity isn’t counted as inactivity.
2. **Check for a change of status.** Open **Status review** to find signs of acquisitions, shutdowns, moves, or deactivated accounts. Try **Evidence → Exclude context only** to set aside weaker matches like a founder’s previous job.
3. **Start review.** Compare highlighted evidence with a post or timeline preview. **Protect** keeps an account off future shortlists. **Skip** moves on for now. **Unfollow** acts on one account immediately; there’s no bulk action or automatic undo.

![Review of a demo studio showing separate shutdown and acquisition evidence beside a sample post](docs/screenshots/review.png)

<details>
<summary>See the audit rules and status filters</summary>

<img src="docs/screenshots/rules.png" alt="Configurable audit thresholds and bio keywords" width="480">

![Status review showing the difference between direct wording and possible career history](docs/screenshots/status.png)

</details>

## Connect your own account

> **X API costs:** Signing in reads your profile. Syncing a large following list can consume paid credits. Check [X’s pricing](https://docs.x.com/x-api/getting-started/pricing) and your spending limit first. Filtering, reloading, and restarting don’t trigger another sync.

1. In the [X Developer Console](https://console.x.com/), create a **Native App** with OAuth 2.0 and read/write access. Register `http://127.0.0.1:3000/auth/callback` exactly.
2. Choose **Connect X**, enter the public OAuth Client ID, then **Continue to X**. On macOS, **Save to Keychain** remembers the app credentials, not your signed-in session. [Web App and other setup options](docs/guide.md#oauth-app-credentials-in-macos-keychain).
3. Choose **Sync following** when you’re ready. If interrupted, use **Resume sync** to continue from the last saved page. **Save latest post evidence** is optional and off by default. Without saved text, status checks use bios, not the contents of embedded posts.

## Privacy and limits

- Run Prune locally, not as a public server. The following cache is **unencrypted** under `~/.prune/following/`. The browser also keeps a local copy, rules, protected accounts, and decision history. OAuth access tokens stay in server memory.
- In live reviews, official widgets contact X. If a post or timeline is private, unavailable, or rate-limited, use **Open on X**. A match is a clue, not proof that a company closed.

[Full guide](docs/guide.md) · [Storage and deletion](docs/guide.md#local-following-data-and-charges) · [Tests](docs/guide.md#testing)
