import { PROXY_GROUPS } from "./group-names";

/**
 * DNS 相关的静态默认值。
 */

/**
 * 默认的 fake-ip 过滤域名列表：这些域名不会被 fake-ip 机制代理。
 */
export const FAKE_IP_FILTER: readonly string[] = [
    "geosite:connectivity-check",
    "geosite:private",
    "+.mijia.com",
    "dlg.io.mi.com",
    "localhost.ptlogin2.qq.com",
    "*.icloud.com",
    "*.stun.*.*",
    "*.stun.*.*.*",
    "*.lan",
    "*.localdomain",
    "*.example",
    "*.invalid",
    "*.localhost",
    "*.test",
    "*.local",
    "*.home.arpa",
    "time.*.com",
    "time.*.gov",
    "time.*.edu.cn",
    "time.*.apple.com",
    "time1.*.com",
    "time2.*.com",
    "time3.*.com",
    "time4.*.com",
    "time5.*.com",
    "time6.*.com",
    "time7.*.com",
    "ntp.*.com",
    "ntp1.*.com",
    "ntp2.*.com",
    "ntp3.*.com",
    "ntp4.*.com",
    "ntp5.*.com",
    "ntp6.*.com",
    "ntp7.*.com",
    "*.time.edu.cn",
    "*.ntp.org.cn",
    "+.pool.ntp.org",
    "time1.cloud.tencent.com",
    "stun.*.*",
    "stun.*.*.*",
    "swscan.apple.com",
    "mesu.apple.com",
    "music.163.com",
    "*.music.163.com",
    "*.126.net",
    "musicapi.taihe.com",
    "music.taihe.com",
    "songsearch.kugou.com",
    "trackercdn.kugou.com",
    "*.kuwo.cn",
    "api-jooxtt.sanook.com",
    "api.joox.com",
    "y.qq.com",
    "*.y.qq.com",
    "streamoc.music.tc.qq.com",
    "mobileoc.music.tc.qq.com",
    "isure.stream.qqmusic.qq.com",
    "dl.stream.qqmusic.qq.com",
    "aqqmusic.tc.qq.com",
    "amobile.music.tc.qq.com",
    "*.msftconnecttest.com",
    "*.msftncsi.com",
    "*.xiami.com",
    "*.music.migu.cn",
    "music.migu.cn",
    "+.wotgame.cn",
    "+.wggames.cn",
    "+.wowsgame.cn",
    "+.wargaming.net",
    "*.*.*.srv.nintendo.net",
    "*.*.stun.playstation.net",
    "xbox.*.*.microsoft.com",
    "*.*.xboxlive.com",
    "*.ipv6.microsoft.com",
    "teredo.*.*.*",
    "teredo.*.*",
    "speedtest.cros.wr.pvp.net",
    "+.jjvip8.com",
    "www.douyu.com",
    "activityapi.huya.com",
    "activityapi.huya.com.w.cdngslb.com",
    "www.bilibili.com",
    "api.bilibili.com",
    "a.w.bilicdn1.com",
    "+.apt-agent.com",
];

/** 纯 IP 加密引导 DNS（用于 Mihomo 的 default-nameserver）。 */
export const BOOTSTRAP_NAMESERVERS: readonly string[] = [
    "https://223.5.5.5/dns-query",
    "https://1.12.12.12/dns-query",
];

/** Stash 纯 IP 加密引导 DNS（阿里显式开启 DoH3 `#h3=true`，腾讯 DNSPod 保持 DoH）。 */
export const STASH_BOOTSTRAP_NAMESERVERS: readonly string[] = [
    "https://223.5.5.5/dns-query#h3=true",
    "https://1.12.12.12/dns-query",
];

/** 默认国内 DoH 服务器（用于 Mihomo 国内域名、直连域名与代理节点域名解析）。 */
export const DOMESTIC_DOH_NAMESERVERS: readonly string[] = [
    "https://doh.pub/dns-query",
    "https://dns.alidns.com/dns-query",
];

/** Stash 国内加密 DNS（阿里显式开启 DoH3 `#h3=true`，腾讯 DNSPod 保持 DoH 作为 TCP/H2 异构备份）。 */
export const STASH_DOH_NAMESERVERS: readonly string[] = [
    "https://dns.alidns.com/dns-query#h3=true",
    "https://doh.pub/dns-query",
];

/**
 * Mihomo 默认境外加密 DNS（DoT，经代理组出站）：
 * - 使用纯 IP 避免经 default-nameserver 产生冷启动域名泄露；
 * - 使用 DoT（TCP 853）避免全局 prefer-h3: true 在代理节点上触发 UDP/QUIC 回退延迟；
 * - 显式指定出站代理组，无需开启 respect-rules，避免国内 DoH 撞上 QUIC 拦截规则。
 */
export const MIHOMO_PROXY_NAMESERVERS: readonly string[] = [
    `tls://1.1.1.1#${PROXY_GROUPS.SELECT}`,
    `tls://8.8.8.8#${PROXY_GROUPS.SELECT}`,
];
