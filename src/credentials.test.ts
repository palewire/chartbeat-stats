import { describe, expect, it } from "vitest";
import { ChartbeatError } from "./chartbeat-client.js";
import { resolveCredentials } from "./credentials.js";

describe("resolveCredentials", () => {
    it("prefers the call, then config, then the environment for the site", () => {
        const env = { CHARTBEAT_API_KEY: "env-key", CHARTBEAT_HOST: "env.com" };
        expect(resolveCredentials({ host: "cfg.com" }, "call.com", env).host).toBe("call.com");
        expect(resolveCredentials({ host: "cfg.com" }, undefined, env).host).toBe("cfg.com");
        expect(resolveCredentials({}, undefined, env).host).toBe("env.com");
    });

    it("prefers config over the environment for the key", () => {
        const env = { CHARTBEAT_API_KEY: "env-key" };
        expect(resolveCredentials({ apiKey: "cfg-key" }, "a.com", env).apiKey).toBe("cfg-key");
        expect(resolveCredentials(undefined, "a.com", env).apiKey).toBe("env-key");
    });

    it("trims whitespace", () => {
        expect(resolveCredentials({ apiKey: " k " }, " a.com ", {})).toEqual({
            apiKey: "k",
            host: "a.com",
        });
    });

    it("names the missing setting without printing anything secret", () => {
        expect(() => resolveCredentials({}, "a.com", {})).toThrow("CHARTBEAT_API_KEY");
        expect(() => resolveCredentials({ apiKey: "  " }, "a.com", {})).toThrow(ChartbeatError);
        expect(() => resolveCredentials({ apiKey: "secret-value" }, undefined, {})).toThrow(
            "CHARTBEAT_HOST",
        );
        try {
            resolveCredentials({ apiKey: "secret-value" }, undefined, {});
        } catch (error) {
            expect((error as Error).message).not.toContain("secret-value");
        }
    });
});
