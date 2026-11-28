/**
 * 最终配置组装：将节点、代理组、规则、DNS、TUN、Geo 数据源及上游字段拼装为最终 `ClashConfig`。
 */

import { PROXY_GROUPS } from "../catalog/group-names";
import { ICONS } from "../catalog/icons";
import { ruleSets } from "../catalog/rule-sets";
import { buildDns } from "./dns";
import { buildFullConfig } from "./full-config";
import { geoxUrl } from "./geox";
import { buildRules } from "./rules";
import { snifferConfig } from "./sniffer";
import { buildTunConfig } from "./tun";
import type { FeatureFlags } from "../types/args";
import type { ClashConfig, RuleProvider } from "../types/clash";
import type { NodeAnalysis, ProxyGroup } from "../types/proxy";

/**
 * 追加 GLOBAL 代理组：其候选为它之前的所有代理组。
 */
function appendGlobalGroup(groups: ProxyGroup[]): ProxyGroup[] {
    const global: ProxyGroup = {
        name: PROXY_GROUPS.GLOBAL,
        icon: ICONS.global,
        "include-all": true,
        type: "select",
        proxies: groups.map((group) => String(group.name)),
    };

    return [...groups, global];
}

/** 组装最终配置所需的上下文数据。 */
export interface AssembleConfigInput {
    flags: FeatureFlags;
    nodes: NodeAnalysis;
    proxyGroups: ProxyGroup[];
}

/** 为 Stash 客户端在禁用 QUIC 时构造 `script.shortcuts`。 */
function buildStashScript(flags: FeatureFlags): Partial<ClashConfig> {
    if (!flags.isStash || flags.quicEnabled) return {};
    return {
        script: {
            shortcuts: {
                quic: "network == 'udp' and dst_port == 443",
            },
        },
    };
}

/** 为非 Stash（Mihomo）客户端构造专属运行时顶层字段。 */
function buildMihomoRuntimeFields(
    flags: FeatureFlags,
    hasTailscale: boolean
): Partial<ClashConfig> {
    if (flags.isStash) return {};
    return {
        sniffer: snifferConfig,
        tun: buildTunConfig(flags.tunEnabled, hasTailscale),
        "geodata-mode": true,
        "geo-auto-update": true,
        "geo-update-interval": 24,
        "geox-url": geoxUrl,
    };
}

/**
 * 按客户端类型输出 `rule-providers`：
 * Stash 仅需 `behavior`、`format`、`interval`、`url`，自动剥离 Mihomo 的 `type` 与 `path`。
 */
function buildRuleProviders(isStash: boolean): Record<string, RuleProvider> {
    if (!isStash) return ruleSets;

    return Object.fromEntries(
        Object.entries(ruleSets).map(([key, provider]) => [
            key,
            {
                behavior: provider.behavior,
                format: provider.format,
                interval: provider.interval,
                url: provider.url,
            },
        ])
    );
}

/**
 * 将各部分拼装为最终配置。
 *
 * 上游 `hosts` 始终保留；非 Stash 且 `full=true` 时追加完整内核参数；
 * DNS 会按字段规则继承上游配置。
 * @param config - 上游订阅配置
 * @param input - 组装上下文
 */
export function assembleConfig(
    config: ClashConfig,
    { flags, nodes, proxyGroups }: AssembleConfigInput
): ClashConfig {
    return {
        proxies: config.proxies,
        ...(config.hosts !== undefined && { hosts: config.hosts }),
        ...(!flags.isStash && flags.fullConfig && buildFullConfig(flags)),
        ...buildStashScript(flags),
        "proxy-groups": flags.isStash ? proxyGroups : appendGlobalGroup(proxyGroups),
        "rule-providers": buildRuleProviders(flags.isStash),
        rules: buildRules({
            quicEnabled: flags.quicEnabled,
            hasTailscale: nodes.hasTailscale,
            isStash: flags.isStash,
        }),
        dns: buildDns({
            fakeIPEnabled: flags.fakeIPEnabled,
            ipv6Enabled: flags.ipv6Enabled,
            isStash: flags.isStash,
            upstreamDns: config.dns,
        }),
        ...buildMihomoRuntimeFields(flags, nodes.hasTailscale),
    };
}
