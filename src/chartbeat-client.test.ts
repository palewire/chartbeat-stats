import { afterEach, describe, expect, it, vi } from "vitest";
import {
    ChartbeatClient,
    ChartbeatError,
    pageUrl,
    stripHistograms,
    type Credentials,
} from "./chartbeat-client.js";

const KEY = "test-key-do-not-leak-123";
const creds: Credentials = { apiKey: KEY, host: "example.com" };

type Reply = Response | Error;

function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status });
}

/** A client whose network returns queued replies and records each request. */
function clientWith(...replies: Reply[]) {
    const queue = [...replies];
    const calls: Array<{ address: string; headers: Record<string, string> }> = [];
    const sleep = vi.fn(async () => {});
    const fetch = vi.fn(async (input: string, init?: RequestInit) => {
        calls.push({ address: input, headers: (init?.headers ?? {}) as Record<string, string> });
        const next = queue.shift();
        if (next === undefined) {
            throw new Error("unexpected extra request");
        }
        if (next instanceof Error) {
            throw next;
        }
        return next;
    });
    return { client: new ChartbeatClient({ fetch, sleep }), calls, sleep, fetch };
}

const params = (address: string) => Object.fromEntries(new URL(address).searchParams);

const histogram = { breaks: [1, 2], hist: [3, 4], num_values: 7, median: 1, avg: 42, sum: 99 };

function page(path: string, people: number, extra: object = {}) {
    return {
        title: `Story at ${path}`,
        path,
        host: "example.com",
        authors: ["Ann Author"],
        sections: ["news", "politics"],
        stats: {
            people,
            article: people,
            direct: 1,
            search: 2,
            social: 3,
            links: 4,
            internal: 5,
            platform: { d: 6, m: 7 },
            toprefs: [{ domain: "Google Search", visitors: 9 }],
            engaged_time: histogram,
            scroll: histogram,
        },
        ...extra,
    };
}

describe("helpers", () => {
    it("builds full links from the paths Chartbeat reports", () => {
        expect(pageUrl("https://a.com/x", "example.com")).toBe("https://a.com/x");
        expect(pageUrl("//a.com/x", "example.com")).toBe("https://a.com/x");
        expect(pageUrl("example.com/news/a/", "example.com")).toBe("https://example.com/news/a/");
        expect(pageUrl("/news/a", "example.com")).toBe("https://example.com/news/a");
        expect(pageUrl("news/a", "example.com")).toBe("https://example.com/news/a");
        expect(pageUrl("", "example.com")).toBe("https://example.com/");
    });

    it("removes histograms at any depth and keeps everything else", () => {
        const result = stripHistograms({
            keep: 1,
            a: { engaged_time: histogram, other: [1, { scroll: histogram, ok: true }] },
        });
        expect(result).toEqual({
            keep: 1,
            a: {
                engaged_time: { num_values: 7, median: 1, avg: 42, sum: 99 },
                other: [1, { scroll: { num_values: 7, median: 1, avg: 42, sum: 99 }, ok: true }],
            },
        });
    });
});

