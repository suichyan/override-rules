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

    it("isStash 模式输出轻量化 UDP DNS 与本地 PTR 拒绝策略（不含 default/enable/ipv6/direct/prefer-h3/respect-rules）", () => {
        const dns = buildDns({ fakeIPEnabled: true, ipv6Enabled: true, isStash: true });
        assert.equal(dns["enhanced-mode"], "fake-ip");
        assert.deepEqual(dns.nameserver, ["223.5.5.5", "119.29.29.29"]);
        assert.deepEqual(dns["proxy-server-nameserver"], ["223.5.5.5", "119.29.29.29"]);
        assert.deepEqual(dns["nameserver-policy"], {
            "+.in-addr.arpa": "rcode://name_error",
            "+.ip6.arpa": "rcode://name_error",
        });
        assert.equal("default-nameserver" in dns, false);
        assert.equal("enable" in dns, false);
        assert.equal("ipv6" in dns, false);
        assert.equal("direct-nameserver" in dns, false);
        assert.equal("direct-nameserver-follow-policy" in dns, false);
        assert.equal("prefer-h3" in dns, false);
        assert.equal("respect-rules" in dns, false);
        assert.ok((dns["fake-ip-filter"] ?? []).length > 0);
        assert.ok(dns["fake-ip-filter"]?.includes("geosite:private"));
    });

    it("redir-host 模式不含 fake-ip-filter", () => {
        const dns = buildDns({ fakeIPEnabled: false, ipv6Enabled: false });
        assert.equal(dns["enhanced-mode"], "redir-host");
        assert.equal(dns["fake-ip-filter"], undefined);
    });

    it("ipv6Enabled=true 时 Mihomo DNS 开启 ipv6", () => {
        const dns = buildDns({ fakeIPEnabled: false, ipv6Enabled: true });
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
