# chartbeat-stats

An unofficial [OpenClaw](https://openclaw.ai) plugin, with a bundled skill, that reads live audience stats from [Chartbeat](https://chartbeat.com): the pages with the most concurrent visitors right now, where traffic is coming from, where readers are, and site totals. It was built for newsrooms and works for any site that uses Chartbeat.

> Not affiliated with or endorsed by Chartbeat. Chartbeat and its logo are trademarks of Chartbeat, Inc. You need your own Chartbeat account and API key.

- **Five read-only tools.** `chartbeat_top_pages`, `chartbeat_referrers`, `chartbeat_geo`, `chartbeat_summary` and `chartbeat_quickstats`.
- **Read-only.** It only makes `GET` requests to Chartbeat's real-time API. It writes nothing, anywhere.
- **The key stays out of URLs.** It travels in the `X-CB-AK` header. No error repeats the key or the request address.
- **Honest failures.** A failed request throws a plain error. Nothing fails into an empty result.
- **One dependency.** TypeScript, with `typebox` for tool schemas.

## Install

```sh
openclaw plugins install @palewire/chartbeat-stats
```

Then give it a key and a site. The key is a secret, so put it in the Gateway's environment:

```sh
CHARTBEAT_API_KEY=...        # needs access to all calls for your site
CHARTBEAT_HOST=example.com   # optional; or pass host on each call, or set it in the plugin config
```

The bundled skill, [skills/chartbeat-stats/SKILL.md](skills/chartbeat-stats/SKILL.md), appears once the plugin is enabled. It tells an agent when to use each tool and how to read the numbers.

## Limits

- The numbers are concurrent visitors right now, not page views.
- Chartbeat limits requests to about 200 a minute per site and caches results for 3 seconds.
- `topReferrers` lists only the largest referrers.
- Only the real-time traffic endpoints are covered. Chartbeat's historical, headline-testing, conversion and video APIs are not.

## Develop

```sh
npm ci --ignore-scripts
npm run check
```

Tests use fake responses only and never touch the network or a real key. See [CONTRIBUTING.md](CONTRIBUTING.md), [AGENTS.md](AGENTS.md) and [RELEASING.md](RELEASING.md).

## License

MIT. See [LICENSE](LICENSE).
