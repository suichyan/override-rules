## Mihomo / Stash / Sub-Store 覆写规则

![](img/cover.png)

[![](https://data.jsdelivr.com/v1/package/gh/suichyan/override-rules/badge?style=rounded)](https://www.jsdelivr.com/package/gh/suichyan/override-rules)

本项目基于 [powerfullz/override-rules](https://github.com/powerfullz/override-rules) 二次定制，面向 **Mihomo（Clash Meta）、Stash 与 Sub-Store** 提供高效、灵活的订阅转换与覆写规则。核心特色如下：

* **Stash 原生 Smart 策略组与性能适配**：通过 Sub-Store 拉取订阅时，检测到 `User-Agent` 为 Stash 会自动将各国家/地区组与「低倍率节点」组强制切换为 Stash 5.1+ 独有的 [Smart 智能策略组](https://stash.wiki/proxy-protocols/smart-group)（`type: smart`），并依据 [编写高效的配置文件 – Stash 用户文档](https://stash.wiki/faq/effective-stash) 自动切换轻量化 UDP DNS、`SCRIPT,quic,REJECT-DROP,no-track` QUIC 拦截及精简 Mihomo 专属顶层字段；也支持通过 `#grouptype=3` 或 `#grouptype=smart` 手动指定 `smart` 组。
* **精细化分流规则**：集成 [SukkaW/Surge](https://github.com/SukkaW/Surge) 与 [217heidai/adblockfilters](https://github.com/217heidai/adblockfilters) 等优质规则，并针对 AI 服务、Truth Social、E-Hentai、TikTok、加密货币、金融、流媒体与游戏等场景提供专用分流规则；尾部采用内置 `GEOSITE,cn` 与 `GEOSITE,geolocation-!cn` 替代外部 `GFWList`，降低内存占用并减少不必要的本地 DNS 解析。
- **GeoData 自动更新**：默认启用 `geodata-mode`，采用 [MetaCubeX/meta-rules-dat](https://github.com/MetaCubeX/meta-rules-dat) 的 GeoIP/GeoSite/MMDB/ASN 数据源，并配置每 24 小时自动更新（`geo-auto-update`）。
- **IP 规则防泄露与提速**：IP 类规则默认添加 `no-resolve`，有效减少本地 DNS 解析，提升响应速度与隐私保护。
- **动态节点分类与倍率隔离**：自动识别节点国家/地区并仅生成实际达标的分组；自动从地区组中排除高倍率（`> 1x` / `高倍率`）与低倍率（`0.0~0.5` / `低倍率` / `省流` / `实验性`）节点，并将低倍率节点单独归入「低倍率节点」组。

### 使用方法

**Stash（通过 Sub-Store）**

Stash 本身不直接运行 Clash 风格的本地 JS 覆写脚本，推荐配合 **Sub-Store** 的脚本操作使用：

1. 在 Sub-Store 订阅或组合配置中添加「脚本操作」，填入动态覆写脚本链接：
   ```text
   https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/convert.min.js
   ```
2. 使用 Stash 客户端从 Sub-Store 更新订阅时，脚本会自动读取请求头中的 `User-Agent`：只要识别为 Stash，便会自动启用一整套 Stash 专属优化：
   - **Smart 智能策略组**：各国家/地区代理组与「低倍率节点」组**始终强制输出为 `type: smart`**（覆盖任何显式传入的 `grouptype` 或 `loadbalance` 参数），「自动选择」与「故障转移」组启用 `lazy: true` 与 `interval: 300` 以节省电量。
   - **移动端轻量化 DNS**：仅输出 `enhanced-mode`、`nameserver`（国内传统 UDP DNS `223.5.5.5`、`119.29.29.29`）和 `fake-ip-filter`，省略 Stash 自动处理的 `ipv6`、`enable` 以及无需使用的 `default-nameserver`、`proxy-server-nameserver`、`prefer-h3`、`respect-rules`。
   - **QUIC 拦截与放行优化**：未开启 `quic=true` 时，在直连修复规则之后插入 `SCRIPT,quic,REJECT-DROP,no-track` 并自动生成 `script.shortcuts.quic`，既不影响国内直连，也能避免连接风暴与请求日志刷屏；显式开启 `quic=true` 时除移除该拦截规则外，还会自动为携带 `udp: true` 且未单独配置 `block-quic` 的非 Tailscale 节点补充 `block-quic: false`（覆盖 Stash 节点层默认阻止 QUIC 出站的行为，同时尊重上游节点自定义配置）。
   - **贴合 Stash 配置样例**：剥离 `rule-providers` 中的 Mihomo 字段 `type`/`path`、省略 `GLOBAL` 策略组，并跳过 `sniffer`、`tun`、`geodata-mode`、`geo-auto-update`、`geo-update-interval`、`geox-url` 等仅 Mihomo 使用的配置块（未显式传 `full=true` 时也不输出裸核运行参数）。
3. 若不使用动态脚本，也可直接选用静态生成的 `gt-3` 系列 YAML 配置（见下文「关于自动生成的 YAML 格式覆写」）。

> [!NOTE]
> **Stash 兼容性说明（参考 [Stash 用户文档](https://stash.wiki/)）：**
> - 本脚本输出的 `type: smart` 智能策略组需要 **Stash 5.1 及以上版本**；`smart` 组通过真实流量进行实时动态调优、按站点独立优化、按网络环境隔离与轻量按需探测，仅包含节点来源字段，不依赖 `url`/`interval`/`tolerance`。
> - 规则与策略组中使用的 `GEOSITE`、`GEOIP`、`SCRIPT`（`shortcuts`）、`REJECT-DROP`、`no-track`、`rule-providers`（`yaml`/`text` 格式）、`include-all`/`filter`/`exclude-filter`/`hidden` 以及 DNS 的 `fake-ip` / `proxy-server-nameserver` 等特性均受 Stash 原生支持。
> - 非 Stash UA（或直接使用静态 YAML `gt-3` 配置）时输出中仍保留 `geodata-mode`、`geox-url`、`tun` 等 Mihomo 字段，在 Stash 中导入时会被自动忽略，不影响正常使用。

**Clash Party / Sparkle**

> [!TIP]
> Clash Party 不支持给脚本传入参数，如果需要传入参数，请使用集成的 Sub-Store。

1. 推荐直接使用 JS 动态覆写：`https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/convert.min.js`
2. 打开 Clash Party → 左侧「覆写」→ 粘贴上述链接导入。
3. 打开「订阅管理」→ 目标订阅右上角三个点 → 「编辑信息」→ 选择该覆写脚本 → 保存。

需要注意，Clash Party 在默认设置下还会接管 DNS 和 SNI（域名嗅探），需要手动在设置中关闭「控制 DNS 设置」和「控制域名嗅探」两个选项。

**Clash Verge 系（Clash Verge Rev、Clash Nyanpasu 等）**

直接复制需要的 YAML 格式覆写粘贴到覆写规则部分（无法自动更新）。

**Sub-Store 参数说明**

JavaScript 格式覆写支持在脚本链接末尾加入 `#` 以传入参数，传入多个参数时用 `&` 分隔，例如 `#grouptype=2&ipv6=true`。

目前支持的参数：

* `grouptype`：地区与低倍率代理组类型（`0`=手动选择 `select`，`1`=自动测速 `url-test`，`2`=负载均衡 `load-balance`，`3` 或 `smart`=智能策略组 `smart`，默认 `1`）。**注意：通过 Sub-Store 检测到 Stash UA 时，会始终强制覆盖为 `smart`（`3`）**
* `ipv6`：启用 IPv6 支持（默认 `false`）
* `full`：生成完整配置（包含端口、外部控制与 `metacubexd` 面板、`find-process-mode: off`、`tcp-concurrent: true` 等参数，适合纯内核启动）。未显式传参时，通过 Sub-Store 检测到 Mihomo 裸核或 CLI/路由插件 UA（`mihomo`、`clash.meta`、`curl`、`wget`、`nikki`、`openclash`、`shellcrash` 等，排除已知 GUI 客户端）会自动开启，其余默认 `false`；显式传入 `full=true`/`full=false` 时始终优先生效（不被 Stash 等 UA 略过）
* `keepalive`：启用 TCP Keep Alive（默认 `false`）[^fn2]
* `fakeip`：DNS 增强模式使用 `fake-ip` 而不是 `redir-host`（开启后可能有助于解决 TUN 模式无法上网的问题；未传参时默认 `true`，显式传 `false` 时使用 `redir-host`）
* `quic`：允许 QUIC 流量（UDP 443，默认 `false`）[^quic]
* `regex`：各国家/地区代理组与分组模式下的「手动选择」组改用 `include-all` 模式，由内核在运行时动态填充节点（地区组再附加正则 `filter`）；展平模式下的各服务组也直接使用同一套展平节点候选（`regex=true` 时为 `include-all`，并通过 `exclude-filter` 排除落地节点与 Tailscale 节点），而非在脚本执行时枚举节点名称（默认 `false`）[^regex]
* `tun`：启用 TUN 模式（`mips` 栈 + `bbr` 拥塞控制，MTU `9000`，自动配置路由排除地址与 `any:53` DNS 劫持，默认 `false`）
* `threshold`：国家/地区节点数量小于该值时不显示分组（默认 `2`）；过滤后不足 2 个地区时自动展平，不再生成地区组
* `adblock`：去广告规则来源（`0`=关闭并隐藏广告拦截组，`1`=adrules.top，`2`=217heidai，`3`=AWAvenue，默认 `3`；Stash UA 检测到 `.mrs` 源时自动回退为 YAML 版 `217heidai` 规则集以保证原生兼容）

> **向后兼容**：旧的 `loadbalance` 参数仍然可用。当未检测到 Stash UA 且 `grouptype` 未指定时，`loadbalance=true` 等价于 `grouptype=2`，`loadbalance=false` 等价于 `grouptype=1`。

> **地区组展平**：`threshold` 过滤后不足 2 个地区时，`选择代理`、`自动选择`、`故障转移` 会直接使用非落地节点（存在落地节点时还会引用「落地节点」组），不会生成 `XX节点` 地区组，也不会生成与 `选择代理` 高度重合的「手动选择」组；各服务组也不再引用 `选择代理`，而是直接使用同一份展平节点来源。Tailscale 节点不会进入这些展平候选。`threshold=1` 且至少 2 个地区达标时仍按地区分组，并保留「手动选择」组。当某个代理组的候选列表为空时，构造层会自动补入 `DIRECT`（启用 `include-all` 的组除外），因此空订阅或全落地也不会产生空组。

[^quic]: 默认屏蔽了 QUIC 流量防止节点 UDP 性能不佳影响上网体验，如果确信节点质量良好，建议设置为 `true`。
[^regex]: 默认情况下覆写脚本会直接把节点都筛选好，如果想让内核来筛（比如，你在客户端里额外添加了自建节点，想直接通过正则表达式筛选进入配置文件）那就打开吧。展平模式下同样使用 `include-all`，并通过 `exclude-filter` 排除落地节点与 Tailscale 节点，避免链式代理形成循环，也避免 Tailscale 混入通用选择列表。

说明：布尔参数支持字符串 `true`/`false` 或 `1`/`0`。注：预生成的 YAML 格式覆写（`yamls/` 目录）固定使用正则模式，不受 `regex` 参数影响。

[^fn2]: 无特殊需求不要启用，否则会造成[移动设备异常耗电问题](https://github.com/vernesong/OpenClash/issues/2614)。

#### JS 覆写使用示例

想要国家/地区代理组自动选择延迟最低的节点，使用 `grouptype=1` 参数，在 Sub-Store「脚本操作」处填入脚本链接：

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/convert.min.js#grouptype=1
```

如果需要在非 Stash UA 环境（如调试或支持 `smart` 组的内核）下手动启用 Smart 策略组，可使用：

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/convert.min.js#grouptype=smart
```

如果不想受 jsDelivr 缓存延迟影响，可直接拉取 `dist` 分支（正式版，由发布流程触发构建）的 GitHub Raw 链接：

```text
https://raw.githubusercontent.com/suichyan/override-rules/refs/heads/dist/convert.min.js
```

如果想第一时间体验最新提交的预览构建，可使用 `preview` 分支（每次推送 `src/` 或 `scripts/` 改动到 `main` 时由 GitHub Actions 自动构建）的 GitHub Raw 链接：

```text
https://raw.githubusercontent.com/suichyan/override-rules/refs/heads/preview/convert.min.js
```

### 关于 DNS 配置与继承的说明

脚本在 Mihomo 环境下采用**国内外 DNS 分流防泄露**策略，在避免 DNS 泄露的同时兼顾无额外代理延迟：

- **国内与直连域名零代理延迟**：`proxy-server-nameserver`、`direct-nameserver` 以及 `nameserver-policy` 中的 `geosite:cn,private` 均使用国内 DoH（`https://doh.pub/dns-query`、`https://dns.alidns.com/dns-query`）并开启 `prefer-h3: true`，保证国内网站 CDN 就近调度、代理节点域名直连解析无死循环。
- **境外与未知域名防泄露**：默认 `nameserver` 使用经「选择代理」出站的纯 IP 加密 DoT（`tls://1.1.1.1#选择代理`、`tls://8.8.8.8#选择代理`），不经过 `default-nameserver` 解析且纯走 TCP 避免代理节点 UDP/QUIC 回退延迟；在默认 `fake-ip` 模式下常见海外域名直接由远端节点解析（0 额外本地解析延迟），穿透至 `GEOIP,cn` 的未知域名或 `redir-host` 模式下的海外域名则经代理加密解析，消除 DNS 泄露与污染。
- **Stash 轻量化适配**：在 Sub-Store 检测到 Stash UA 时，自动切换为国内传统 UDP DNS（`223.5.5.5`、`119.29.29.29`）以降低移动端资源开销与延迟。
- **上游字段继承**：在 `fakeip` 模式下内置常用国内服务与局域网过滤列表，并自动从上游订阅继承 `nameserver-policy`、`proxy-server-nameserver-policy`、`proxy-server-nameserver`、`fake-ip-filter` 与 `listen` 字段。

关于 DNS 泄露测试的常见误解，也可参考上游作者文章：[「关于 DNS 泄露及其相关误解的说明」](https://blog.l3zc.com/2026/05/dns-leak-misunderstanding/)。

### 关于部分特殊代理组的说明

**静态资源**：包含所有常见静态资源 CDN 域名、对象存储域名。大部分网站的静态资源（如图片、视频、音频、字体、JS、CSS）都有独立域名、不设置风控措施、不设置鉴权，这些静态资源可以使用 IP 不一定干净（例如 IDC 类 IP）、但是带宽更大、延时更低、而且有和大部分主流 CDN（如 Cloudflare、Akamai、Fastly、EdgeCast）在 IXP 有互联的网络出口。一般就实践经验来看，在正常上网中这部分域名产生的流量占据约 70% 左右。如果你在使用商业性质的远端策略服务提供商、且该服务上提供了低倍率节点，你可以将这部分域名分流至低倍率节点以节省流量。检测到「低倍率节点」组时，本组会自动将其置于候选首位，其余候选保持正常顺序。[^fn1]

[^fn1]: 来源：[我有特别的 Surge 配置和使用技巧](https://blog.skk.moe/post/i-have-my-unique-surge-setup/)

**搜狗输入**：默认放行，作用是避免搜狗输入法将你输入的每一个字符自动收集并通过 `get.sogou.com/q` 等域名回传。隐私担忧者可以将其设置为 `REJECT`，开启后会影响搜狗输入法账号同步、词库更新、问题反馈，但语音输入等其他功能可以正常使用。

~~**Play 商店修复**：~~ 修复国行设备因使用 `services.googleapis.cn` 域名导致的 Google Play 下载应用时的「等待中…」问题，已经是默认行为。

~~**Steam 修复**：~~ 用于让 Steam 客户端调用国内 CDN 及 P2P 网络下载，节省大量流量，已经是默认行为。

### 关于链式代理的说明

对于使用机场线路配合自行购买的落地机进行链式代理的情况，在 Sub-Store 添加自建节点时，加入 `dialer-proxy: "前置代理"` 脚本即可自动识别，并新增「前置代理」和「落地节点」两个代理组。检测到落地节点后，地区分类只扫描非落地节点；若订阅全部由落地节点组成，「前置代理」组仅保留 `DIRECT`。

![新增的代理组](img/dialer-group.png) ![如何配置自建节点](img/dialer-example.png)

### 关于 Tailscale 的说明

Mihomo 内核在近期的更新中支持了 Tailscale 出站，本覆写规则也同步支持：当检测到订阅中存在 `tailscale` 类型的节点时，会自动配置相关的代理组、TUN 配置和分流规则，开箱即用，支持 Magic DNS，以下是 Tailscale 节点配置的示例：

「Tailscale」代理组默认带有 `hidden: true`，不会显示在客户端的代理组列表中；Tailscale 节点也不会进入「手动选择」、展平模式下的 `选择代理` / `自动选择` / `故障转移` / 各服务组，以及「前置代理」等常规候选列表，仅通过 `100.64.0.0/10`、`fd7a:115c:a1e0::/48` 和 `ts.net` 的定向分流规则使用。

```yaml
proxies:
  - name: "Tailscale出口"   # 注意节点名称不能为 Tailscale，否则会和代理组重名造成启动出错
    type: tailscale
    auth-key: tskey-auth-xxxxxxxx
    control-url: https://controlplane.tailscale.com
    ephemeral: true
    udp: true
```

### 关于自动生成的 YAML 格式覆写

除了直接引用动态构建的 JS 覆写脚本外，你也可以使用预先生成好的静态 YAML 覆写文件。这适用于某些不支持执行 JS 的客户端（例如旧版的 Clash Verge 或直接导入 Stash 的场景）。

> [!NOTE]
> 为了保持代码仓库的纯净，`main` 主分支不跟踪也不包含构建产物（如 `convert.js`、`convert.min.js` 和 `yamls/`），因此**不能直接引用 `main` 分支的产物链接**。
> - **正式版产物（`dist` 分支 / `vX.Y.Z` Tag）**：通过 `npm version patch|minor|major` 推送 `src-vX.Y.Z` Tag 手动发布后，由 GitHub Actions 的 `Release Artifacts` 工作流自动构建并推送到 `dist` 分支、创建 `vX.Y.Z` Tag 及 GitHub Release。
> - **预览版产物（`preview` 分支）**：每次向 `main` 分支推送 `src/` 或 `scripts/` 改动时，由 GitHub Actions 的 `Deploy Preview` 工作流自动构建并推送到 `preview` 分支。

获取 YAML 覆写文件的链接格式如下：

- **最新正式版（`dist` 分支）**：`@dist/yamls/*.yaml`（不带分支名时 jsDelivr 也会解析至最新 `vX.Y.Z` Tag；GitHub Raw 使用 `refs/heads/dist/yamls/*.yaml`）
- **最新预览版（`preview` 分支）**：`@preview/yamls/*.yaml`（GitHub Raw 使用 `refs/heads/preview/yamls/*.yaml`）
- **特定历史版本**：`@vX.Y.Z/yamls/*.yaml`

文件命名规则依据支持的开关参数穷举，共计 1024 个组合，格式如下：

```text
config_gt-{0|1|2|3}_adblock-{0|1|2|3}_ipv6-{0|1}_full-{0|1}_keepalive-{0|1}_fakeip-{0|1}_quic-{0|1}_tun-{0|1}.yaml
```

**获取示例（开启 full，其余关闭）：**

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/yamls/config_gt-0_adblock-0_ipv6-0_full-1_keepalive-0_fakeip-0_quic-0_tun-0.yaml
```

**Stash Smart 策略组示例（`gt-3` + `adblock=2` + `fakeip=1`）：**

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@dist/yamls/config_gt-3_adblock-2_ipv6-0_full-0_keepalive-0_fakeip-1_quic-0_tun-0.yaml
```

**固定版本获取示例：**

```text
https://cdn.jsdelivr.net/gh/suichyan/override-rules@v2.11.1/yamls/config_gt-0_adblock-0_ipv6-0_full-1_keepalive-0_fakeip-0_quic-0_tun-0.yaml
```

_注：CI 仅套用了一份虚拟的 `fake_proxies.json` 来模拟生成 YAML，因此它无法像 JS 动态脚本那样根据你的实际节点智能生成专属分组策略，只能保守地包含常用的国家/地区。为了最高效的分流体验，仍强烈推荐使用 JS 覆写。_

### 如何自定义与贡献

**如果你想基于本项目深度定制自己专属的覆写规则：**

请阅读 [如何自定义专属覆写规则](docs/HOW_TO_CUSTOMISE.md)。里面详细介绍了如何修改默认参数、调整代理组及增添自定义的 Rule Providers。

**如果你想为本项目贡献代码或新增特性：**

请阅读 [贡献指南](docs/HOW_TO_CONTRIBUTE.md)。里面包含关于代码规范、开发流与提交 PR 的要求。

**如果你是 AI AGENT：**

请阅读 [`./AGENTS.md`](./AGENTS.md)。
