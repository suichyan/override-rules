/**
 * Clash 配置结构相关的类型定义。
 */

import type { ProxyGroup, ProxyNode } from "./proxy";

interface SnifferProtocolConfig {
    ports: number[];
}

export interface SnifferConfig {
    sniff: {
        TLS?: SnifferProtocolConfig;
        HTTP?: SnifferProtocolConfig;
        QUIC?: SnifferProtocolConfig;
    };
    "override-destination": boolean;
    enable: boolean;
    "force-dns-mapping": boolean;
    "skip-domain": string[];
}

export interface TunConfig {
    enable: boolean;
    stack: "mips" | "gvisor" | "system" | "mixed";
    "congestion-controller": "bbr" | "bbr3" | "cubic" | "reno";
    device: string;
    "route-exclude-address": string[];
    "dns-hijack": string[];
    mtu: number;
}

export interface DnsConfig {
    enable?: boolean;
    ipv6?: boolean;
    "prefer-h3"?: boolean;
    "enhanced-mode": "redir-host" | "fake-ip";
    listen?: string;
    "cache-algorithm"?: "lru" | "arc";
    "use-hosts"?: boolean;
    "use-system-hosts"?: boolean;
    "respect-rules"?: boolean;
    "fake-ip-range"?: string;
    "fake-ip-range6"?: string;
    "fake-ip-filter-mode"?: "blacklist" | "whitelist" | "rule";
    "default-nameserver"?: string[];
    nameserver: string[];
    fallback?: string[];
    "proxy-server-nameserver"?: string[];
    "direct-nameserver"?: string[];
    "nameserver-policy"?: Record<string, DnsPolicyValue>;
    "proxy-server-nameserver-policy"?: Record<string, DnsPolicyValue>;
    "direct-nameserver-follow-policy"?: boolean;
    "fallback-filter"?: Record<string, unknown>;
    "fake-ip-filter"?: string[];
}

/** Clash DNS Policy 支持的值类型。 */
type DnsPolicyValue = string | string[];

type RuleProviderType = "http" | "file";
type RuleProviderBehavior = "domain" | "classical" | "ipcidr";
type RuleProviderFormat = "mrs" | "text" | "yaml";

export interface RuleProvider {
    type?: RuleProviderType;
    behavior: RuleProviderBehavior;
    format: RuleProviderFormat;
    interval: number;
    url: string;
    path?: string;
}

export interface GeoxUrl {
    geoip?: string;
    geosite?: string;
    mmdb?: string;
    asn?: string;
}

interface ClashProfile {
    "store-selected"?: boolean;
    "store-fake-ip"?: boolean;
}

interface StashScriptConfig {
    shortcuts?: Record<string, string>;
}

/** Stash 首页 / 折叠面板（Tile）配置项。 */
export interface StashTile {
    name: string;
    interval?: number;
    title?: string;
    content?: string;
    icon?: string;
    backgroundColor?: string;
    url?: string;
    argument?: string;
    collapsed?: boolean;
}

/** Stash 外部脚本源（`script-providers`）配置项。 */
export interface StashScriptProvider {
    url?: string;
    interval?: number;
    path?: string;
    headers?: Record<string, string | string[]>;
    payload?: string;
}

export interface ClashConfig {
    proxies?: ProxyNode[];
    /** Clash 根级 hosts 映射。 */
    hosts?: Record<string, string | string[]>;
    "proxy-groups"?: ProxyGroup[];
    rules?: string[];
    "rule-providers"?: Record<string, RuleProvider>;
    dns?: DnsConfig;
    sniffer?: SnifferConfig;
    tun?: TunConfig;
    script?: StashScriptConfig;
    tiles?: StashTile[];
    "script-providers"?: Record<string, StashScriptProvider>;
    "geodata-mode"?: boolean;
    "geox-url"?: GeoxUrl;
    "mixed-port"?: number;
    "redir-port"?: number;
    "tproxy-port"?: number;
    "routing-mark"?: number;
    "allow-lan"?: boolean;
    "bind-address"?: string;
    ipv6?: boolean;
    mode?: "rule" | "global" | "direct";
    "unified-delay"?: boolean;
    "tcp-concurrent"?: boolean;
    "find-process-mode"?: "off" | "strict" | "always";
    "log-level"?: "info" | "warning" | "error" | "debug" | "silent";
    "geodata-loader"?: "standard" | "memconservative";
    "geo-auto-update"?: boolean;
    "geo-update-interval"?: number;
    "external-controller"?: string;
    "external-ui-url"?: string;
    "external-ui"?: string;
    "disable-keep-alive"?: boolean;
    profile?: ClashProfile;
}
