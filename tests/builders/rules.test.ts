import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildRules } from "../../src/builders/rules";
import { PROXY_GROUPS } from "../../src/catalog/group-names";
import { ruleSets } from "../../src/catalog/rule-sets";

describe("buildRules", () => {
    it("未启用 quic 时在直连修复后、代理服务前插入 UDP 443 REJECT-DROP 规则", () => {
        const rules = buildRules({ quicEnabled: false, hasTailscale: false, adblockSource: 0 });
        const quicRule = "AND,((DST-PORT,443),(NETWORK,UDP)),REJECT-DROP";
        const quicIndex = rules.indexOf(quicRule);
        const privateIndex = rules.indexOf("GEOIP,private,DIRECT,no-resolve");
        const microsoftCnIndex = rules.indexOf("GEOSITE,microsoft@cn,DIRECT");
        const youtubeIndex = rules.indexOf(`GEOSITE,youtube,${PROXY_GROUPS.YOUTUBE}`);

        assert.ok(quicIndex > privateIndex);
        assert.ok(quicIndex > microsoftCnIndex);
        assert.ok(quicIndex < youtubeIndex);
    });

    it("isStash 且未启用 quic 时使用 SCRIPT,quic,REJECT-DROP,no-track", () => {
        const rules = buildRules({
            quicEnabled: false,
            hasTailscale: false,
            adblockSource: 0,
            isStash: true,
        });
        const scriptQuicIndex = rules.indexOf("SCRIPT,quic,REJECT-DROP,no-track");
        const microsoftCnIndex = rules.indexOf("GEOSITE,microsoft@cn,DIRECT");
        const youtubeIndex = rules.indexOf(`GEOSITE,youtube,${PROXY_GROUPS.YOUTUBE}`);

        assert.ok(scriptQuicIndex > microsoftCnIndex);
        assert.ok(scriptQuicIndex < youtubeIndex);
        assert.ok(!rules.some((rule) => rule.startsWith("AND,")));
    });

    it("启用 quic 时不插入拦截规则", () => {
        const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
        assert.ok(!rules.some((rule) => rule.startsWith("AND,") || rule.startsWith("SCRIPT,quic")));
        const stashRules = buildRules({
            quicEnabled: true,
            hasTailscale: false,
            adblockSource: 0,
            isStash: true,
        });
        assert.ok(
            !stashRules.some((rule) => rule.startsWith("AND,") || rule.startsWith("SCRIPT,quic"))
        );
    });

    it("Tailscale 存在时生成对应分流规则", () => {
        const rules = buildRules({ quicEnabled: true, hasTailscale: true, adblockSource: 0 });
        assert.ok(rules.includes("IP-CIDR,100.64.0.0/10,Tailscale,no-resolve"));
        assert.ok(rules.includes("DOMAIN-SUFFIX,ts.net,Tailscale"));
    });

    it("Tailscale 不存在时不生成对应分流规则", () => {
        const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
        assert.ok(!rules.some((rule) => rule.includes("Tailscale")));
    });

    it("所有引用的规则集均已注册", () => {
        const rules = buildRules({ quicEnabled: true, hasTailscale: true, adblockSource: 2 });
        for (const rule of rules) {
            if (!rule.startsWith("RULE-SET,")) continue;
            const key = rule.split(",")[1];
            assert.ok(key in ruleSets, `未注册的规则集: ${key}`);
        }
    });

    it("使用 GEOSITE,cn 与 geolocation-!cn 替代 GFWList，并以 MATCH 收尾", () => {
        const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
        assert.ok(!rules.some((rule) => rule.includes("GFWList")));
        assert.deepEqual(rules.slice(-4), [
            "GEOSITE,cn,DIRECT",
            "GEOSITE,geolocation-!cn,选择代理",
            "GEOIP,cn,DIRECT",
            "MATCH,Final",
        ]);
    });

    it("adblock=0 时不包含任何广告拦截规则", () => {
        const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource: 0 });
        assert.ok(
            !rules.some(
                (rule) =>
                    rule.includes("ADBlock") ||
                    rule.includes("AdditionalFilter") ||
                    rule.includes("tigr1234566.github.io")
            )
        );
    });

    it("adblock>0 时统一引用 ADBlock 与 AdditionalFilter 并直接 REJECT", () => {
        for (const adblockSource of [1, 2, 3] as const) {
            const rules = buildRules({ quicEnabled: true, hasTailscale: false, adblockSource });
            assert.ok(rules.includes("RULE-SET,ADBlock,REJECT"));
            assert.ok(rules.includes("RULE-SET,AdditionalFilter,REJECT"));
        }
    });

    it("isStash 时使用 GEOIP,LAN、为广告拦截添加 REJECT,pre-matching,no-track 并内联极小规则集", () => {
        const rules = buildRules({
            quicEnabled: true,
            hasTailscale: false,
            adblockSource: 3,
            isStash: true,
        });

        assert.ok(rules.includes("GEOIP,LAN,DIRECT,no-resolve"));
        assert.ok(!rules.includes("GEOIP,private,DIRECT,no-resolve"));
        assert.ok(rules.includes("RULE-SET,ADBlock,REJECT,pre-matching,no-track"));
        assert.ok(!rules.some((rule) => rule.includes("RULE-SET,AdditionalFilter")));
        assert.ok(!rules.some((rule) => rule.includes("RULE-SET,SteamFix")));
        assert.ok(rules.includes("DOMAIN,tigr1234566.github.io,REJECT,pre-matching,no-track"));
        assert.ok(rules.includes("DOMAIN,rezvorck.github.io,REJECT,pre-matching,no-track"));
        assert.ok(rules.includes("DOMAIN,steamcdn-a.akamaihd.net,DIRECT"));
        assert.ok(rules.includes("DOMAIN-SUFFIX,cm.steampowered.com,DIRECT"));
        assert.ok(rules.includes("DOMAIN-SUFFIX,steamserver.net,DIRECT"));

        const noAdRules = buildRules({
            quicEnabled: true,
            hasTailscale: false,
            adblockSource: 0,
            isStash: true,
        });
        assert.ok(
            !noAdRules.some(
                (rule) => rule.includes("ADBlock") || rule.includes("tigr1234566.github.io")
            )
        );
    });
});
