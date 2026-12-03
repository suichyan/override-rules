/**
 * DNS 配置构建：完全由脚本生成核心 DNS 设置，不继承上游订阅的 DNS 配置。
 */

import {
    BOOTSTRAP_NAMESERVERS,
    DOMESTIC_DOH_NAMESERVERS,
    FAKE_IP_FILTER,
    MIHOMO_PROXY_NAMESERVERS,
    STASH_NAMESERVER_POLICY,
    STASH_NAMESERVERS,
} from "../catalog/dns";
import type { DnsConfig } from "../types/clash";

/** 构建 DNS 配置的输入参数。 */
export interface BuildDnsInput {
    fakeIPEnabled: boolean;
    ipv6Enabled: boolean;
    /** 是否为 Stash 客户端生成轻量化 UDP DNS 配置。 */
    isStash?: boolean;
}

/**
 * 根据 fakeIP、IPv6 与客户端类型生成最终 DNS 配置。
 * @param input - 详见 `BuildDnsInput`
 */
export function buildDns({
    fakeIPEnabled,
    ipv6Enabled,
    isStash = false,
}: BuildDnsInput): DnsConfig {
    const mode: DnsConfig["enhanced-mode"] = fakeIPEnabled ? "fake-ip" : "redir-host";

    if (isStash) {
        return {
            "enhanced-mode": mode,
            nameserver: [...STASH_NAMESERVERS],
            "proxy-server-nameserver": [...STASH_NAMESERVERS],
            "nameserver-policy": { ...STASH_NAMESERVER_POLICY },
            ...(mode === "fake-ip" && { "fake-ip-filter": [...FAKE_IP_FILTER] }),
        };
    }

    return {
        enable: true,
        ipv6: ipv6Enabled,
        "prefer-h3": true,
        "enhanced-mode": mode,
        "respect-rules": false,
        "default-nameserver": [...BOOTSTRAP_NAMESERVERS],
        nameserver: [...MIHOMO_PROXY_NAMESERVERS],
        "proxy-server-nameserver": [...DOMESTIC_DOH_NAMESERVERS],
        "direct-nameserver": [...DOMESTIC_DOH_NAMESERVERS],
        "direct-nameserver-follow-policy": true,
        "nameserver-policy": {
            "geosite:cn,private": [...DOMESTIC_DOH_NAMESERVERS],
        },
        ...(mode === "fake-ip" && { "fake-ip-filter": [...FAKE_IP_FILTER] }),
    };
}