describe("requests", () => {
    it("sends the key in a header, never in the address", async () => {
        const { client, calls } = clientWith(json({ pages: [] }));
        await client.topPages(creds, {
            limit: 5,
            section: "us, news",
            author: "kim",
            sortBy: "social",
            minPeople: 3,
        });
        const call = calls[0];
        expect(call?.headers["X-CB-AK"]).toBe(KEY);
        expect(call?.address).not.toContain(KEY);
        expect(call?.address).not.toContain("apikey");
        expect(params(call?.address ?? "")).toMatchObject({
            host: "example.com",
            limit: "5",
            section: "us, news",
            author: "kim",
            sort_by: "social",
            exclude_people: "3",
            all_platforms: "1",
        });
        expect(call?.address).toContain("/live/toppages/v3/?");
    });

    it("caps the limit and defaults it", async () => {
        const { client, calls } = clientWith(json({ pages: [] }), json({ pages: [] }));
        await client.topPages(creds, { limit: 5000 });
        await client.topPages(creds);
        expect(params(calls[0]?.address ?? "").limit).toBe("100");
        expect(params(calls[1]?.address ?? "").limit).toBe("10");
    });

    it("rejects bad input before any request", async () => {
        const { client, fetch } = clientWith();
        const calls: Array<Promise<unknown>> = [
            client.topPages({ apiKey: "  ", host: "example.com" }),
            client.topPages({ apiKey: KEY, host: "not a host" }),
            client.topPages({ apiKey: KEY, host: "https://example.com" }),
            client.topPages(creds, { limit: 0 }),
            client.topPages(creds, { limit: 1.5 }),
            client.topPages(creds, { sortBy: "color" as never }),
            client.topPages(creds, { minPeople: -1 }),
            client.topPages(creds, { section: "  " }),
            client.topPages(creds, { author: "a\nb" }),
            client.summary(creds, { keys: "" }),
            client.summary(creds, { keys: "a;b" }),
        ];
        for (const call of calls) {
            await expect(call).rejects.toBeInstanceOf(ChartbeatError);
        }
        expect(fetch).not.toHaveBeenCalled();
    });
});

describe("topPages", () => {
    it("ranks pages, builds links and drops histograms", async () => {
        const { client } = clientWith(
            json({ pages: [page("example.com/a/", 50), page("/b", 20)] }),
        );
        const result = await client.topPages(creds);
        expect(result).toMatchObject({ host: "example.com", count: 2 });
        expect(result.pages[0]).toMatchObject({
            rank: 1,
            url: "https://example.com/a/",
            people: 50,
            authors: ["Ann Author"],
            sections: ["news", "politics"],
            sources: { direct: 1, search: 2, social: 3, links: 4, internal: 5 },
            platform: { d: 6, m: 7 },
            topReferrers: [{ domain: "Google Search", visitors: 9 }],
            averageEngagedSeconds: 42,
        });
        expect(result.pages[1]).toMatchObject({ rank: 2, url: "https://example.com/b" });
        expect(JSON.stringify(result)).not.toContain("breaks");
    });

    it("copes with missing fields", async () => {
        const { client } = clientWith(json({ pages: [{}, { stats: { engaged_time: {} } }] }));
        const result = await client.topPages(creds);
        expect(result.pages[0]).toMatchObject({
            title: "",
            people: 0,
            authors: [],
            averageEngagedSeconds: null,
        });
        expect(result.pages[1]?.url).toBe("https://example.com/");
    });

    it("returns a real zero when there are no pages", async () => {
        const { client } = clientWith(json({ pages: [] }));
        expect(await client.topPages(creds)).toEqual({ host: "example.com", count: 0, pages: [] });
    });
});

describe("other endpoints", () => {
    it("reads referrers", async () => {
        const { client, calls } = clientWith(json({ referrers: { "Google Search": 2 } }));
        const result = await client.referrers(creds, { limit: 3, path: "/a", byType: true });
        expect(result).toEqual({ referrers: { "Google Search": 2 } });
        expect(calls[0]?.address).toContain("/live/referrers/v3/?");
        expect(params(calls[0]?.address ?? "")).toMatchObject({
            limit: "3",
            path: "/a",
            by_type: "1",
        });
    });

    it("reads geography", async () => {
        const { client, calls } = clientWith(json({ geo: { regions: { "US-TX": 61 } } }));
        expect(await client.geo(creds, { limit: 2 })).toEqual({
            geo: { regions: { "US-TX": 61 } },
        });
        expect(calls[0]?.address).toContain("/live/top_geo/v1/?");
    });

    it("reads a summary and strips histograms", async () => {
        const { client, calls } = clientWith(json({ path: { data: { x: 1, t: histogram } } }));
        const result = await client.summary(creds, { keys: "domload,scroll", path: "/a" });
        expect(JSON.stringify(result)).not.toContain("breaks");
        expect(params(calls[0]?.address ?? "")).toMatchObject({
            keys: "domload,scroll",
            path: "/a",
        });
    });

    it("reads quick stats", async () => {
        const { client, calls } = clientWith(
            json({ data: { stats: { people: 5, engaged_time: histogram } } }),
        );
        const result = (await client.quickStats(creds, { section: "news" })) as {
            data: { stats: { people: number } };
        };
        expect(result.data.stats.people).toBe(5);
        expect(params(calls[0]?.address ?? "")).toMatchObject({
            section: "news",
            all_platforms: "1",
            loyalty: "1",
            types: "1",
        });
    });
});

