# AGENTS.md — `site/`

Guidance for AI coding agents working in this folder. It continues the root
[AGENTS.md](../AGENTS.md), which keeps a short summary of this slice and the
rules that hold everywhere; the reasoning lives here.

## The site

`plectrify.com` — a **fully static** SvelteKit site (adapter-static) served by
an **assets-only Cloudflare Worker**: no server, no database, no
authentication. It is a fourth independent package alongside root tools, `ui/`
and `packaging/`, and the native build neither depends on it nor is depended on
by it.

```sh
pnpm --dir site install    # must run in site/, see below
pnpm --dir site dev        # http://localhost:5173
pnpm --dir site build      # → site/build/, the folder the Worker serves
pnpm --dir site check      # svelte-check
pnpm --dir site run deploy # build, then publish to plectrify.com
```

`www.plectrify.com` 301s to the apex via a proxied CNAME and one Cloudflare
redirect rule, both in the dashboard and neither in this repo — a redirect is
not a deploy, and the edge answers it before any Worker runs. DNS alone could
not: a CNAME makes www _arrive_, and knows nothing of paths or status codes.
`site/README.md` records the rule, since nothing in git will.

`wrangler.jsonc` declares the Worker: `assets.directory` and a custom-domain
route, and deliberately **no `main`** — with no script, every request is
answered by Cloudflare's asset server rather than by code that has to stay
correct. `static/_headers` (caching plus two security headers) is read verbatim
there as it was on Pages, and `not_found_handling` is left at its default so an
unmatched URL is a real 404 — the same reason `fallback` is unset in
`svelte.config.js`. Note `deploy` needs `pnpm run`: bare `pnpm deploy` is one of
pnpm's own subcommands. `wrangler` uploads whatever is in `build/`, so
`wrangler.jsonc` declares `build.command` and wrangler runs `pnpm build` itself
before every `deploy`/`versions upload` — neither a stale local `build/` nor a
CI clone with none at all can ship the wrong thing.

`site/` carries its own `pnpm-workspace.yaml`, whose only job is to make it a
pnpm root. pnpm walks up from the invocation directory looking for one, so
without it the repo root's file is found and the install silently succeeds
having done nothing. **`ui/` and `packaging/` have the same exposure** — if
either ever reports "Already up to date" with no `node_modules`, that is the
cause and the fix is the same file.

Two things about its content are load-bearing:

- **Docs are `.md`** under `src/routes/docs/`, wrapped by
  `src/lib/docs/_docs.svelte` via mdsvex. A new page is a file **plus** an
  entry in `src/lib/docs/nav.ts` — the hand-ordered table of contents, which
  also drives the sidebar and the prev/next links. Use fenced code blocks for
  the ASCII signal-flow diagrams; an indented block does not survive mdsvex.

Design tokens are lifted from `ui/src/app.css` under the _same names_, and the
Inter and JetBrains Mono woff2 files in `site/src/lib/fonts/` are copies of the
app's (in `src/lib`, not `static/`, so Vite fingerprints them and
`hooks.server.ts` can preload them). The site is dark only; the app has both
themes.
