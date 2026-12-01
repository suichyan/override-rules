/**
 * 分流规则
 *
 * 规则中引用的规则集名称通过 `ruleSet()` 生成，受 `RuleSetKey` 类型约束，
 * 不会出现引用未注册规则集的静默错误。
 */

import { PROXY_GROUPS } from "../catalog/group-names";
import {
    ruleSet,
    STASH_INLINE_ADDITIONAL_FILTER_RULES,
    STASH_INLINE_STEAM_FIX_RULES,
} from "../catalog/rule-sets";
import { isNotNull } from "../utils/primitives";
import type { AdblockSource } from "../types/args";

export interface BuildRulesInput {
    quicEnabled: boolean;
    hasTailscale: boolean;
    adblockSource: AdblockSource;
    /** 是否为 Stash 客户端模式（启用 GEOIP,LAN、no-track、极小规则内联与 SCRIPT QUIC 拦截）。 */
    isStash?: boolean;
}

/**
 * 构建最终的规则列表。
 * @param input.quicEnabled - 是否允许 QUIC（未启用时在直连规则之后插入 UDP:443 拦截规则）
 * @param input.hasTailscale - 是否存在 Tailscale 节点（决定是否生成 Tailscale 分流规则）
 * @param input.adblockSource - 去广告规则来源（0=关闭，1=adrules.top，2=217heidai，3=AWAvenue）
 * @param input.isStash - 是否为 Stash 客户端模式
 */
export function buildRules({
    quicEnabled,
    hasTailscale,
    adblockSource,
    isStash = false,
}: BuildRulesInput): string[] {
    let quicBlockRule: string | null = null;
    if (!quicEnabled) {
        quicBlockRule = isStash
            ? `SCRIPT,quic,REJECT-DROP,no-track`
            : `AND,((DST-PORT,443),(NETWORK,UDP)),REJECT-DROP`;
    }

    const adblockRules: string[] = [];
    if (adblockSource > 0) {
        adblockRules.push(
            ruleSet("ADBlock", PROXY_GROUPS.AD_BLOCK, isStash ? ["no-track"] : undefined)
        );
        if (isStash) {
            adblockRules.push(
                ...STASH_INLINE_ADDITIONAL_FILTER_RULES.map(
                    (rule) => `${rule},${PROXY_GROUPS.AD_BLOCK},no-track`
                )
            );
        } else {
            adblockRules.push(ruleSet("AdditionalFilter", PROXY_GROUPS.AD_BLOCK));
        }
    }

    const steamFixRules = isStash
        ? STASH_INLINE_STEAM_FIX_RULES.map((rule) => `${rule},DIRECT`)
        : [ruleSet("SteamFix", "DIRECT")];

    return [
        hasTailscale ? `IP-CIDR,100.64.0.0/10,${PROXY_GROUPS.TAILSCALE},no-resolve` : null,
        hasTailscale ? `IP-CIDR,fd7a:115c:a1e0::/48,${PROXY_GROUPS.TAILSCALE},no-resolve` : null,
        hasTailscale ? `DOMAIN-SUFFIX,ts.net,${PROXY_GROUPS.TAILSCALE}` : null,
        isStash ? `GEOIP,LAN,DIRECT,no-resolve` : `GEOIP,private,DIRECT,no-resolve`,
        ...adblockRules,
        ruleSet("SogouInput", PROXY_GROUPS.SOGOU_INPUT),
        ...steamFixRules,
        `GEOSITE,google-play@cn,DIRECT`,
        `GEOSITE,microsoft@cn,DIRECT`,
        quicBlockRule,
        `DOMAIN-SUFFIX,truthsocial.com,${PROXY_GROUPS.TRUTH_SOCIAL}`,
        ruleSet("StaticResources", PROXY_GROUPS.STATIC_RESOURCES),
        ruleSet("CDNResources", PROXY_GROUPS.STATIC_RESOURCES),
        ruleSet("AdditionalCDNResources", PROXY_GROUPS.STATIC_RESOURCES),
        `GEOSITE,category-cryptocurrency,${PROXY_GROUPS.CRYPTO}`,
        `GEOSITE,category-finance,${PROXY_GROUPS.FINANCE}`,
        `GEOSITE,category-ai-!cn,${PROXY_GROUPS.AI_SERVICE}`,
        `GEOSITE,bilibili,${PROXY_GROUPS.BILIBILI}`,
        `GEOSITE,youtube,${PROXY_GROUPS.YOUTUBE}`,
        `GEOSITE,telegram,${PROXY_GROUPS.TELEGRAM}`,
        `GEOIP,telegram,${PROXY_GROUPS.TELEGRAM},no-resolve`,
        `GEOSITE,xbox,${PROXY_GROUPS.XBOX}`,
        `GEOSITE,github,${PROXY_GROUPS.GITHUB}`,
        `GEOSITE,netflix,${PROXY_GROUPS.NETFLIX}`,
        `GEOSITE,twitch,${PROXY_GROUPS.TWITCH}`,
        `GEOIP,netflix,${PROXY_GROUPS.NETFLIX},no-resolve`,
        `GEOSITE,spotify,${PROXY_GROUPS.SPOTIFY}`,
        `GEOSITE,bahamut,${PROXY_GROUPS.BAHAMUT}`,
        `GEOSITE,pikpak,${PROXY_GROUPS.PIKPAK}`,
        `GEOSITE,twitter,${PROXY_GROUPS.TWITTER}`,
        ruleSet("EHentai", PROXY_GROUPS.EHENTAI),
        ruleSet("TikTok", PROXY_GROUPS.TIKTOK),
        `GEOSITE,apple,${PROXY_GROUPS.APPLE}`,
        `GEOSITE,microsoft,${PROXY_GROUPS.MICROSOFT}`,
        `GEOSITE,google,${PROXY_GROUPS.GOOGLE}`,
        `GEOSITE,cn,DIRECT`,
        `GEOSITE,geolocation-!cn,${PROXY_GROUPS.SELECT}`,
        `GEOIP,cn,DIRECT`,
        `MATCH,${PROXY_GROUPS.FINAL}`,
    ].filter(isNotNull);
}
