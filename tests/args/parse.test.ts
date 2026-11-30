import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    buildFeatureFlags,
    extractUserAgent,
    isCoreUserAgent,
    isStashUserAgent,
} from "../../src/args/parse";
import { ARG_DEFAULTS } from "../../src/args/schema";

describe("buildFeatureFlags", () => {
    it("无参数时使用默认值", () => {
        const flags = buildFeatureFlags({});
        assert.equal(flags.isStash, false);
        assert.equal(flags.groupType, ARG_DEFAULTS.groupType);
        assert.equal(flags.countryThreshold, ARG_DEFAULTS.countryThreshold);
        assert.equal(flags.ipv6Enabled, ARG_DEFAULTS.ipv6Enabled);
        assert.equal(flags.fullConfig, ARG_DEFAULTS.fullConfig);
        assert.equal(flags.keepAliveEnabled, ARG_DEFAULTS.keepAliveEnabled);
        assert.equal(flags.fakeIPEnabled, ARG_DEFAULTS.fakeIPEnabled);
        assert.equal(flags.quicEnabled, ARG_DEFAULTS.quicEnabled);
        assert.equal(flags.regexFilter, ARG_DEFAULTS.regexFilter);
        assert.equal(flags.tunEnabled, ARG_DEFAULTS.tunEnabled);
        assert.equal(flags.adblockSource, ARG_DEFAULTS.adblockSource);
    });

    it("解析 grouptype 的合法取值", () => {
        assert.equal(buildFeatureFlags({ grouptype: "0" }).groupType, 0);
        assert.equal(buildFeatureFlags({ grouptype: "1" }).groupType, 1);
        assert.equal(buildFeatureFlags({ grouptype: "2" }).groupType, 2);
        assert.equal(buildFeatureFlags({ grouptype: "3" }).groupType, 3);
        assert.equal(buildFeatureFlags({ grouptype: "smart" }).groupType, 3);
        assert.equal(buildFeatureFlags({ grouptype: "SMART" }).groupType, 3);
        assert.equal(buildFeatureFlags({ grouptype: " smart " }).groupType, 3);
    });

    it("非法 grouptype 回退为默认值", () => {
        assert.equal(buildFeatureFlags({ grouptype: "9" }).groupType, ARG_DEFAULTS.groupType);
    });

    it("向后兼容 loadbalance", () => {
        assert.equal(buildFeatureFlags({ loadbalance: "true" }).groupType, 2);
        assert.equal(buildFeatureFlags({ loadbalance: "false" }).groupType, 1);
        // 显式 grouptype 优先于 loadbalance
        assert.equal(buildFeatureFlags({ loadbalance: "true", grouptype: "0" }).groupType, 0);
        assert.equal(buildFeatureFlags({ loadbalance: "false", grouptype: "2" }).groupType, 2);
        assert.equal(buildFeatureFlags({ loadbalance: "false", grouptype: "smart" }).groupType, 3);
        // grouptype 未指定或非法时才回退到 loadbalance
        assert.equal(buildFeatureFlags({ loadbalance: "true", grouptype: "9" }).groupType, 2);
    });

    it("检测到 Stash UA 时始终强制覆盖为 smart（3）", () => {
        const stashOpt = { userAgent: "Stash/5.1.0 CFNetwork/1498.700.2 Darwin/23.6.0" };
        assert.equal(buildFeatureFlags({}, stashOpt).isStash, true);
        assert.equal(buildFeatureFlags({}, stashOpt).groupType, 3);
        assert.equal(buildFeatureFlags({ grouptype: "0" }, stashOpt).groupType, 3);
        assert.equal(buildFeatureFlags({ grouptype: "1" }, stashOpt).groupType, 3);
        assert.equal(buildFeatureFlags({ grouptype: "2" }, stashOpt).groupType, 3);
        assert.equal(buildFeatureFlags({ loadbalance: "true" }, stashOpt).groupType, 3);
    });

    it("非 Stash UA 不影响原有 grouptype 与 loadbalance 解析", () => {
        const clashOpt = { userAgent: "ClashMeta/1.18.0" };
        assert.equal(buildFeatureFlags({}, clashOpt).isStash, false);
        assert.equal(buildFeatureFlags({}, clashOpt).groupType, ARG_DEFAULTS.groupType);
        assert.equal(buildFeatureFlags({ grouptype: "0" }, clashOpt).groupType, 0);
        assert.equal(buildFeatureFlags({ loadbalance: "true" }, clashOpt).groupType, 2);
    });

    it("未传 full 时按裸核/CLI UA 自动开启，显式 full 参数始终优先", () => {
        const coreOpt = { userAgent: "mihomo/1.19.0" };
        const curlOpt = { userAgent: "curl/8.7.1" };
        const guiOpt = { userAgent: "mihomo.party/v1.5.2" };
        const stashOpt = { userAgent: "Stash/5.1.0" };

        assert.equal(buildFeatureFlags({}, coreOpt).fullConfig, true);
        assert.equal(buildFeatureFlags({}, curlOpt).fullConfig, true);
        assert.equal(buildFeatureFlags({}, guiOpt).fullConfig, false);
        assert.equal(buildFeatureFlags({}, stashOpt).fullConfig, false);

        assert.equal(buildFeatureFlags({ full: "false" }, coreOpt).fullConfig, false);
        assert.equal(buildFeatureFlags({ full: "true" }, guiOpt).fullConfig, true);
        assert.equal(buildFeatureFlags({ full: "true" }, stashOpt).fullConfig, true);
    });

    it("fakeip 显式传 false 时关闭", () => {
        assert.equal(buildFeatureFlags({ fakeip: "false" }).fakeIPEnabled, false);
    });

    it("解析 adblock 的合法取值", () => {
        assert.equal(buildFeatureFlags({ adblock: "0" }).adblockSource, 0);
        assert.equal(buildFeatureFlags({ adblock: "1" }).adblockSource, 1);
        assert.equal(buildFeatureFlags({ adblock: "2" }).adblockSource, 2);
        assert.equal(buildFeatureFlags({ adblock: "3" }).adblockSource, 3);
    });

    it("非法 adblock 回退为默认值", () => {
        assert.equal(buildFeatureFlags({ adblock: "9" }).adblockSource, ARG_DEFAULTS.adblockSource);
        assert.equal(
            buildFeatureFlags({ adblock: "-1" }).adblockSource,
            ARG_DEFAULTS.adblockSource
        );
        assert.equal(
            buildFeatureFlags({ adblock: "abc" }).adblockSource,
            ARG_DEFAULTS.adblockSource
        );
    });
});

