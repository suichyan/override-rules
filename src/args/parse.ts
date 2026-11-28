/**
 * URL 参数解析：将原始字符串参数转换为类型安全的 `FeatureFlags`。
 */

import { parseBool, parseNumber } from "../utils/primitives";
import { ARG_DEFAULTS } from "./schema";
import type {
    AdblockSource,
    FeatureFlags,
    GroupType,
    ScriptArgs,
    ScriptOptions,
} from "../types/args";

const STASH_USER_AGENT_REGEX = /\bstash\b/i;

export interface BuildFeatureFlagsOptions {
    userAgent?: string;
}

/**
 * 从 Sub-Store 脚本选项对象中提取 `User-Agent` 请求头（大小写不敏感）。
 */
export function extractUserAgent(options?: ScriptOptions): string | undefined {
    const headers = options?._req?.headers;
    if (!headers || typeof headers !== "object") return undefined;

    for (const [key, value] of Object.entries(headers)) {
        if (key.toLowerCase() !== "user-agent") continue;
        if (typeof value === "string") {
            const trimmed = value.trim();
            return trimmed || undefined;
        }
        if (Array.isArray(value)) {
            const joined = value
                .filter(
                    (item): item is string => typeof item === "string" && item.trim().length > 0
                )
                .join(" ")
                .trim();
            return joined || undefined;
        }
        return undefined;
    }

    return undefined;
}

/**
 * 判断 `User-Agent` 是否来自 Stash 客户端。
 */
export function isStashUserAgent(userAgent?: string): boolean {
    return typeof userAgent === "string" && STASH_USER_AGENT_REGEX.test(userAgent);
}

/**
 * 解析 `grouptype` 参数，并向后兼容旧的 `loadbalance` 参数。
 * - 当检测到 Stash UA 时，始终强制返回 `3`（smart）；
 * - `grouptype`：0=select，1=url-test，2=load-balance，3/smart=smart，优先级次之；
 * - 仅当 `grouptype` 未指定（或非法）时，才回退到旧参数 `loadbalance`：true→2，false→1；
 * - 两者都不可用时回退为默认值。
 */
function parseGroupType(args: ScriptArgs, isStash: boolean): GroupType {
    if (isStash) {
        return 3;
    }

    if (typeof args.grouptype === "string" && args.grouptype.trim().toLowerCase() === "smart") {
        return 3;
    }

    const raw = parseNumber(args.grouptype, Number.NaN);
    if (raw === 0 || raw === 1 || raw === 2 || raw === 3) return raw;

    if (typeof args.loadbalance !== "undefined") {
        return parseBool(args.loadbalance) ? 2 : 1;
    }

    return ARG_DEFAULTS.groupType;
}

/**
 * 解析 `adblock` 参数。
 * - `0`：关闭去广告规则（默认）
 * - `1`：adrules.top
 * - `2`：217heidai
 * - `3`：AWAvenue
 * - 非法值回退为默认值。
 */
function parseAdblockSource(args: ScriptArgs): AdblockSource {
    const raw = parseNumber(args.adblock, ARG_DEFAULTS.adblockSource);
    return raw === 0 || raw === 1 || raw === 2 || raw === 3 ? raw : ARG_DEFAULTS.adblockSource;
}

/**
 * 解析传入的脚本参数，并转换为内部使用的功能开关。
 * @param args - 从脚本环境（如 Substore）传入的原始参数对象
 * @param options - 额外的上下文选项（如请求头 `userAgent`）
 */
export function buildFeatureFlags(
    args: ScriptArgs,
    options?: BuildFeatureFlagsOptions
): FeatureFlags {
    const isStash = isStashUserAgent(options?.userAgent);
    return {
        isStash,
        groupType: parseGroupType(args, isStash),
        ipv6Enabled: parseBool(args.ipv6, ARG_DEFAULTS.ipv6Enabled),
        fullConfig: parseBool(args.full, ARG_DEFAULTS.fullConfig),
        keepAliveEnabled: parseBool(args.keepalive, ARG_DEFAULTS.keepAliveEnabled),
        fakeIPEnabled: parseBool(args.fakeip, ARG_DEFAULTS.fakeIPEnabled),
        quicEnabled: parseBool(args.quic, ARG_DEFAULTS.quicEnabled),
        regexFilter: parseBool(args.regex, ARG_DEFAULTS.regexFilter),
        tunEnabled: parseBool(args.tun, ARG_DEFAULTS.tunEnabled),
        countryThreshold: parseNumber(args.threshold, ARG_DEFAULTS.countryThreshold),
        adblockSource: parseAdblockSource(args),
    };
}