describe("failures never leak the key or look like nothing found", () => {
    it("retries once after a rate limit", async () => {
        const { client, sleep } = clientWith(json({}, 429), json({ pages: [page("/a", 1)] }));
        expect((await client.topPages(creds)).count).toBe(1);
        expect(sleep).toHaveBeenCalledTimes(1);
    });

    it("explains a refused key without repeating it or the address", async () => {
        const { client } = clientWith(json({}, 403));
        const error = await client.topPages(creds).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ChartbeatError);
        const message = (error as Error).message;
        expect(message).toContain("HTTP 403");
        expect(message).toContain("Check the API key");
        expect(message).not.toContain(KEY);
        expect(message).not.toContain("api.chartbeat.com");
    });

    it("does not retry a client error", async () => {
        const { client, fetch } = clientWith(json({}, 400));
        await expect(client.topPages(creds)).rejects.toThrow("HTTP 400");
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it("gives up after two server errors", async () => {
        const { client } = clientWith(json({}, 503), json({}, 503));
        await expect(client.topPages(creds)).rejects.toThrow("HTTP 503");
    });

    it("reports an unreachable network without the underlying error", async () => {
        const leaky = new Error(`connect failed to https://api.chartbeat.com/?key=${KEY}`);
        const { client } = clientWith(leaky, leaky);
        const error = await client.topPages(creds).catch((e: unknown) => e);
        expect((error as Error).message).toBe("Chartbeat could not be reached");
        expect(JSON.stringify(error)).not.toContain(KEY);
        expect((error as Error).cause).toBeUndefined();
    });

    it("recovers from one network failure", async () => {
        const { client } = clientWith(new Error("blip"), json({ pages: [] }));
        expect((await client.topPages(creds)).count).toBe(0);
    });

    it("rejects bodies that are not the expected shape", async () => {
        for (const body of [new Response("<html>blocked</html>"), json([]), json("text")]) {
            const { client } = clientWith(body);
            await expect(client.topPages(creds)).rejects.toBeInstanceOf(ChartbeatError);
        }
    });

    it("stops when cancelled", async () => {
        const controller = new AbortController();
        const { client } = clientWith(new Error("aborted"));
        controller.abort(new Error("cancelled"));
        await expect(client.topPages(creds, {}, controller.signal)).rejects.toThrow("cancelled");
    });
});

describe("shapes seen from the live API", () => {
    it("keeps a referrer with an empty name", async () => {
        const { client } = clientWith(json({ referrers: { "": 720, "Google Search": 300 } }));
        expect(await client.referrers(creds, { limit: 2 })).toEqual({
            referrers: { "": 720, "Google Search": 300 },
        });
    });

    it("passes a summary through even when its keys differ from the request", async () => {
        const answer = { domain: { type: "string", data: { "example.com": 10 } } };
        const { client } = clientWith(json(answer));
        expect(await client.summary(creds, { keys: "domload" })).toEqual(answer);
    });

    it("keeps referrers grouped by type", async () => {
        const answer = { referrers: { search: { "Google Search": 3 }, social: { Twitter: 2 } } };
        const { client } = clientWith(json(answer));
        expect(await client.referrers(creds, { byType: true })).toEqual(answer);
    });
});

describe("default network and timer", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("uses the global fetch and a real timer when none are injected", async () => {
        vi.useFakeTimers();
        const stub = vi
            .fn()
            .mockResolvedValueOnce(json({}, 503))
            .mockResolvedValueOnce(json({ pages: [] }));
        vi.stubGlobal("fetch", stub);
        const pending = new ChartbeatClient().topPages(creds, { limit: 1 });
        await vi.runAllTimersAsync();
        await pending;
        expect(stub).toHaveBeenCalledTimes(2);
    });
});
