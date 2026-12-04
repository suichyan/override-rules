## Mihomo / Stash / Sub-Store 覆写规则

[![](https://data.jsdelivr.com/v1/package/gh/suichyan/override-rules/badge?style=rounded)](https://www.jsdelivr.com/package/gh/suichyan/override-rules)

本项目基于 [powerfullz/override-rules](https://github.com/powerfullz/override-rules) 二次定制，适用于 **Mihomo（Clash Meta）、Stash 与 Sub-Store**。

- **Stash 自动适配**：经 Sub-Store 拉取且识别到 Stash 时，自动切换 Smart 智能策略组、轻量化 UDP DNS、QUIC 拦截与第三方服务连通性折叠面板，并去掉 Mihomo 专属字段。
- **动态分组与倍率分离**：按实际节点自动建地区组，地区过少时自动展平；自动从地区组排除高倍率（`> 1x`）与低倍率（`0.0~0.5`）节点，并将低倍率单独归组。
- **分流与去广告**：整合 [SukkaW/Surge](https://github.com/SukkaW/Surge)、[217heidai/adblockfilters](https://github.com/217heidai/adblockfilters) 等规则，覆盖 AI、流媒体、游戏、金融、加密货币等场景；用内置 `GEOSITE` 替代外部 GFWList，IP 规则默认带 `no-resolve`。
- **DNS 分流与 GeoData**：Mihomo 下国内走国内 DoH、境外与未知域名走代理 DoT，默认开启 `geodata-mode` 并每 24 小时自动更新数据源。
- **链式代理与 Tailscale**：自动识别自建落地节点和 Mihomo 的 Tailscale 出站。

---

### 使用方法

#### 脚本链接

正式版（jsDelivr，推荐）：

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/convert.min.js
```

正式版（GitHub Raw，不受 jsDelivr 缓存延迟影响）：

```text
https://raw.githubusercontent.com/suichyan/override-rules/refs/heads/dist/convert.min.js
```

预览版（`preview` 分支，随 `main` 分支最新提交自动构建）：

```text
https://raw.githubusercontent.com/suichyan/override-rules/refs/heads/preview/convert.min.js
```

带参数示例（例如在非 Stash 环境下手动启用 Smart 策略组，多参数用 `&` 拼接）：

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/convert.min.js#grouptype=smart
```

> [!NOTE]
> `main` 分支只保留源码、不包含构建产物，请始终从 `dist` 或 `preview` 分支引用。

#### Sub-Store（Stash / Mihomo 通用，推荐）

1. 在 Sub-Store 订阅或组合配置中添加「脚本操作」，粘贴上方脚本链接。
2. 如需修改默认行为，在链接末尾用 `#` 拼接参数（例如 `#grouptype=2&ipv6=true`）。
3. 客户端更新订阅即可；使用 **Stash** 拉取时会自动启用专属适配（见下方折叠说明）。

#### Clash Party / Sparkle

1. 打开左侧「覆写」，粘贴上方脚本链接导入。
2. 打开「订阅管理」→ 目标订阅右上角三个点 →「编辑信息」→ 选中该覆写脚本 → 保存。

> [!TIP]
> - 需要在软件设置中手动关闭 **「控制 DNS 设置」** 和 **「控制域名嗅探」**，避免软件接管覆写里的配置。
> - Clash Party 不支持给本地覆写传参，需要传参请使用内置的 Sub-Store。

<details>
<summary><strong>静态 YAML（Clash Verge 系 / 不支持 JS 的客户端）</strong></summary>

如果客户端无法执行 JS（如旧版 Clash Verge 或直接导入 Stash），可使用预生成的静态 YAML。它们由 CI 用 `fake_proxies.json` 穷举参数生成（共 1024 份，固定使用 `regex` 正则模式），无法像 JS 动态脚本那样按真实节点建组。

文件名格式：

```text
config_gt-{0|1|2|3}_adblock-{0|1|2|3}_ipv6-{0|1}_full-{0|1}_keepalive-{0|1}_fakeip-{0|1}_quic-{0|1}_tun-{0|1}.yaml
```

把脚本链接里的 `convert.min.js` 替换为 `yamls/<文件名>` 即可（支持 `@dist`、`@preview` 或特定版本 `@vX.Y.Z`）：

开启 `full`，其余关闭：

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/yamls/config_gt-0_adblock-0_ipv6-0_full-1_keepalive-0_fakeip-0_quic-0_tun-0.yaml
```

Stash Smart 策略组示例（`gt-3` + `adblock=2` + `fakeip=1`）：

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/yamls/config_gt-3_adblock-2_ipv6-0_full-0_keepalive-0_fakeip-1_quic-0_tun-0.yaml
```

锁定特定历史版本：

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@v2.11.1/yamls/config_gt-0_adblock-0_ipv6-0_full-1_keepalive-0_fakeip-0_quic-0_tun-0.yaml
```

</details>

---

### URL 参数

支持在 JS 覆写链接末尾通过 `#` 传入参数，多参数用 `&` 分隔；布尔参数支持 `true`/`false` 或 `1`/`0`。

| 参数 | 默认值 | 说明 |
| --- | :---: | --- |
| `grouptype` | `1` | 地区与低倍率组类型：`0`=手动选择 `select`，`1`=自动测速 `url-test`，`2`=负载均衡 `load-balance`，`3` 或 `smart`=智能策略组 `smart`（检测到 Stash UA 时始终强制覆盖为 `smart`） |
| `adblock` | `3` | 去广告来源：`0`=关闭并隐藏，`1`=adrules.top，`2`=217heidai，`3`=AWAvenue（Stash 3.1+ 原生支持 `domain` 类型 `.mrs` 规则集） |
| `threshold` | `2` | 地区节点数小于该值时不显示分组；过滤后不足 2 个地区时自动展平 |
| `fakeip` | `true` | DNS 增强模式：`true` 使用 `fake-ip`，`false` 使用 `redir-host`（TUN 无法上网时建议保持开启） |
| `ipv6` | `false` | 启用 IPv6 支持 |
| `quic` | `false` | 允许 QUIC 流量（UDP 443）[^quic] |
| `tun` | `false` | 启用 TUN 模式（`mips` 栈 + `bbr` 拥塞控制，MTU `9000`，含路由排除与 `any:53` DNS 劫持） |
| `full` | 自动 / `false` | 输出完整配置（端口、`metacubexd` 面板、`find-process-mode: off`、`tcp-concurrent: true` 等）。未传参时检测到 `mihomo`、`clash.meta`、`curl`、`wget`、`nikki`、`openclash`、`shellcrash` 等裸核/CLI UA 自动开启；显式传参始终优先 |
| `regex` | `false` | 改用 `include-all` + 正则由内核动态填充节点，而非脚本枚举节点名[^regex] |
| `keepalive` | `false` | 启用 TCP Keep Alive[^fn2] |

> 向后兼容：未指定 `grouptype`（且非 Stash UA）时，旧参数 `loadbalance=true` 等价于 `grouptype=2`，`loadbalance=false` 等价于 `grouptype=1`。

<details>
<summary><strong>地区组展平与空组兜底规则</strong></summary>

- `threshold` 过滤后不足 2 个地区时，不再生成 `XX节点` 地区组和「手动选择」组，`选择代理`、`故障转移` 以及各服务组直接使用非落地节点（存在落地节点时会附带引用「落地节点」组；Tailscale 节点不会进入这些列表）。
- `threshold=1` 且至少 2 个地区达标时，仍按地区分组并保留「手动选择」组。
- 任意代理组候选为空时自动补入 `DIRECT`（启用 `include-all` 的组除外），空订阅或全落地也不会产生空组。

</details>

---

### 进阶与细节说明

<details>
<summary><strong>Stash 自动适配（Smart 策略组、规则优化、轻量化 UDP DNS、连通性面板与字段精简）</strong></summary>

通过 Sub-Store 拉取且 `User-Agent` 为 Stash 时，脚本会参考 [编写高效的配置文件 – Stash 用户文档](https://stash.wiki/faq/effective-stash)、[内置 DNS 服务 – Stash 用户文档](https://stash.wiki/features/dns-server) 与 [规则类型文档](https://stash.wiki/rules/rule-types) 自动应用以下优化：

- **Smart 智能策略组**：各国家/地区组与「低倍率节点」组始终强制输出 `type: smart`（需 **Stash 5.1+**，覆盖显式传入的 `grouptype` / `loadbalance`）；「故障转移」设为 `lazy: true`、`interval: 300` 以节省电量。
- **规则与规则集优化**：内网规则改用 Stash 的 `GEOIP,LAN,DIRECT,no-resolve`；移除「广告拦截」策略组，广告拦截规则直接使用 `REJECT,pre-matching,no-track` 在建连前拒绝并避免连接记录刷屏；原生保留 `.mrs` 去广告规则集，并将极小的 `AdditionalFilter`、`SteamFix` 规则直接内联以减少 `classical` 规则集开销。
- **轻量化 UDP DNS**：参考 Stash 官方高效配置指南，默认 `fake-ip` 模式下使用国内传统 UDP（`223.5.5.5`、`119.29.29.29`）作为 `nameserver` 与 `proxy-server-nameserver`，配合 `fake-ip-filter` 与本地 `nameserver-policy`（`+.in-addr.arpa`、`+.ip6.arpa` 返回 `rcode://name_error`，避免内网/Fake-IP 反向 PTR 查询发往公网 DNS），完全覆盖上游 DNS 并省略 `default-nameserver`、`ipv6`（交由 Stash 按网络自动决定）、`follow-rule` 与其余 Mihomo 专属字段。
- **QUIC 处理**：默认在直连修复规则后插入 `SCRIPT,quic,REJECT-DROP,no-track` 并生成 `script.shortcuts.quic`，既不拦国内直连也不刷日志；显式开启 `quic=true` 时移除该拦截，并为携带 `udp: true` 且未单独配置 `block-quic` 的非 Tailscale 节点补充 `block-quic: false`。
- **第三方服务连通性折叠面板**：仅在检测到 Stash UA 时自动注入 `tiles` 与 `script-providers`（共用 [stash/tiles/connectivity.js](stash/tiles/connectivity.js) 并通过 `argument` 区分探测参数），在首页「第三方服务」折叠面板中以独立品牌卡片展示 **Baidu**（直连基线）、**Cloudflare**、**Google**、**GitHub** 的连通性与延迟分级（纯白透明图标 + 流畅绿 / 正常蓝 / 较慢琥珀 / 异常红背景色，支持点击卡片直达对应站点）；长按节点选择「代理信息」→「第三方服务」时，还可经由该节点实测单节点可用性。
- **贴合 Stash 配置**：剥离 `rule-providers` 中的 `type`/`path`、省略 `GLOBAL` 组，跳过 `sniffer`、`tun`、`geodata-mode`、`geo-auto-update`、`geo-update-interval`、`geox-url` 等仅 Mihomo 使用的配置块（未显式传 `full=true` 时也不输出裸核运行参数）。

</details>

<details>
<summary><strong>DNS 分流与 GeoData</strong></summary>

Mihomo 环境下由脚本完整接管 DNS（不继承上游订阅的 DNS 配置），采用国内外分流以兼顾防泄露与解析速度：

- **国内与直连域名**：`default-nameserver` 使用纯 IP 加密 DoH（`https://223.5.5.5/dns-query`、`https://1.12.12.12/dns-query`）防冷启动明文劫持；`proxy-server-nameserver`、`direct-nameserver` 与 `nameserver-policy` 中的 `geosite:cn,private` 均使用国内 DoH（`https://doh.pub/dns-query`、`https://dns.alidns.com/dns-query`）并开启 `prefer-h3: true` 与 `direct-nameserver-follow-policy: true`，保证国内 CDN 就近调度与节点域名直连解析不死循环。
- **境外与未知域名**：默认 `nameserver` 使用经「选择代理」出站的纯 IP DoT（`tls://1.1.1.1#选择代理`、`tls://8.8.8.8#选择代理`）；默认 `fake-ip` 下常见海外域名由远端节点解析，穿透至 `GEOIP,cn` 的未知域名或 `redir-host` 模式下的海外域名再经代理加密解析。
- **GeoData**：默认启用 `geodata-mode`（[MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat)，每 24 小时自动更新）。

关于 DNS 泄露测试的常见误解，可参考上游作者文章：[关于 DNS 泄露及其相关误解的说明](https://blog.l3zc.com/2026/05/dns-leak-misunderstanding/)。

</details>

<details>
<summary><strong>链式代理（前置机场 + 自建落地）</strong></summary>

在 Sub-Store 添加自建落地节点时，加上 `dialer-proxy: "前置代理"` 即可自动识别，并新增「前置代理」和「落地节点」两个代理组。检测到落地节点后，地区分类只扫描非落地节点；若订阅全为落地节点，「前置代理」组仅保留 `DIRECT`。

<p align="center">
  <img src="img/dialer-group.png" alt="新增的代理组" width="460" />
  <br />
  <sub>自动生成的代理组</sub>
</p>

<p align="center">
  <img src="img/dialer-example.png" alt="如何配置自建节点" width="420" />
  <br />
  <sub>Sub-Store 添加自建落地节点示例</sub>
</p>

</details>

<details>
<summary><strong>Tailscale 出站与 Magic DNS</strong></summary>

检测到订阅中存在 `type: tailscale` 节点时，会自动配置隐藏的「Tailscale」代理组（`hidden: true`）、对应 TUN 路由以及 `100.64.0.0/10`、`fd7a:115c:a1e0::/48`、`ts.net` 分流规则（支持 Magic DNS）。Tailscale 节点不会混入常规选择组或「前置代理」。

```yaml
proxies:
  - name: "Tailscale出口" # 注意节点名称不能为 Tailscale，否则会和代理组重名造成启动出错
    type: tailscale
    auth-key: tskey-auth-xxxxxxxx
    control-url: https://controlplane.tailscale.com
    ephemeral: true
    udp: true
```

</details>

<details>
<summary><strong>特殊代理组说明（静态资源、搜狗输入）</strong></summary>

- **静态资源**：包含常见静态资源 CDN 与对象存储域名（图片、音视频、字体、JS、CSS 等，日常浏览中通常占约 70% 流量且对 IP 纯净度要求低）。检测到「低倍率节点」组时，本组会自动将其置于候选首位方便省流。[^fn1]
- **搜狗输入**：默认放行。介意隐私可手动设置为 `REJECT` 拦截输入上报（`get.sogou.com/q` 等），开启后会影响账号同步、词库更新与问题反馈，语音输入等其他功能正常。

</details>

---

### 自定义与贡献

- 定制默认参数、调整代理组或新增 Rule Providers：[如何自定义专属覆写规则](docs/HOW_TO_CUSTOMISE.md)
- 了解源码架构与模块划分：[架构说明](docs/ARCHITECTURE.md)
- 贡献代码或提交 PR：[贡献指南](docs/HOW_TO_CONTRIBUTE.md)
- AI Agent 协作指南：[AGENTS.md](AGENTS.md)

[^fn1]: 来源：[我有特别的 Surge 配置和使用技巧](https://blog.skk.moe/post/i-have-my-unique-surge-setup/)
[^fn2]: 无特殊需求不要启用，否则会造成[移动设备异常耗电问题](https://github.com/vernesong/OpenClash/issues/2614)。
[^quic]: 默认屏蔽了 QUIC 流量防止节点 UDP 性能不佳影响上网体验，如果确信节点质量良好，建议设置为 `true`。
[^regex]: 默认情况下覆写脚本会直接把节点都筛选好，如果想让内核来筛（比如，你在客户端里额外添加了自建节点，想直接通过正则表达式筛选进入配置文件）那就打开吧。展平模式下同样使用 `include-all`，并通过 `exclude-filter` 排除落地节点与 Tailscale 节点，避免链式代理形成循环，也避免 Tailscale 混入通用选择列表。
