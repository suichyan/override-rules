import assert from "node:assert/strict";
import { describe, it } from "node:test";
import vm from "node:vm";
import * as esbuild from "esbuild";

import { buildFeatureFlags, type BuildFeatureFlagsOptions } from "../../src/args/parse";
import { analyzeNodes } from "../../src/analysis/classify";
import { buildBaseLists } from "../../src/builders/selectors";
import { assembleConfig } from "../../src/builders/config";
import { buildProxyGroups } from "../../src/builders/proxy-groups";
import { HIGH_MULTIPLIER_EXCLUDE_PATTERN } from "../../src/catalog/countries";
import { PROXY_GROUPS } from "../../src/catalog/group-names";
import { LOW_COST_EXCLUDE_PATTERN } from "../../src/catalog/low-cost";
import { ruleSets } from "../../src/catalog/rule-sets";
import { STASH_SCRIPT_PROVIDERS, STASH_TILES } from "../../src/catalog/stash-tiles";
import type { ClashConfig, StashScriptProvider } from "../../src/types/clash";
import type { ProxyGroup } from "../../src/types/proxy";
import type { ScriptArgs } from "../../src/types/args";

function run(
    args: ScriptArgs,
    config: ClashConfig,
    flagOptions?: BuildFeatureFlagsOptions
): ClashConfig {
    const flags = buildFeatureFlags(args, flagOptions);
    const proxies = config.proxies ?? [];
    const nodes = analyzeNodes(proxies, flags.countryThreshold);
    const lists = buildBaseLists({
        landing: nodes.landing,
        landingNodes: nodes.landingNodes,
        lowCostNodes: nodes.lowCostNodes,
        nonLandingNodes: nodes.nonLandingNodes,
        tailscaleNodes: nodes.tailscaleNodes,
        regexFilter: flags.regexFilter,
        regions: nodes.regionLayout,
    });
    const proxyGroups = buildProxyGroups({ flags, nodes, lists });
    return assembleConfig(config, { flags, nodes, proxyGroups });
}

function group(config: ClashConfig, name: string): ProxyGroup | undefined {
    return config["proxy-groups"]?.find((item) => item.name === name);
}

const CONFIG: ClashConfig = {
    proxies: [{ name: "香港01" }, { name: "香港02" }, { name: "美国01" }, { name: "美国02" }],
    hosts: { "example.com": ["1.2.3.4"] },
};

