# Security Policy

## Security model

AI Pocket is a static **BYOK (Bring Your Own Key)** application:

- No application backend, database, or environment variables containing secrets.
- Users' API keys live only in their own browser's `localStorage` and are sent only to the Base URL they
  configure.
- No third-party scripts, analytics, or requests to any domains other than the user's chosen endpoints.

For that reason, never host a version that embeds your own API key in code or in a public serverless
function—anyone could extract and exhaust that key.

## Client-side defenses

- All model-generated HTML is escaped before rendering (`esc()`); no API data is inserted into
  `innerHTML` without escaping.
- Image URLs are validated against an allowlist (`safeImageSrc`): `http(s)` or
  `data:image/(png|jpeg|webp|gif|avif|bmp);base64`. The `javascript:`, `data:text/html`,
  `data:image/svg+xml`, and `file:` schemes, as well as protocol-relative URLs, are rejected.
- Relative URLs returned by the server are resolved against the user's Base URL (`normalizeImageUrl`).
- External links always use `noopener,noreferrer`.
- Debug logs are masked (`maskSecrets`) and store metadata only, never conversation contents.

## Reporting a vulnerability

Do not open a public issue for security problems. Report them through
[GitHub Security Advisories](../../security/advisories/new) for this repository (or DM the repository
owner), including reproduction steps and impact. Response target: 7 days.
