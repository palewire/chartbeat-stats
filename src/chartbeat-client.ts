/** Read-only client for Chartbeat's real-time API at api.chartbeat.com. */

const API = "https://api.chartbeat.com/live";
const TIMEOUT_MS = 20_000;
const RETRY_PAUSE_MS = 2000;

export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 100;
export const SORT_FIELDS = [
    "engaged_time",
    "new",
    "returning",
    "social",
    "links",
    "internal",
    "direct",
    "search",
] as const;

export type SortField = (typeof SORT_FIELDS)[number];

type Json = Record<string, unknown>;
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** The key and site every request needs. */
export type Credentials = {
    apiKey: string;
    host: string;
};

export type TopPagesQuery = {
    limit?: number;
    section?: string;
    author?: string;
    sortBy?: SortField;
    minPeople?: number;
};

export type PageSummary = {
    rank: number;
    title: string;
    url: string;
    path: string;
    authors: string[];
    sections: string[];
    /** Concurrent visitors on the page right now. */
    people: number;
    /** Concurrent visitors on the page if it is an article, else 0. */
    article: number;
    sources: { direct: number; search: number; social: number; links: number; internal: number };
    /** Concurrents by platform code: d desktop, m mobile, t tablet, a app. */
    platform: Record<string, number>;
    /** Largest referrers. It lists only the biggest ones, so it is a lower bound. */
    topReferrers: Array<{ domain: string; visitors: number }>;
    averageEngagedSeconds: number | null;
};

export type TopPages = {
    host: string;
    count: number;
    pages: PageSummary[];
};

export type ClientOptions = {
    fetch?: FetchLike;
    sleep?: (ms: number) => Promise<void>;
};

/** A request that could not be completed. Its message never contains the key or the address. */
export class ChartbeatError extends Error {
    constructor(message: string, options?: ErrorOptions) {
        super(message, options);
        this.name = "ChartbeatError";
    }
}

function asRecord(value: unknown): Json {
    return value !== null && typeof value === "object" && !Array.isArray(value)
        ? (value as Json)
        : {};
}

function num(value: unknown): number {
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function strings(value: unknown): string[] {
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** Turn a page path from the API into a full https link. */
export function pageUrl(path: string, host: string): string {
    if (/^https?:\/\//i.test(path)) {
        return path;
    }
    if (path.startsWith("//")) {
        return `https:${path}`;
    }
    if (path.startsWith(`${host}/`)) {
        return `https://${path}`;
    }
    if (path.startsWith("/")) {
        return `https://${host}${path}`;
    }
    return path ? `https://${host}/${path}` : `https://${host}/`;
}

/**
 * Remove histograms, which are large and rarely useful to read.
 *
 * A histogram is an object with both `breaks` and `hist`. Everything else is kept.
 */
export function stripHistograms(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(stripHistograms);
    }
    if (value !== null && typeof value === "object") {
        const record = value as Json;
        if ("breaks" in record && "hist" in record) {
            const { breaks: _breaks, hist: _hist, ...rest } = record;
            return stripHistograms(rest);
        }
        return Object.fromEntries(Object.entries(record).map(([k, v]) => [k, stripHistograms(v)]));
    }
    return value;
}

function checkHost(host: string): string {
    const trimmed = host.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9.@-]*\.[A-Za-z]{2,}$/.test(trimmed)) {
        throw new ChartbeatError("host must be a site ID such as example.com");
    }
    return trimmed;
}

function checkLimit(limit: number | undefined): number {
    if (limit === undefined) {
        return DEFAULT_LIMIT;
    }
    if (!Number.isInteger(limit) || limit < 1) {
        throw new ChartbeatError("limit must be a whole number of 1 or more");
    }
    return Math.min(limit, MAX_LIMIT);
}

function hasControlCharacter(text: string): boolean {
    return [...text].some((char) => char.charCodeAt(0) < 32);
}

function checkList(name: string, value: string | undefined): string | undefined {
    if (value === undefined) {
        return undefined;
    }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 200 || hasControlCharacter(trimmed)) {
        throw new ChartbeatError(`${name} must be 1 to 200 characters of plain text`);
    }
    return trimmed;
}

/** Reads live audience data from Chartbeat. Every method is read-only. */
export class ChartbeatClient {
    private readonly doFetch: FetchLike;
    private readonly sleep: (ms: number) => Promise<void>;

    constructor(options: ClientOptions = {}) {
        this.doFetch = options.fetch ?? ((input, init) => fetch(input, init));
        this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    }

