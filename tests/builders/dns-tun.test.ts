import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildDns } from "../../src/builders/dns";
import { buildTunConfig } from "../../src/builders/tun";

describe("buildDns", () => {
    it("fake-ip 模式包含无重复项的 fake-ip-filter，且按国内外分流防 DNS 泄露", () => {
        const dns = buildDns({ fakeIPEnabled: true, ipv6Enabled: false });
        const filter = dns["fake-ip-filter"] ?? [];
        assert.equal(dns["enhanced-mode"], "fake-ip");
        assert.ok(Array.isArray(dns["fake-ip-filter"]));
        assert.ok(filter.length > 0);
        assert.equal(new Set(filter).size, filter.length);
        assert.ok(filter.includes("geosite:private"));
        assert.equal(dns["prefer-h3"], true);
        assert.equal(dns["respect-rules"], false);
        assert.deepEqual(dns["default-nameserver"], [
            "https://223.5.5.5/dns-query",
            "https://1.12.12.12/dns-query",
        ]);
        assert.deepEqual(dns.nameserver, ["tls://1.1.1.1#选择代理", "tls://8.8.8.8#选择代理"]);
        assert.deepEqual(dns["proxy-server-nameserver"], [
            "https://doh.pub/dns-query",
            "https://dns.alidns.com/dns-query",
        ]);
        assert.deepEqual(dns["direct-nameserver"], [
            "https://doh.pub/dns-query",
            "https://dns.alidns.com/dns-query",
        ]);
        assert.equal(dns["direct-nameserver-follow-policy"], true);
        assert.deepEqual(dns["nameserver-policy"], {
            "geosite:cn,private": ["https://doh.pub/dns-query", "https://dns.alidns.com/dns-query"],
        });
    });

    it("isStash 模式输出精简加密 DNS（阿里启用 DoH3，不含 enable/ipv6/direct/policy/prefer-h3/respect-rules）", () => {
        const dns = buildDns({ fakeIPEnabled: true, ipv6Enabled: true, isStash: true });
        assert.equal(dns["enhanced-mode"], "fake-ip");
        assert.deepEqual(dns["default-nameserver"], [
            "https://223.5.5.5/dns-query#h3=true",
            "https://1.12.12.12/dns-query",
        ]);
        assert.deepEqual(dns.nameserver, [
            "https://dns.alidns.com/dns-query#h3=true",
            "https://doh.pub/dns-query",
        ]);
        assert.deepEqual(dns["proxy-server-nameserver"], [
            "https://dns.alidns.com/dns-query#h3=true",
            "https://doh.pub/dns-query",
        ]);
        assert.equal("enable" in dns, false);
        assert.equal("ipv6" in dns, false);
        assert.equal("direct-nameserver" in dns, false);
        assert.equal("direct-nameserver-follow-policy" in dns, false);
        assert.equal("nameserver-policy" in dns, false);
        assert.equal("prefer-h3" in dns, false);
        assert.equal("respect-rules" in dns, false);
        assert.ok((dns["fake-ip-filter"] ?? []).length > 0);
        assert.ok(dns["fake-ip-filter"]?.includes("geosite:private"));
    });

    it("isStash 模式继承上游 proxy-server-nameserver-policy 时同时具备 proxy-server-nameserver", () => {
        const dns = buildDns({
            fakeIPEnabled: true,
            ipv6Enabled: false,
            isStash: true,
            upstreamDns: {
                "enhanced-mode": "fake-ip",
                nameserver: [],
                "proxy-server-nameserver-policy": {
                    "*.provider-a.com": "https://1.1.1.1/dns-query",
                },
            },
        });
        assert.deepEqual(dns["proxy-server-nameserver"], [
            "https://dns.alidns.com/dns-query#h3=true",
            "https://doh.pub/dns-query",
        ]);
        assert.deepEqual(dns["proxy-server-nameserver-policy"], {
            "*.provider-a.com": "https://1.1.1.1/dns-query",
        });
    });

    it("redir-host 模式不含 fake-ip-filter", () => {
        const dns = buildDns({ fakeIPEnabled: false, ipv6Enabled: false });
        assert.equal(dns["enhanced-mode"], "redir-host");
        assert.equal(dns["fake-ip-filter"], undefined);
    });

    it("继承上游 nameserver-policy 与 fake-ip-filter，保留默认国内分流策略", () => {
        const dns = buildDns({
            fakeIPEnabled: true,
            ipv6Enabled: false,
            upstreamDns: {
                enable: true,
                ipv6: false,
                "prefer-h3": true,
                "enhanced-mode": "fake-ip",
                nameserver: [],
                fallback: [],
                "nameserver-policy": { "geosite:cn": ["223.5.5.5"] },
                "fake-ip-filter": ["+.example.org"],
            },
        });
        assert.deepEqual(dns["nameserver-policy"], {
            "geosite:cn,private": ["https://doh.pub/dns-query", "https://dns.alidns.com/dns-query"],
            "geosite:cn": ["223.5.5.5"],
        });
        assert.ok(dns["fake-ip-filter"]?.includes("+.example.org"));
    });

    it("继承上游 proxy-server-nameserver 并去重", () => {
        const dns = buildDns({
            fakeIPEnabled: false,
            ipv6Enabled: false,
            upstreamDns: {
                enable: true,
                ipv6: false,
                "prefer-h3": true,
                "enhanced-mode": "redir-host",
                nameserver: [],
                fallback: [],
                "proxy-server-nameserver": [
                    "223.5.5.5",
                    "223.5.5.5",
                    "https://dns.example/dns-query",
                ],
            },
        });

        assert.deepEqual(dns["proxy-server-nameserver"], [
            "https://doh.pub/dns-query",
            "https://dns.alidns.com/dns-query",
            "223.5.5.5",
            "https://dns.example/dns-query",
        ]);
    });

    it("继承上游 listen，保证本地 proxy-server-nameserver 可用", () => {
        const dns = buildDns({
            fakeIPEnabled: false,
            ipv6Enabled: false,
            upstreamDns: {
                enable: true,
                ipv6: false,
                "prefer-h3": true,
                "enhanced-mode": "redir-host",
                listen: "0.0.0.0:1053",
                nameserver: [],
                fallback: [],
                "proxy-server-nameserver": ["127.0.0.1:1053"],
            },
        });

        assert.equal(dns.listen, "0.0.0.0:1053");
    });

    it("忽略格式错误或为空的上游 listen", () => {
        const dns = buildDns({
            fakeIPEnabled: false,
            ipv6Enabled: false,
            upstreamDns: {
                enable: true,
                ipv6: false,
                "prefer-h3": true,
                "enhanced-mode": "redir-host",
                listen: "",
                nameserver: [],
                fallback: [],
            },
        });

        assert.equal(dns.listen, undefined);
    });

    it("脚本控制字段优先级高于上游", () => {
        const dns = buildDns({
            fakeIPEnabled: false,
            ipv6Enabled: true,
            upstreamDns: {
                enable: true,
                ipv6: false,
                "prefer-h3": true,
                "enhanced-mode": "fake-ip",
                nameserver: [],
                fallback: [],
            },
        });
        assert.equal(dns["enhanced-mode"], "redir-host");
        assert.equal(dns.ipv6, true);
    });
});

describe("buildTunConfig", () => {
    it("无 Tailscale 时排除 Tailscale 地址段", () => {
        const tun = buildTunConfig(true, false);
        assert.deepEqual(tun["route-exclude-address"], [
            "100.64.0.0/10",
            "fd7a:115c:a1e0::/48",
            "192.168.0.0/16",
        ]);
    });

    it("有 Tailscale 时不排除 Tailscale 地址段", () => {
        const tun = buildTunConfig(true, true);
        assert.deepEqual(tun["route-exclude-address"], ["192.168.0.0/16"]);
    });

    it("保留设备名与 MTU", () => {
        const tun = buildTunConfig(false, false);
        assert.equal(tun.device, "mihomo");
        assert.equal(tun.mtu, 9000);
        assert.equal(tun.enable, false);
    });
});
