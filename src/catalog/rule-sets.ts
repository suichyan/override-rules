/**
 * Rule Provider（外部规则集）注册表。
 *
 * 规则集名称同时作为 `rules` 中 `RULE-SET,<name>,<target>` 的键，
 * 通过 `RuleSetKey` 类型约束，改名时 `builders/rules.ts` 会在编译期报错，避免静默失效。
 */

import { CDN_URL } from "./endpoints";
import type { RuleProvider } from "../types/clash";

export const ruleSets = {
    ADBlock: {
        type: "http",
        behavior: "domain",
        format: "yaml",
        interval: 86400,
        url: `${CDN_URL}/gh/217heidai/adblockfilters@main/rules/adblockmihomolite.yaml`,
        path: "./ruleset/ADBlock.yaml",
    },
    SogouInput: {
        type: "http",
        behavior: "classical",
        format: "text",
        interval: 86400,
        url: "https://ruleset.skk.moe/Clash/non_ip/sogouinput.txt",
        path: "./ruleset/SogouInput.txt",
    },
    StaticResources: {
        type: "http",
        behavior: "domain",
        format: "text",
        interval: 86400,
        url: "https://ruleset.skk.moe/Clash/domainset/cdn.txt",
        path: "./ruleset/StaticResources.txt",
    },
    CDNResources: {
        type: "http",
        behavior: "classical",
        format: "text",
        interval: 86400,
        url: "https://ruleset.skk.moe/Clash/non_ip/cdn.txt",
        path: "./ruleset/CDNResources.txt",
    },
    TikTok: {
        type: "http",
        behavior: "classical",
        format: "text",
        interval: 86400,
        url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/TikTok.list`,
        path: "./ruleset/TikTok.list",
    },
    EHentai: {
        type: "http",
        behavior: "classical",
        format: "text",
        interval: 86400,
        url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/EHentai.list`,
        path: "./ruleset/EHentai.list",
    },
    SteamFix: {
        type: "http",
        behavior: "classical",
        format: "text",
        interval: 86400,
        url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/SteamFix.list`,
        path: "./ruleset/SteamFix.list",
    },
    AdditionalFilter: {
        type: "http",
        behavior: "classical",
        format: "text",
        interval: 86400,
        url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/AdditionalFilter.list`,
        path: "./ruleset/AdditionalFilter.list",
    },
    AdditionalCDNResources: {
        type: "http",
        behavior: "classical",
        format: "text",
        interval: 86400,
        url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/AdditionalCDNResources.list`,
        path: "./ruleset/AdditionalCDNResources.list",
    },
} satisfies Record<string, RuleProvider>;

/** `ADBlock` 的替代下载源（1=adrules.top，3=AWAvenue；2 使用 `ruleSets.ADBlock`）。 */
export const adblockAlternatives = {
    1: {
        type: "http",
        behavior: "domain",
        format: "mrs",
        interval: 86400,
        url: "https://adrules.top/adrules-mihomo.mrs",
        path: "./ruleset/ADBlock.mrs",
    },
    3: {
        type: "http",
        behavior: "domain",
        format: "mrs",
        interval: 86400,
        url: `${CDN_URL}/gh/TG-Twilight/AWAvenue-Ads-Rule@main/Filters/AWAvenue-Ads-Rule-Clash.mrs`,
        path: "./ruleset/ADBlock.mrs",
    },
} satisfies Record<1 | 3, RuleProvider>;

/** Stash 模式下直接内联的极小规则集，避免额外 HTTP classical provider 开销。 */
export const STASH_INLINE_ADDITIONAL_FILTER_RULES = [
    "DOMAIN,tigr1234566.github.io",
    "DOMAIN,rezvorck.github.io",
] as const;

export const STASH_INLINE_STEAM_FIX_RULES = [
    "DOMAIN,steamcdn-a.akamaihd.net",
    "DOMAIN-SUFFIX,cm.steampowered.com",
    "DOMAIN-SUFFIX,steamserver.net",
] as const;

/** 所有合法的规则集名称。 */
export type RuleSetKey = keyof typeof ruleSets;

/**
 * 生成一条 `RULE-SET` 规则。
 * @param key - 规则集名称，必须是已注册的 `RuleSetKey`
 * @param target - 命中的目标策略组或动作（DIRECT/REJECT 等）
 * @param options - 可选的规则尾随选项（如 `no-track`、`no-resolve`）
 */
export function ruleSet(key: RuleSetKey, target: string, options?: readonly string[]): string {
    return options?.length
        ? `RULE-SET,${key},${target},${options.join(",")}`
        : `RULE-SET,${key},${target}`;
}
