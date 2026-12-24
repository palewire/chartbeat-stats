import { ChartbeatError, type Credentials } from "./chartbeat-client.js";

export const API_KEY_ENV_VAR = "CHARTBEAT_API_KEY"; // pragma: allowlist secret
export const HOST_ENV_VAR = "CHARTBEAT_HOST";

export type PluginConfig = {
    apiKey?: string;
    host?: string;
};

/**
 * Work out which key and site a call uses.
 *
 * The key comes from the plugin config, then from the environment. The site
 * comes from the call, then the plugin config, then the environment. Nothing is
 * guessed, and a missing value is named in the error, never printed.
 */
export function resolveCredentials(
    config: PluginConfig | undefined,
    host: string | undefined,
    env: Record<string, string | undefined> = process.env,
): Credentials {
    const apiKey = (config?.apiKey ?? env[API_KEY_ENV_VAR] ?? "").trim();
    if (!apiKey) {
        throw new ChartbeatError(
            `No Chartbeat API key. Set ${API_KEY_ENV_VAR} in the Gateway environment, or set apiKey in the plugin config.`,
        );
    }
    const site = (host ?? config?.host ?? env[HOST_ENV_VAR] ?? "").trim();
    if (!site) {
        throw new ChartbeatError(
            `No site to report on. Pass host, set host in the plugin config, or set ${HOST_ENV_VAR}.`,
        );
    }
    return { apiKey, host: site };
}
