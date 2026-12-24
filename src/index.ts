import { defineToolPlugin } from "openclaw/plugin-sdk/tool-plugin";
import { Type } from "typebox";
import { ChartbeatClient, SORT_FIELDS } from "./chartbeat-client.js";
import { resolveCredentials } from "./credentials.js";

const client = new ChartbeatClient();

const host = Type.Optional(
    Type.String({
        description:
            "The Chartbeat site ID, such as example.com. Defaults to the plugin's configured site.",
    }),
);
const limit = Type.Optional(
    Type.Integer({ minimum: 1, maximum: 100, description: "How many to return. Default 10." }),
);

export default defineToolPlugin({
    id: "chartbeat-stats",
    name: "Chartbeat Stats",
    description:
        "Read live audience stats from Chartbeat: top pages, referrers, geography and totals.",
    // contracts.tools lets OpenClaw load the plugin only when one of its tools is needed.
    activation: { onStartup: false },
    configSchema: Type.Object(
        {
            apiKey: Type.Optional(
                Type.String({
                    description:
                        "Chartbeat API key. Prefer the CHARTBEAT_API_KEY environment variable.",
                }),
            ),
            host: Type.Optional(
                Type.String({ description: "Default Chartbeat site ID, such as example.com." }),
            ),
        },
        { additionalProperties: false },
    ),
    tools: (tool) => [
        tool({
            name: "chartbeat_top_pages",
            label: "Chartbeat top pages",
            description:
                "List the pages with the most concurrent visitors right now, ranked, with traffic sources and top referrers. Read-only.",
            parameters: Type.Object(
                {
                    host,
                    limit,
                    section: Type.Optional(
                        Type.String({
                            description:
                                "Only pages in this section, or several separated by commas.",
                        }),
                    ),
                    author: Type.Optional(
                        Type.String({
                            description:
                                "Only pages by this author, or several separated by commas.",
                        }),
                    ),
                    sort_by: Type.Optional(
                        Type.Unsafe<(typeof SORT_FIELDS)[number]>({
                            type: "string",
                            enum: [...SORT_FIELDS],
                            description: "Sort by this instead of concurrent visitors.",
                        }),
                    ),
                    min_people: Type.Optional(
                        Type.Integer({
                            minimum: 0,
                            description:
                                "Leave out pages with fewer concurrent visitors than this.",
                        }),
                    ),
                },
                { additionalProperties: false },
            ),
            execute: async (params, config, context) =>
                client.topPages(
                    resolveCredentials(config, params.host),
                    {
                        limit: params.limit,
                        section: params.section,
                        author: params.author,
                        sortBy: params.sort_by,
                        minPeople: params.min_people,
                    },
                    context.signal,
                ),
        }),
        tool({
            name: "chartbeat_referrers",
            label: "Chartbeat referrers",
            description:
                "List the largest referrers sending visitors to the site, or to one path, right now. Read-only.",
            parameters: Type.Object(
                {
                    host,
                    limit,
                    path: Type.Optional(
                        Type.String({ description: "Only visitors on this path." }),
                    ),
                    by_type: Type.Optional(
                        Type.Boolean({
                            description: "Break the referrers down by traffic source type.",
                        }),
                    ),
                },
                { additionalProperties: false },
            ),
            execute: async (params, config, context) =>
                client.referrers(
                    resolveCredentials(config, params.host),
                    { limit: params.limit, path: params.path, byType: params.by_type },
                    context.signal,
                ),
        }),
        tool({
            name: "chartbeat_geo",
            label: "Chartbeat geography",
            description:
                "Show where visitors are right now: regions, countries, cities and metro areas. Read-only.",
            parameters: Type.Object({ host, limit }, { additionalProperties: false }),
            execute: async (params, config, context) =>
                client.geo(
                    resolveCredentials(config, params.host),
                    { limit: params.limit },
                    context.signal,
                ),
        }),
        tool({
            name: "chartbeat_summary",
            label: "Chartbeat summary",
            description:
                "Numeric or categorical summaries of live fields for the site or one path. Read-only. Pass field names as Chartbeat lists them, separated by commas.",
            parameters: Type.Object(
                {
                    host,
                    keys: Type.String({ description: "One or more field names, comma separated." }),
                    path: Type.Optional(Type.String({ description: "Only this path." })),
                },
                { additionalProperties: false },
            ),
            execute: async (params, config, context) =>
                client.summary(
                    resolveCredentials(config, params.host),
                    { keys: params.keys, path: params.path },
                    context.signal,
                ),
        }),
        tool({
            name: "chartbeat_quickstats",
            label: "Chartbeat quick stats",
            description:
                "Live totals for the whole site, one path or one section: concurrents, sources, platforms and loyalty. Read-only.",
            parameters: Type.Object(
                {
                    host,
                    path: Type.Optional(Type.String({ description: "Only this path." })),
                    section: Type.Optional(Type.String({ description: "Only this section." })),
                },
                { additionalProperties: false },
            ),
            execute: async (params, config, context) =>
                client.quickStats(
                    resolveCredentials(config, params.host),
                    { path: params.path, section: params.section },
                    context.signal,
                ),
        }),
    ],
});