describe("assembleConfig", () => {
    it("追加 GLOBAL 组并以其前置组为候选", () => {
        const result = run({}, CONFIG);
        const groups = result["proxy-groups"] ?? [];
        const global = groups.at(-1);

        assert.equal(global?.name, PROXY_GROUPS.GLOBAL);
        assert.equal(global?.["include-all"], true);
        assert.deepEqual(
            global?.proxies,
            groups.slice(0, -1).map((item) => item.name)
        );
    });

    it("保留上游 proxies 与 hosts", () => {
        const result = run({}, CONFIG);
        assert.deepEqual(result.proxies, CONFIG.proxies);
        assert.deepEqual(result.hosts, CONFIG.hosts);
    });

    it("丢弃无名称节点，不写入 proxies 或代理组", () => {
        const result = run({}, { proxies: [{ name: "" }, { name: "香港01" }] });

        assert.deepEqual(result.proxies, [{ name: "香港01" }]);
        assert.deepEqual(group(result, PROXY_GROUPS.SELECT)?.proxies, ["香港01", "DIRECT"]);
    });

    it("无上游 hosts 时不输出 hosts 字段", () => {
        const result = run({}, { proxies: [{ name: "香港01" }] });
        assert.ok(!("hosts" in result));
    });

    it("full=true 时追加完整内核参数", () => {
        const result = run({ full: "true" }, CONFIG);
        assert.equal(result["mixed-port"], 7890);
        assert.equal(result["external-controller"], "127.0.0.1:9090");
        assert.equal(result.mode, "rule");
    });

    it("full 默认关闭", () => {
        const result = run({}, CONFIG);
        assert.equal(result["mixed-port"], undefined);
    });

    it("无地区组时主组直接使用节点（回归 #64）", () => {
        const result = run({}, { proxies: [{ name: "NodeA" }, { name: "NodeB" }] });

        // 展平后没有 FALLBACK 的相互嵌套，也不再生成「手动选择」组。
        assert.deepEqual(group(result, PROXY_GROUPS.SELECT)?.proxies, ["NodeA", "NodeB", "DIRECT"]);
        assert.deepEqual(group(result, PROXY_GROUPS.FALLBACK)?.proxies, ["NodeA", "NodeB"]);
        assert.equal(group(result, PROXY_GROUPS.MANUAL), undefined);

        // 服务组也直接使用展平节点，不再引用「选择代理」。
        assert.deepEqual(group(result, PROXY_GROUPS.YOUTUBE)?.proxies, [
            "NodeA",
            "NodeB",
            "DIRECT",
        ]);
        assert.deepEqual(group(result, PROXY_GROUPS.FINANCE)?.proxies, [
            "DIRECT",
            "NodeA",
            "NodeB",
        ]);
        // 没有低倍率组时，静态资源组保持正常顺序。
        assert.deepEqual(group(result, PROXY_GROUPS.STATIC_RESOURCES)?.proxies, [
            "NodeA",
            "NodeB",
            "DIRECT",
        ]);
    });

    it("存在低倍率组时静态资源组优先使用低倍率节点", () => {
        const result = run(
            {},
            {
                proxies: [
                    { name: "香港01" },
                    { name: "香港02" },
                    { name: "美国01" },
                    { name: "美国02" },
                    { name: "香港 0.2x 大流量" },
                ],
            }
        );

        assert.deepEqual(group(result, PROXY_GROUPS.STATIC_RESOURCES)?.proxies, [
            PROXY_GROUPS.LOW_COST,
            PROXY_GROUPS.SELECT,
            "香港节点",
            "美国节点",
            PROXY_GROUPS.MANUAL,
            "DIRECT",
        ]);
        // 低倍率节点只进入低倍率组，不出现在对应地区组中。
        assert.deepEqual(group(result, PROXY_GROUPS.LOW_COST)?.proxies, ["香港 0.2x 大流量"]);
        assert.deepEqual(group(result, "香港节点")?.proxies, ["香港01", "香港02"]);
        // 其他服务组仍保持正常顺序，低倍率组只移动一次。
        assert.deepEqual(group(result, PROXY_GROUPS.YOUTUBE)?.proxies, [
            PROXY_GROUPS.SELECT,
            "香港节点",
            "美国节点",
            PROXY_GROUPS.LOW_COST,
            PROXY_GROUPS.MANUAL,
            "DIRECT",
        ]);
    });

    it("展平模式下静态资源组同样优先使用低倍率节点", () => {
        const result = run({}, { proxies: [{ name: "NodeA" }, { name: "NodeB 0.2x 大流量" }] });

        assert.deepEqual(group(result, PROXY_GROUPS.STATIC_RESOURCES)?.proxies, [
            PROXY_GROUPS.LOW_COST,
            "NodeA",
            "NodeB 0.2x 大流量",
            "DIRECT",
        ]);
        assert.deepEqual(group(result, PROXY_GROUPS.YOUTUBE)?.proxies, [
            "NodeA",
            "NodeB 0.2x 大流量",
            PROXY_GROUPS.LOW_COST,
            "DIRECT",
        ]);
    });

    it("空 proxies 时所有代理组都不为空，且展平模式不生成手动选择组", () => {
        const result = run({}, { proxies: [] });
        const groups = result["proxy-groups"] ?? [];

        assert.deepEqual(group(result, PROXY_GROUPS.SELECT)?.proxies, ["DIRECT"]);
        assert.equal(group(result, PROXY_GROUPS.MANUAL), undefined);
        assert.deepEqual(group(result, PROXY_GROUPS.FALLBACK)?.proxies, ["DIRECT"]);
        assert.deepEqual(group(result, PROXY_GROUPS.YOUTUBE)?.proxies, ["DIRECT"]);
        assert.deepEqual(group(result, PROXY_GROUPS.FINANCE)?.proxies, ["DIRECT"]);

        for (const item of groups) {
            if (item.proxies) {
                assert.ok(item.proxies.length > 0, `${item.name} 不应包含空 proxies`);
            }
        }
    });

    it("全落地时保留落地节点组，前置代理仅包含 DIRECT", () => {
        const result = run({}, { proxies: [{ name: "落地A", "dialer-proxy": "前置代理" }] });

        assert.deepEqual(group(result, PROXY_GROUPS.LANDING)?.proxies, ["落地A"]);
        assert.deepEqual(group(result, PROXY_GROUPS.FRONT_PROXY)?.proxies, ["DIRECT"]);
        assert.deepEqual(group(result, PROXY_GROUPS.SELECT)?.proxies, [
            PROXY_GROUPS.LANDING,
            "DIRECT",
        ]);
        assert.deepEqual(group(result, PROXY_GROUPS.FALLBACK)?.proxies, [PROXY_GROUPS.LANDING]);
        assert.equal(group(result, PROXY_GROUPS.MANUAL), undefined);
        assert.deepEqual(group(result, PROXY_GROUPS.YOUTUBE)?.proxies, [
            PROXY_GROUPS.LANDING,
            "DIRECT",
        ]);
        assert.deepEqual(group(result, PROXY_GROUPS.FINANCE)?.proxies, [
            "DIRECT",
            PROXY_GROUPS.LANDING,
        ]);
    });

    it("展平 + regex 时前置代理仍显式排除落地节点", () => {
        const result = run(
            { regex: "true" },
            {
                proxies: [
                    { name: "香港01" },
                    { name: "香港02" },
                    { name: "落地A", "dialer-proxy": "前置代理" },
                ],
            }
        );

        assert.deepEqual(group(result, PROXY_GROUPS.FRONT_PROXY)?.proxies, [
            "DIRECT",
            "香港01",
            "香港02",
        ]);
        assert.equal(group(result, PROXY_GROUPS.SELECT)?.["exclude-filter"], "^(?:落地A)$");
        assert.equal(group(result, PROXY_GROUPS.SELECT)?.["include-all"], true);

        const youtube = group(result, PROXY_GROUPS.YOUTUBE);
        assert.equal(youtube?.["include-all"], true);
        assert.equal(youtube?.["exclude-filter"], "^(?:落地A)$");
        assert.deepEqual(youtube?.proxies, [PROXY_GROUPS.LANDING, PROXY_GROUPS.LOW_COST, "DIRECT"]);
        assert.deepEqual(group(result, PROXY_GROUPS.FINANCE)?.proxies, [
            "DIRECT",
            PROXY_GROUPS.LANDING,
            PROXY_GROUPS.LOW_COST,
        ]);
    });

    it("只有台湾时服务组不引用未生成的地区组", () => {
        const result = run({}, { proxies: [{ name: "台湾01" }, { name: "台湾02" }] });
        const allGroupNames = (result["proxy-groups"] ?? []).map((item) => item.name);

        assert.ok(!allGroupNames.includes("台湾节点"));
        assert.deepEqual(group(result, PROXY_GROUPS.BILIBILI)?.proxies, [
            "DIRECT",
            "台湾01",
            "台湾02",
        ]);
    });

    it("regex=true 时手动选择组使用 include-all，不枚举节点名称", () => {
        const result = run({ regex: "true" }, CONFIG);
        const manual = (result["proxy-groups"] ?? []).find(
            (group) => group.name === PROXY_GROUPS.MANUAL
        );

        assert.equal(manual?.["include-all"], true);
        assert.equal(manual?.proxies, undefined);
    });

    it("regex=false 时手动选择组仍按上游顺序枚举节点名称", () => {
        const result = run({}, CONFIG);
        const manual = (result["proxy-groups"] ?? []).find(
            (group) => group.name === PROXY_GROUPS.MANUAL
        );

        assert.equal(manual?.["include-all"], undefined);
        assert.deepEqual(
            manual?.proxies,
            CONFIG.proxies?.map((node) => node.name)
        );
    });

    it("Tailscale 组隐藏且不进入手动选择列表", () => {
        const result = run(
            {},
            {
                proxies: [
                    { name: "香港01" },
                    { name: "香港02" },
                    { name: "美国01" },
                    { name: "美国02" },
                    { name: "Tailscale出口", type: "tailscale" },
                ],
            }
        );

        const tailscale = group(result, PROXY_GROUPS.TAILSCALE);
        assert.equal(tailscale?.hidden, true);
        assert.deepEqual(tailscale?.proxies, ["Tailscale出口"]);

        assert.deepEqual(group(result, PROXY_GROUPS.MANUAL)?.proxies, [
            "香港01",
            "香港02",
            "美国01",
            "美国02",
        ]);
    });

    it("展平模式下 Tailscale 节点不进入任何常规选择列表", () => {
        const result = run(
            {},
            {
                proxies: [{ name: "香港01" }, { name: "Tailscale出口", type: "tailscale" }],
            }
        );

        assert.equal(group(result, PROXY_GROUPS.MANUAL), undefined);
        assert.deepEqual(group(result, PROXY_GROUPS.SELECT)?.proxies, ["香港01", "DIRECT"]);
        assert.deepEqual(group(result, PROXY_GROUPS.FALLBACK)?.proxies, ["香港01"]);
        assert.deepEqual(group(result, PROXY_GROUPS.YOUTUBE)?.proxies, ["香港01", "DIRECT"]);
        assert.equal(group(result, PROXY_GROUPS.TAILSCALE)?.hidden, true);
    });

    it("regex 分组模式下手动选择组排除 Tailscale", () => {
        const result = run(
            { regex: "true" },
            {
                proxies: [
                    { name: "香港01" },
                    { name: "香港02" },
                    { name: "美国01" },
                    { name: "美国02" },
                    { name: "Tailscale出口", type: "tailscale" },
                ],
            }
        );

        const manual = group(result, PROXY_GROUPS.MANUAL);
        assert.equal(manual?.["include-all"], true);
        assert.equal(manual?.["exclude-filter"], "^(?:Tailscale出口)$");
    });

    it("regex 地区组与低倍率组均排除 Tailscale", () => {
        const result = run(
            { regex: "true" },
            {
                proxies: [
                    { name: "香港01" },
                    { name: "香港02" },
                    { name: "美国01" },
                    { name: "美国02" },
                    { name: "美国-Tailscale 低倍率", type: "tailscale" },
                ],
            }
        );

        assert.equal(
            group(result, "香港节点")?.["exclude-filter"],
            `${HIGH_MULTIPLIER_EXCLUDE_PATTERN}|${LOW_COST_EXCLUDE_PATTERN}|^(?:美国-Tailscale 低倍率)$`
        );
        assert.equal(
            group(result, "美国节点")?.["exclude-filter"],
            `美属|亚美尼亚|圣多美|普林西比|${HIGH_MULTIPLIER_EXCLUDE_PATTERN}|${LOW_COST_EXCLUDE_PATTERN}|^(?:美国-Tailscale 低倍率)$`
        );
        assert.equal(
            group(result, PROXY_GROUPS.LOW_COST)?.["exclude-filter"],
            "^(?:美国-Tailscale 低倍率)$"
        );
    });

    it("regex 展平模式同时排除落地节点与 Tailscale", () => {
        const result = run(
            { regex: "true" },
            {
                proxies: [
                    { name: "香港01" },
                    { name: "落地A", "dialer-proxy": "前置代理" },
                    { name: "Tailscale出口", type: "tailscale" },
                ],
            }
        );

        const expected = "^(?:落地A|Tailscale出口)$";
        assert.equal(group(result, PROXY_GROUPS.SELECT)?.["exclude-filter"], expected);
        assert.equal(group(result, PROXY_GROUPS.YOUTUBE)?.["exclude-filter"], expected);
        assert.equal(group(result, PROXY_GROUPS.TAILSCALE)?.hidden, true);
    });

    it("引用同一份规则集与 Geo 数据源（非 Stash）", () => {
        const result = run({}, CONFIG);
        const providers = result["rule-providers"] ?? {};
        assert.equal(providers.StaticResources, ruleSets.StaticResources);
        assert.equal(result["geodata-mode"], true);
        assert.equal(result["geo-auto-update"], true);
        assert.equal(result["geo-update-interval"], 24);
        assert.ok(result["geox-url"]?.geoip);
        assert.ok(result.sniffer);
        assert.ok(result.tun);
        assert.equal(result.script, undefined);
        assert.equal("tiles" in result, false);
        assert.equal("script-providers" in result, false);
    });

    it("grouptype=3 / smart 与 Stash UA 将地区组和低倍率组切换为 smart，其他组保持不变", () => {
        const proxiesConfig: ClashConfig = {
            proxies: [
                { name: "香港01" },
                { name: "香港02" },
                { name: "美国01" },
                { name: "美国02" },
                { name: "香港 0.2x 低倍率" },
            ],
        };

        for (const result of [
            run({ grouptype: "3" }, proxiesConfig),
            run({ grouptype: "smart" }, proxiesConfig),
            run({ grouptype: "0" }, proxiesConfig, {
                userAgent: "Stash/5.1.0 CFNetwork/1498.700.2 Darwin/23.6.0",
            }),
        ]) {
            assert.equal(group(result, "香港节点")?.type, "smart");
            assert.equal(group(result, "美国节点")?.type, "smart");
            assert.equal(group(result, PROXY_GROUPS.LOW_COST)?.type, "smart");
            assert.equal(group(result, PROXY_GROUPS.FALLBACK)?.type, "fallback");
            assert.equal(group(result, PROXY_GROUPS.SELECT)?.type, "select");
        }
    });

    it("Stash UA 下精简 Mihomo 专属顶层字段，启用轻量化 UDP DNS 与 SCRIPT QUIC 拦截且不继承上游 DNS", () => {
        const stashOpt = { userAgent: "Stash/5.1.0" };
        const result = run(
            { grouptype: "0", ipv6: "true" },
            {
                ...CONFIG,
                dns: {
                    "enhanced-mode": "fake-ip",
                    nameserver: ["https://223.5.5.5/dns-query#skip-cert-verify=true"],
                    "proxy-server-nameserver": [
                        "https://doh.pub/dns-query#skip-cert-verify=true",
                        "tls://dot.pub#skip-cert-verify=true",
                    ],
                    "nameserver-policy": { "geosite:cn": "114.114.114.114" },
                    listen: "0.0.0.0:1053",
                },
            },
            stashOpt
        );

        assert.deepEqual(result.script, {
            shortcuts: { quic: "network == 'udp' and dst_port == 443" },
        });
        assert.ok(result.rules?.includes("SCRIPT,quic,REJECT-DROP,no-track"));
        assert.deepEqual(result.dns?.nameserver, ["223.5.5.5", "119.29.29.29"]);
        assert.deepEqual(result.dns?.["proxy-server-nameserver"], ["223.5.5.5", "119.29.29.29"]);
        assert.deepEqual(result.dns?.["nameserver-policy"], {
            "+.in-addr.arpa": "rcode://name_error",
            "+.ip6.arpa": "rcode://name_error",
        });
        assert.equal("listen" in (result.dns ?? {}), false);
        assert.equal("default-nameserver" in (result.dns ?? {}), false);
        assert.equal("enable" in (result.dns ?? {}), false);
        assert.equal("ipv6" in (result.dns ?? {}), false);
        assert.equal("direct-nameserver" in (result.dns ?? {}), false);
        assert.equal("prefer-h3" in (result.dns ?? {}), false);
        assert.equal("sniffer" in result, false);
        assert.equal("tun" in result, false);
        assert.equal("geodata-mode" in result, false);
        assert.equal("geo-auto-update" in result, false);
        assert.equal("geo-update-interval" in result, false);
        assert.equal("geox-url" in result, false);
        assert.equal("mixed-port" in result, false);
        assert.equal(group(result, PROXY_GROUPS.GLOBAL), undefined);
        assert.equal(group(result, "广告拦截"), undefined);
        assert.ok(result.rules?.includes("GEOIP,LAN,DIRECT,no-resolve"));
        assert.ok(result.rules?.includes("RULE-SET,ADBlock,REJECT,pre-matching,no-track"));

        const providers = result["rule-providers"] ?? {};
        const adBlockProvider = providers.ADBlock;
        assert.ok(adBlockProvider);
        assert.equal("type" in adBlockProvider, false);
        assert.equal("path" in adBlockProvider, false);
        assert.equal(adBlockProvider.behavior, "domain");
        assert.equal(adBlockProvider.format, "mrs");
        assert.equal("AdditionalFilter" in providers, false);
        assert.equal("SteamFix" in providers, false);

        assert.deepEqual(result.tiles, [...STASH_TILES]);
        assert.equal(result.tiles?.length, 4);
        assert.deepEqual(
            result.tiles?.map((tile) => tile.name),
            [
                "Connectivity-Baidu",
                "Connectivity-Cloudflare",
                "Connectivity-Google",
                "Connectivity-GitHub",
            ]
        );
        for (const tile of result.tiles ?? []) {
            assert.equal(tile.collapsed, true);
            assert.equal(tile.interval, 600);
            assert.equal(tile.backgroundColor, "#663399");
            assert.ok(tile.icon?.startsWith("https://"));
            assert.ok(tile.url?.startsWith("https://"));
            assert.ok(tile.argument?.includes("url=https://"));
        }

        const scriptProviders: Record<string, StashScriptProvider> =
            result["script-providers"] ?? {};
        assert.deepEqual(scriptProviders, STASH_SCRIPT_PROVIDERS);
        for (const name of [
            "Connectivity-Baidu",
            "Connectivity-Cloudflare",
            "Connectivity-Google",
            "Connectivity-GitHub",
        ] as const) {
            const provider: StashScriptProvider | undefined = scriptProviders[name];
            assert.ok(
                provider?.url?.endsWith(
                    "/suichyan/override-rules@main/stash/tiles/connectivity.js?v=2"
                )
            );
            assert.equal(provider?.interval, 86400);
        }

        const withQuic = run({ quic: "true" }, CONFIG, stashOpt);
        assert.equal(withQuic.script, undefined);
        assert.ok(!withQuic.rules?.includes("SCRIPT,quic,REJECT-DROP,no-track"));
        assert.deepEqual(withQuic.tiles, [...STASH_TILES]);
        assert.deepEqual(withQuic["script-providers"], STASH_SCRIPT_PROVIDERS);

        if (withQuic.tiles?.[0]) {
            withQuic.tiles[0].title = "mutated";
        }
        if (withQuic["script-providers"]?.["Connectivity-Baidu"]) {
            withQuic["script-providers"]["Connectivity-Baidu"].interval = 1;
        }
        assert.equal(STASH_TILES[0].title, "Baidu");
        assert.equal(STASH_SCRIPT_PROVIDERS["Connectivity-Baidu"].interval, 86400);

        // 显式传入 full=true 时强制输出完整配置，不被 Stash UA 略过。
        const withFull = run({ full: "true" }, CONFIG, stashOpt);
        assert.equal(withFull["mixed-port"], 7890);
        assert.equal(withFull["external-controller"], "127.0.0.1:9090");
    });

    it("Stash UA 且 quic=true 时仅为支持 UDP 且未自定义 block-quic 的节点注入 block-quic: false", () => {
        const stashOpt = { userAgent: "Stash/5.1.0" };
        const proxiesConfig: ClashConfig = {
            proxies: [
                { name: "香港01", type: "vless", udp: true },
                { name: "香港02", type: "vless", udp: false },
                { name: "美国01", type: "vmess" },
                { name: "美国02", type: "trojan", udp: true, "block-quic": true },
                { name: "Tailscale出口", type: "tailscale", udp: true },
            ],
        };

        const stashQuicOn = run({ quic: "true" }, proxiesConfig, stashOpt);
        assert.equal(stashQuicOn.proxies?.[0]["block-quic"], false);
        assert.equal(stashQuicOn.proxies?.[1]["block-quic"], undefined);
        assert.equal(stashQuicOn.proxies?.[2]["block-quic"], undefined);
        assert.equal(stashQuicOn.proxies?.[3]["block-quic"], true);
        assert.equal(stashQuicOn.proxies?.[4]["block-quic"], undefined);

        // Stash 默认 quic=false 与非 Stash 客户端均不注入 block-quic
        const stashQuicOff = run({}, proxiesConfig, stashOpt);
        assert.equal(stashQuicOff.proxies?.[0]["block-quic"], undefined);

        const mihomoQuicOn = run({ quic: "true" }, proxiesConfig);
        assert.equal(mihomoQuicOn.proxies?.[0]["block-quic"], undefined);
    });

    it("裸核/CLI UA 未传 full 时自动追加完整内核配置，GUI UA 不触发", () => {
        const coreResult = run({}, CONFIG, { userAgent: "mihomo/1.19.0" });
        assert.equal(coreResult["mixed-port"], 7890);
        assert.equal(coreResult["external-controller"], "127.0.0.1:9090");

        const coreDisabled = run({ full: "false" }, CONFIG, { userAgent: "mihomo/1.19.0" });
        assert.equal(coreDisabled["mixed-port"], undefined);

        const guiResult = run({}, CONFIG, { userAgent: "mihomo.party/v1.5.2" });
        assert.equal(guiResult["mixed-port"], undefined);
    });

    it("打包后的脚本在 VM 沙箱中读取全局 $options 的 Stash UA 并强制覆盖为 smart", () => {
        const bundle = esbuild.buildSync({
            entryPoints: ["src/main.ts"],
            bundle: true,
            write: false,
            platform: "neutral",
            format: "iife",
            target: "ES2025",
            charset: "utf8",
        });
        const code = bundle.outputFiles[0].text;
        const sandbox: Record<string, unknown> = {
            $arguments: { grouptype: "0" },
            $options: { _req: { headers: { "User-Agent": "Stash/5.1.0" } } },
            console,
        };
        vm.createContext(sandbox);
        // 在沙箱中执行本仓库自行构建的打包产物以验证全局 $options 读取，代码来源受控
        // eslint-disable-next-line sonarjs/code-eval
        vm.runInContext(code, sandbox);

        const mainFn = sandbox.main as (config: ClashConfig) => ClashConfig;
        const result = mainFn({
            proxies: [
                { name: "香港01" },
                { name: "香港02" },
                { name: "美国01" },
                { name: "美国02" },
                { name: "新加坡 0.2x 低倍率" },
            ],
        });

        assert.equal(group(result, "香港节点")?.type, "smart");
        assert.equal(group(result, "美国节点")?.type, "smart");
        assert.equal(group(result, PROXY_GROUPS.LOW_COST)?.type, "smart");
        assert.equal(group(result, PROXY_GROUPS.FALLBACK)?.type, "fallback");
        assert.equal(result.script?.shortcuts?.quic, "network == 'udp' and dst_port == 443");
        assert.deepEqual([...(result.dns?.nameserver ?? [])], ["223.5.5.5", "119.29.29.29"]);
        assert.equal("sniffer" in result, false);
        assert.equal(result.tiles?.length, 4);
        assert.equal(result.tiles?.[0]?.name, "Connectivity-Baidu");
        assert.equal(result.tiles?.[0]?.collapsed, true);
        assert.ok(result["script-providers"]?.["Connectivity-Baidu"]?.url);
    });

    it("adblock=0 时 rule-providers 不包含广告规则集", () => {
        const result = run({ adblock: "0" }, CONFIG);
        const providers = result["rule-providers"] ?? {};
        assert.ok(!("ADBlock" in providers));
        assert.ok(!("AdditionalFilter" in providers));
    });

    it("adblock=1 时 ADBlock 指向 adrules.top", () => {
        const result = run({ adblock: "1" }, CONFIG);
        const providers = result["rule-providers"] ?? {};
        assert.equal(providers.ADBlock?.url, "https://adrules.top/adrules-mihomo.mrs");
        assert.equal(providers.ADBlock?.format, "mrs");
        assert.ok("AdditionalFilter" in providers);
    });

    it("adblock=2 时 ADBlock 使用默认的 217heidai 规则集", () => {
        const result = run({ adblock: "2" }, CONFIG);
        const providers = result["rule-providers"] ?? {};
        assert.equal(providers.ADBlock, ruleSets.ADBlock);
        assert.ok("AdditionalFilter" in providers);
    });

    it("adblock=3 时 ADBlock 指向 AWAvenue", () => {
        const result = run({ adblock: "3" }, CONFIG);
        const providers = result["rule-providers"] ?? {};
        assert.match(providers.ADBlock?.url ?? "", /AWAvenue-Ads-Rule/);
        assert.equal(providers.ADBlock?.format, "mrs");
        assert.ok("AdditionalFilter" in providers);
    });
});
