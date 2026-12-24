import { getToolPluginMetadata } from "openclaw/plugin-sdk/tool-plugin";
import { describe, expect, it } from "vitest";
import entry from "./index.js";

describe("chartbeat-stats plugin", () => {
    it("declares its five read-only tools", () => {
        const names = getToolPluginMetadata(entry)?.tools.map((tool) => tool.name);
        expect(names).toEqual([
            "chartbeat_top_pages",
            "chartbeat_referrers",
            "chartbeat_geo",
            "chartbeat_summary",
            "chartbeat_quickstats",
        ]);
    });
});
