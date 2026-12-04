/**
 * 最终配置组装：将节点、代理组、规则、DNS、TUN、Geo 数据源及上游字段拼装为最终 `ClashConfig`。
 */

import { PROXY_GROUPS } from "../catalog/group-names";
import { ICONS } from "../catalog/icons";
import { adblockAlternatives, ruleSets } from "../catalog/rule-sets";
import { STASH_SCRIPT_PROVIDERS, STASH_TILES } from "../catalog/stash-tiles";
import { buildDns } from "./dns";
import { buildFullConfig } from "./full-config";
import { geoxUrl } from "./geox";
import { buildRules } from "./rules";
import { snifferConfig } from "./sniffer";
import { buildTunConfig } from "./tun";
import type { AdblockSource, FeatureFlags } from "../types/args";
import type { ClashConfig, RuleProvider } from "../types/clash";
import type { NodeAnalysis, ProxyGroup, ProxyNode } from "../types/proxy";

/**
 * 追加 GLOBAL 代理组：其候选为它之前的所有代理组。
 */
function appendGlobalGroup(groups: ProxyGroup[]): ProxyGroup[] {
    const global: ProxyGroup = {
        name: PROXY_GROUPS.GLOBAL,
        icon: ICONS.global,
        "include-all": true,
        type: "select",
        proxies: groups.map((group) => group.name),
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

/** 为 Stash 客户端构造首页 `tiles` 与对应的 `script-providers`。 */
function buildStashTiles(flags: FeatureFlags): Partial<ClashConfig> {
    if (!flags.isStash) return {};
    return {
        tiles: STASH_TILES.map((tile) => ({ ...tile })),
        "script-providers": Object.fromEntries(
            Object.entries(STASH_SCRIPT_PROVIDERS).map(([key, provider]) => [key, { ...provider }])
        ),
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
 * 按去广告来源与客户端类型构建 `rule-providers`：
 * - Stash 3.1+ 已原生支持 `domain`/`ipcidr` 类型的 `.mrs` 规则集，直接保留不回退；
 * - Stash 模式下 `AdditionalFilter` 与 `SteamFix` 已内联进 `rules`，不再声明对应 HTTP provider；
 * - Stash 仅需 `behavior`、`format`、`interval`、`url`，自动剥离 `type` 与 `path`。
 */
function buildRuleProviders(
    adblockSource: AdblockSource,
    isStash: boolean
): Record<string, RuleProvider> {
    const { ADBlock, AdditionalFilter, SteamFix, ...baseRuleSets } = ruleSets;
    const providersBySource: Record<AdblockSource, RuleProvider | undefined> = {
        0: undefined,
        1: adblockAlternatives[1],
        2: ADBlock,
        3: adblockAlternatives[3],
    };
    const adblockProvider = providersBySource[adblockSource];

    const selected: Record<string, RuleProvider> = {
        ...baseRuleSets,
        ...(!isStash && { SteamFix }),
        ...(adblockProvider && {
            ADBlock: adblockProvider,
            ...(!isStash && { AdditionalFilter }),
        }),
    };

    if (!isStash) return selected;

    return Object.fromEntries(
        Object.entries(selected).map(([key, provider]) => [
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
 * 为 Stash 客户端在启用 `quic=true` 时按节点补充 `block-quic: false`：
 * - Stash 默认在节点层阻止 QUIC 出站，仅移除规则拦截仍无法放行；
 * - 仅对显式支持 UDP 转发（`udp: true`）且非 Tailscale 的节点生效；
 * - 若上游节点已单独配置 `block-quic`，则原样保留不覆盖。
 */
function buildProxies(nodes: ProxyNode[], flags: FeatureFlags): ProxyNode[] {
    if (!flags.isStash || !flags.quicEnabled) return nodes;

    return nodes.map((node) => {
        if (node.udp !== true || node.type === "tailscale" || node["block-quic"] !== undefined) {
            return node;
        }
        return { ...node, "block-quic": false };
    });
}

/**
 * 将各部分拼装为最终配置。
 *
 * 上游 `hosts` 始终保留；`fullConfig` 为 true 时追加完整内核参数（显式 `full=true` 不被 UA 略过）；
 * DNS 会按字段规则继承上游配置。
 * @param config - 上游订阅配置
 * @param input - 组装上下文
 */
export function assembleConfig(
    config: ClashConfig,
    { flags, nodes, proxyGroups }: AssembleConfigInput
): ClashConfig {
    return {
        proxies: buildProxies(nodes.allNodes, flags),
        ...(config.hosts !== undefined && { hosts: config.hosts }),
        ...(flags.fullConfig && buildFullConfig(flags)),
        ...buildStashScript(flags),
        "proxy-groups": flags.isStash ? proxyGroups : appendGlobalGroup(proxyGroups),
        "rule-providers": buildRuleProviders(flags.adblockSource, flags.isStash),
        rules: buildRules({
            quicEnabled: flags.quicEnabled,
            hasTailscale: nodes.hasTailscale,
            adblockSource: flags.adblockSource,
            isStash: flags.isStash,
        }),
        dns: buildDns({
            fakeIPEnabled: flags.fakeIPEnabled,
            ipv6Enabled: flags.ipv6Enabled,
            isStash: flags.isStash,
        }),
        ...buildStashTiles(flags),
        ...buildMihomoRuntimeFields(flags, nodes.hasTailscale),
    };
}
