<div align="center">

# 💬 AI Pocket

**AI chat, multi-agent meetings, and image generation.**<br>
Bring your own API key and use any compatible provider.

![License](https://img.shields.io/badge/license-MIT-blue)
![Node](https://img.shields.io/badge/tests-node%20%E2%89%A5%2020-339933)
![Runtime deps](https://img.shields.io/badge/runtime%20deps-0-brightgreen)
![Build](https://img.shields.io/badge/build%20step-none-lightgrey)

</div>

---

## Why AI Pocket?

- **Lightweight.** Plain HTML, CSS, and JavaScript. No frameworks, CDNs, or bundlers.
- **BYOK.** API keys are stored in your device's `localStorage`. No application backend or analytics.
- **Provider freedom.** OpenAI, OpenRouter, a local server, or any compatible provider.

## Quick start

All you need is Python 3:

```bash
python3 dev-server.py        # or: python3 dev-server.py 3000
```

1. Open `http://127.0.0.1:8080/` (from a phone, use the `HP/LAN` address printed in the terminal).
2. A fresh install starts in **Mode Uji Coba** (trial mode): you can chat immediately without an API key. When you want better quality, go to **⚙ Settings → Provider** (labeled **Pengaturan → Provider** in the UI), enter your own **Base URL** (e.g. `https://api.openai.com/v1`), **API Key**, and model, then click **Save**.

> [!WARNING]
> By default, `dev-server.py` listens on `0.0.0.0` and serves **every file in the folder**,
> including hidden files and logs. Use it only on trusted networks, or restrict it with
> `AIPOCKET_HOST=127.0.0.1`.

Text assets are gzip-compressed, and versioned asset URLs (`?v=...`) are cached by the browser.
On a public deployment, set `AIPOCKET_NO_RELOAD=1` to disable the dev auto-reload polling.

## Features

|                             |                                                                                                                                  |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 💬 **Multi-session chat**   | Local history, automatic titles, image and text file attachments; tap an image to open it full-size                              |
| 🧑‍⚖️ **Multi-agent meetings** | 2–5 agents (each with its own provider/model), 1–3 rounds, then a judge decides. You can jump in anytime                         |
| 🔗 **Source citations**     | Manual, built-in web search (SearXNG + Wikipedia), or optional Tavily; numbered `[S#]`. Unknown citations are highlighted in red |
| 🎨 **Image generation**     | Text-to-image and reference-based editing; PNG/JPEG/WebP. Disabled by default                                                    |
| 🧮 **Built-in renderer**    | Markdown, GFM tables, a LaTeX subset, `\ce{...}`, `think` reasoning blocks                                                       |
| 🔀 **Multi-provider**       | Up to 20 providers, each with its own key and model list                                                                         |
| 🪵 **Debug log**            | Last 150 entries, with secrets masked                                                                                            |

One meeting costs **(number of agents × rounds) + 1** model calls. Each follow-up message you send after
the meeting ends starts another round plus a judge call.

## Architecture

```mermaid
flowchart LR
    B["Browser<br/>(UI + localStorage)"] -->|"/chat/completions<br/>/images/*"| P["Provider<br/>OpenAI-compatible"]
    B -.->|optional Tavily| T["Tavily Search"]
    B -.->|"if CORS is rejected"| X["dev-server.py<br/>/proxy"] -.-> P
    B -.->|"built-in search"| S["dev-server.py<br/>/search"] -.-> W["SearXNG<br/>+ Wikipedia fallback"]
```

All scripts are _classic scripts_ sharing a single global scope. **The order of `<script defer>` tags in
`index.html` is the dependency order.**

<details>
<summary><b>Project structure</b></summary>

```text
.
├── index.html              # markup
├── assets/
│   ├── css/                # base, layout, chat, math, components
│   └── js/
│       ├── theme.js        # theme, loaded in <head>
│       ├── config.js       # state, migration, localStorage
│       ├── dom.js          # DOM helpers
│       ├── log.js          # logging, masking, URL/error utilities
│       ├── math.js         # LaTeX + chemistry renderer
│       ├── markdown.js     # markdown renderer
│       ├── navigation.js   # tabs and feature flags
│       ├── settings.js     # settings panel
│       ├── chat.js         # message bubbles and attachments
│       ├── sessions.js     # session drawer + desktop sidebar
│       ├── composer.js     # send chat messages
│       ├── image.js        # image generation, validation, conversion
│       ├── rapat.js        # multi-agent meetings and citations
│       ├── picker.js       # modern select picker: bottom sheet / popover
│       └── main.js         # initialization
├── tests/                  # node:test + jsdom
└── dev-server.py           # static server, auto-reload, proxy
```

</details>

## Deployment

### Static hosting (Vercel, etc.)

Import the repository, select the **Other** preset, leave Build Command empty, and set the Output
Directory to `.`. Do not put API keys in environment variables, and do not host a proxy on Vercel (its usage
policy prohibits it). Static hosting has no `/search` endpoint, so use manual sources or configure a
Tavily key.

### VPS + Caddy (with proxy)

Copy **only** `index.html` and `assets/` into the public folder, let Caddy serve them, and forward only
`/proxy/*` and `/search` to `dev-server.py`:

```bash
AIPOCKET_HOST=127.0.0.1 python3 dev-server.py 8080
```

```caddyfile
ai.example.com {
    handle /proxy/* {
        reverse_proxy 127.0.0.1:8080
    }
    handle /search {
        reverse_proxy 127.0.0.1:8080
    }
    handle {
        root * /srv/ai-pocket-public
        file_server
    }
}
```

Then set the provider Base URL to `https://ai.example.com/proxy/v1`.

## CORS proxy

Some providers reject requests from browsers (shown as _"Tidak bisa terhubung ke server"_ — unable to
connect to the server). Point the Base URL to `http://<host>:8080/proxy/v1`.

| Environment variable     | Default                  | Purpose                     |
| ------------------------ | ------------------------ | --------------------------- |
| `AIPOCKET_HOST`          | `0.0.0.0`                | Bind address                |
| `AIPOCKET_PROXY_TARGET`  | `https://subgate.web.id` | Upstream, **without** `/v1` |
| `AIPOCKET_PROXY_TIMEOUT` | `180`                    | Upstream timeout (seconds)  |

The proxy forwards the `Authorization` header without storing keys or request bodies. It has **no
authentication or rate limiting**, so anyone who can reach it can use it as a relay to the upstream.

## Mode Uji Coba (trial mode)

A fresh browser profile gets a default provider named **Uji Coba** with Base URL `/demo/v1`. It can
chat without any API key: the browser calls the local `dev-server.py` demo endpoint, which forwards
the request server-side to a public OpenAI-compatible upstream and locks the model. The demo model
has limited quality and speed; the UI shows a notice in Chat, Rapat, and Image tabs.

- Only `POST /demo/v1/chat/completions` (and `GET /demo/v1/models`) are available. Image generation is
  not supported in trial mode.
- Rate limits are enforced in memory: per client IP per minute, per client IP per day, and a global
  daily cap. `X-Forwarded-For` is used when present (e.g. behind Tailscale Funnel); otherwise the
  socket address is used.
- The default upstream is a third-party public service (`api.apisfreellm.com`, model `free-ai`). It
  may change, rate-limit, or disappear at any time. Do not send personal or confidential data in trial
  mode. For serious use, switch the provider to your own API key in Settings.
- Existing saved providers are never replaced. Trial mode is only the default for a fresh config; the
  `/proxy/v1` CORS proxy remains separate and is unaffected.

| Environment variable         | Default                          | Purpose                                  |
| ---------------------------- | -------------------------------- | ---------------------------------------- |
| `AIPOCKET_DEMO_UPSTREAM`     | `https://api.apisfreellm.com/v1` | Upstream base for demo chat              |
| `AIPOCKET_DEMO_MODEL`        | `free-ai`                        | Model forced by the server               |
| `AIPOCKET_DEMO_KEY`          | empty                            | Optional upstream key (never sent to UI) |
| `AIPOCKET_DEMO_TIMEOUT`      | `90`                             | Upstream timeout (seconds)               |
| `AIPOCKET_DEMO_MAX_BODY`     | `262144`                         | Maximum request body (bytes)             |
| `AIPOCKET_DEMO_MAX_TOKENS`   | `1200`                           | `max_tokens` sent to upstream            |
| `AIPOCKET_DEMO_RPM`          | `30`                             | Requests per IP per minute               |
| `AIPOCKET_DEMO_DAILY_PER_IP` | `300`                            | Requests per IP per day (UTC)            |
| `AIPOCKET_DEMO_DAILY_TOTAL`  | `2000`                           | Global requests per day (UTC)            |

## Built-in web search

Meetings can search for sources without an API key. The browser calls `/search?q=...`; `dev-server.py`
queries a SearXNG JSON endpoint (default `https://searxng.world`), filters spam and low-relevance
results, prefers distinct domains, and falls back to Wikipedia when needed. A Tavily key is optional:
when set, Tavily is tried first and the built-in search is used if Tavily fails or returns nothing;
meeting follow-ups search the web again with the latest message. Use **Test Tavily key** in Settings to
verify the key, and note the browser calls `api.tavily.com` directly first, falling back to the
same-origin `/tavily/search` relay in `dev-server.py` if that request is blocked.
Agents are instructed to check relevance, credibility, and corroboration across sources.

| Environment variable        | Default                 | Purpose                          |
| --------------------------- | ----------------------- | -------------------------------- |
| `AIPOCKET_SEARX_URLS`       | `https://searxng.world` | Comma-separated SearXNG bases    |
| `AIPOCKET_SEARCH_TIMEOUT`   | `8`                     | Search fetch timeout (seconds)   |
| `AIPOCKET_SEARCH_CACHE_TTL` | `600`                   | In-memory result cache (seconds) |

Search results are heuristic, cached in memory, and depend on a public SearXNG instance; they are not a
guarantee of truth. The `/search` endpoint has no authentication either, so avoid exposing it if you do
not want others querying it through your deployment.

## Privacy & security

- Requests are sent to the active provider (or to each agent's provider during a meeting).
- When web search is enabled and a Tavily key is set, the meeting topic and question are sent to
  `api.tavily.com` (with built-in search as fallback).
- Without a Tavily key, the meeting topic and question are sent to the configured SearXNG instance and,
  if needed, the Wikipedia API.
- API keys are stored **unencrypted** in `localStorage`. Do not use on shared devices.
- Model output is escaped, image URLs are validated, and external links use `noopener,noreferrer`.

For vulnerability reporting, see [SECURITY.md](SECURITY.md).

## Development

```bash
npm install
npm test               # node:test + jsdom, fetch mocked
npm run format         # prettier --write .
npm run format:check
```

CI runs format checks and tests on every pull request and every push to `main`.

**Contributing:** create a branch, add tests for behavior changes, make sure `npm test` and
`npm run format:check` pass, then open a pull request.

## Screenshots

|                                             Chat                                              |                                               Multi-agent meetings                                               |                                              Image generation                                              |
| :-------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/chat-dark.png" alt="AI Pocket chat view in dark mode" width="250"> | <img src="docs/screenshots/rapat-dark-v2.png" alt="AI Pocket multi-agent meeting view in dark mode" width="250"> | <img src="docs/screenshots/image-dark.png" alt="AI Pocket image generation view in dark mode" width="250"> |

_Demo data shown; the application interface is currently in Indonesian. Image generation is opt-in in Settings → General._

## Limitations

- Only the `/chat/completions`, `/images/generations`, and `/images/edits` endpoints are supported.
- No streaming yet; responses are awaited in full.
- Regular chat does not have a Stop button yet (meetings do).
- Built-in web search depends on a public SearXNG instance and heuristic filtering; quality can vary.
- A model that returns empty content is retried once; tool-call replies are retried with a no-tools instruction, and persistent failures include the provider's `finish_reason`.
- LaTeX is a lightweight subset, not a replacement for KaTeX/MathJax.
- Limits: 50 chat sessions and 20 meetings.

## License

[MIT](LICENSE) © 2026 [rafiikysn](https://github.com/rafiikysn)