describe("extractUserAgent & isStashUserAgent", () => {
    it("从 headers 大小写不敏感提取 user-agent", () => {
        assert.equal(
            extractUserAgent({ _req: { headers: { "user-agent": "Stash/5.1.0" } } }),
            "Stash/5.1.0"
        );
        assert.equal(
            extractUserAgent({ _req: { headers: { "User-Agent": "Stash/5.2.0" } } }),
            "Stash/5.2.0"
        );
        assert.equal(
            extractUserAgent({ _req: { headers: { "User-Agent": ["Stash/5.1.0", "CFNetwork"] } } }),
            "Stash/5.1.0 CFNetwork"
        );
        assert.equal(extractUserAgent(), undefined);
        assert.equal(extractUserAgent({}), undefined);
        assert.equal(extractUserAgent({ _req: {} }), undefined);
    });

    it("准确识别 Stash UA 并避免误匹配", () => {
        assert.equal(isStashUserAgent("Stash/5.1.0 CFNetwork/1498.700.2 Darwin/23.6.0"), true);
        assert.equal(isStashUserAgent("stash"), true);
        assert.equal(isStashUserAgent("ClashMeta/1.0"), false);
        assert.equal(isStashUserAgent("mustache/1.0"), false);
        assert.equal(isStashUserAgent(), false);
    });

    it("准确识别裸核/CLI UA 并排除常见 GUI 客户端", () => {
        assert.equal(isCoreUserAgent("mihomo/1.19.0"), true);
        assert.equal(isCoreUserAgent("clash.meta/1.18.0"), true);
        assert.equal(isCoreUserAgent("curl/8.7.1"), true);
        assert.equal(isCoreUserAgent("Wget/1.21.4"), true);
        assert.equal(isCoreUserAgent("Nikki/1.19.0"), true);
        assert.equal(isCoreUserAgent("OpenClash"), true);
        assert.equal(isCoreUserAgent("mihomo.party/v1.5.2"), false);
        assert.equal(isCoreUserAgent("clash-verge/v2.0.0"), false);
        assert.equal(isCoreUserAgent("FlClash/v0.8.0"), false);
        assert.equal(isCoreUserAgent("ClashMetaForAndroid/2.11.0"), false);
        assert.equal(isCoreUserAgent("Stash/5.1.0"), false);
        assert.equal(isCoreUserAgent(), false);
    });
});