    /**
     * Call one endpoint. The key travels in the `X-CB-AK` header, never in the
     * address, and no error repeats the address or the key.
     */
    private async get(
        endpoint: string,
        credentials: Credentials,
        query: Record<string, string | number | undefined>,
        signal?: AbortSignal,
    ): Promise<Json> {
        const apiKey = credentials.apiKey.trim();
        if (!apiKey) {
            throw new ChartbeatError("A Chartbeat API key is required");
        }
        const params = new URLSearchParams({ host: checkHost(credentials.host) });
        for (const [name, value] of Object.entries(query)) {
            if (value !== undefined) {
                params.set(name, String(value));
            }
        }
        const address = `${API}/${endpoint}?${params}`;
        for (const attempt of [1, 2]) {
            const timeout = AbortSignal.timeout(TIMEOUT_MS);
            let response: Response;
            try {
                response = await this.doFetch(address, {
                    headers: { "X-CB-AK": apiKey, Accept: "application/json" },
                    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
                });
            } catch {
                signal?.throwIfAborted();
                if (attempt === 1) {
                    await this.sleep(RETRY_PAUSE_MS);
                    continue;
                }
                throw new ChartbeatError("Chartbeat could not be reached");
            }
            if (!response.ok) {
                if (attempt === 1 && [429, 500, 502, 503, 504].includes(response.status)) {
                    await this.sleep(RETRY_PAUSE_MS);
                    continue;
                }
                const hint = [401, 403].includes(response.status)
                    ? " Check the API key and that it covers this site."
                    : "";
                throw new ChartbeatError(
                    `Chartbeat refused the request (HTTP ${response.status}).${hint}`,
                );
            }
            let data: unknown;
            try {
                data = await response.json();
            } catch {
                throw new ChartbeatError("Chartbeat returned something other than JSON");
            }
            if (data === null || typeof data !== "object" || Array.isArray(data)) {
                throw new ChartbeatError("Chartbeat returned an unexpected shape");
            }
            return data as Json;
        }
        throw new ChartbeatError("Chartbeat request failed");
    }

    /** The pages with the most concurrent visitors right now, ranked. */
    async topPages(
        credentials: Credentials,
        query: TopPagesQuery = {},
        signal?: AbortSignal,
    ): Promise<TopPages> {
        if (query.sortBy !== undefined && !SORT_FIELDS.includes(query.sortBy)) {
            throw new ChartbeatError(`sortBy must be one of ${SORT_FIELDS.join(", ")}`);
        }
        if (
            query.minPeople !== undefined &&
            (!Number.isInteger(query.minPeople) || query.minPeople < 0)
        ) {
            throw new ChartbeatError("minPeople must be a whole number of 0 or more");
        }
        const data = await this.get(
            "toppages/v3/",
            credentials,
            {
                limit: checkLimit(query.limit),
                section: checkList("section", query.section),
                author: checkList("author", query.author),
                sort_by: query.sortBy,
                exclude_people: query.minPeople,
                all_platforms: 1,
            },
            signal,
        );
        const raw = Array.isArray(data.pages) ? data.pages : [];
        const pages = raw.map((item, index) =>
            this.toPage(asRecord(item), index + 1, credentials.host),
        );
        return { host: credentials.host, count: pages.length, pages };
    }

    private toPage(page: Json, rank: number, host: string): PageSummary {
        const stats = asRecord(page.stats);
        const engaged = asRecord(stats.engaged_time);
        const path = typeof page.path === "string" ? page.path : "";
        return {
            rank,
            title: typeof page.title === "string" ? page.title : "",
            url: pageUrl(path, host),
            path,
            authors: strings(page.authors),
            sections: strings(page.sections),
            people: num(stats.people),
            article: num(stats.article),
            sources: {
                direct: num(stats.direct),
                search: num(stats.search),
                social: num(stats.social),
                links: num(stats.links),
                internal: num(stats.internal),
            },
            platform: Object.fromEntries(
                Object.entries(asRecord(stats.platform)).map(([code, count]) => [code, num(count)]),
            ),
            topReferrers: (Array.isArray(stats.toprefs) ? stats.toprefs : []).map((ref) => {
                const record = asRecord(ref);
                return {
                    domain: typeof record.domain === "string" ? record.domain : "",
                    visitors: num(record.visitors),
                };
            }),
            averageEngagedSeconds: typeof engaged.avg === "number" ? engaged.avg : null,
        };
    }

    /** The largest referrers sending visitors to the site, or to one path, right now. */
    async referrers(
        credentials: Credentials,
        query: { limit?: number; path?: string; byType?: boolean } = {},
        signal?: AbortSignal,
    ): Promise<unknown> {
        const data = await this.get(
            "referrers/v3/",
            credentials,
            {
                limit: checkLimit(query.limit),
                path: checkList("path", query.path),
                by_type: query.byType ? 1 : undefined,
            },
            signal,
        );
        return stripHistograms(data);
    }

    /** Where visitors are right now: regions, countries, cities and metro areas. */
    async geo(
        credentials: Credentials,
        query: { limit?: number } = {},
        signal?: AbortSignal,
    ): Promise<unknown> {
        const data = await this.get(
            "top_geo/v1/",
            credentials,
            { limit: checkLimit(query.limit) },
            signal,
        );
        return stripHistograms(data);
    }

    /**
     * Numeric or categorical summaries of live fields, for the site or one path.
     *
     * @param keys One or more field names, comma separated, as Chartbeat lists them.
     */
    async summary(
        credentials: Credentials,
        query: { keys: string; path?: string },
        signal?: AbortSignal,
    ): Promise<unknown> {
        const keys = query.keys.trim();
        if (!/^[A-Za-z0-9_.]+(,[A-Za-z0-9_.]+)*$/.test(keys)) {
            throw new ChartbeatError("keys must be field names separated by commas");
        }
        const data = await this.get(
            "summary/v3/",
            credentials,
            { keys, path: checkList("path", query.path) },
            signal,
        );
        return stripHistograms(data);
    }

    /** Live totals for the whole site, or one path or section, with histograms removed. */
    async quickStats(
        credentials: Credentials,
        query: { path?: string; section?: string } = {},
        signal?: AbortSignal,
    ): Promise<unknown> {
        const data = await this.get(
            "quickstats/v4/",
            credentials,
            {
                path: checkList("path", query.path),
                section: checkList("section", query.section),
                all_platforms: 1,
                loyalty: 1,
                types: 1,
            },
            signal,
        );
        return stripHistograms(data);
    }
}
