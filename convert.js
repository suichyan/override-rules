/*!
suichyan 的 Mihomo/Stash/Substore 订阅转换脚本（基于 powerfullz/override-rules）
https://github.com/suichyan/override-rules

支持的传入参数：
- grouptype: 地区与低倍率代理组类型（0=select 手动选择, 1=url-test 自动测速, 2=load-balance 负载均衡, 3/smart=smart 智能策略组，默认 1）
  - 当通过 Sub-Store 拉取且检测到 User-Agent 为 Stash 时，始终强制覆盖为 smart（3）
  - 向后兼容：若未传 grouptype 但传了 loadbalance，则 loadbalance=true 映射为 grouptype=2，loadbalance=false 映射为 grouptype=1
- landing: 自动检测带 `dialer-proxy` 字段的节点，无需用户传参
- ipv6: 启用 IPv6 支持（默认 false）
- tun: 启用 TUN 模式（默认 false）
- full: 输出完整配置（适合纯内核启动；未传参时检测到 mihomo/clash.meta/curl/wget/nikki 等裸核或 CLI UA 自动开启，否则默认 false；显式传参始终优先，不被 UA 略过）
- keepalive: 启用 tcp-keep-alive（默认 false）
- fakeip: DNS 使用 FakeIP 模式（默认 true；传 false 时为 RedirHost）
- quic: 允许 QUIC 流量（UDP 443，默认 false）
- threshold: 地区节点数量小于该值时不显示分组（默认 2）
- regex: 使用正则过滤模式（include-all + filter）写入各地区代理组，而非直接枚举节点名称（默认 false）
- adblock: 去广告规则（0=关闭，1=adrules.top，2=217heidai，3=AWAvenue，默认 3）

源码位于 `src/`，入口为 `src/main.ts`。
*/
"use strict";
(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __esm = (fn, res, err) => function __init() {
    if (err) throw err[0];
    try {
      return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
    } catch (e) {
      throw err = [e], e;
    }
  };
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };

  // src/utils/primitives.ts
  function parseBool(value, defaultValue = false) {
    if (typeof value === "undefined") return defaultValue;
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      return value.toLowerCase() === "true" || value === "1";
    }
    return false;
  }
  function parseNumber(value, defaultValue = 0) {
    if (value === null || typeof value === "undefined") {
      return defaultValue;
    }
    const num = parseInt(String(value), 10);
    return Number.isNaN(num) ? defaultValue : num;
  }
  function buildList(...elements) {
    return elements.flat().filter((item) => Boolean(item));
  }
  function isNotNull(value) {
    return value !== null;
  }
  var init_primitives = __esm({
    "src/utils/primitives.ts"() {
      "use strict";
    }
  });

  // src/args/schema.ts
  var ARG_DEFAULTS;
  var init_schema = __esm({
    "src/args/schema.ts"() {
      "use strict";
      ARG_DEFAULTS = {
        /** 地区代理组类型：0=select，1=url-test，2=load-balance，3=smart。 */
        groupType: 1,
        /** 地区节点数量小于该值时不生成地区组。 */
        countryThreshold: 2,
        /** 启用 IPv6 支持。 */
        ipv6Enabled: false,
        /** 输出完整内核配置。 */
        fullConfig: false,
        /** 启用 TCP keep-alive。 */
        keepAliveEnabled: false,
        /** 使用 fake-ip 增强模式。 */
        fakeIPEnabled: true,
        /** 允许 QUIC（UDP 443）流量。 */
        quicEnabled: false,
        /** 使用正则过滤模式。 */
        regexFilter: false,
        /** 启用 TUN 模式。 */
        tunEnabled: false,
        /** 去广告规则来源：0=关闭，1=adrules.top，2=217heidai，3=AWAvenue。 */
        adblockSource: 3
      };
    }
  });

  // src/args/parse.ts
  function extractUserAgent(options) {
    const headers = options?._req?.headers;
    if (!headers || typeof headers !== "object") return void 0;
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() !== "user-agent") continue;
      if (typeof value === "string") {
        const trimmed = value.trim();
        return trimmed || void 0;
      }
      if (Array.isArray(value)) {
        const joined = value.filter(
          (item) => typeof item === "string" && item.trim().length > 0
        ).join(" ").trim();
        return joined || void 0;
      }
      return void 0;
    }
    return void 0;
  }
  function isStashUserAgent(userAgent) {
    return typeof userAgent === "string" && STASH_USER_AGENT_REGEX.test(userAgent);
  }
  function isCoreUserAgent(userAgent) {
    if (typeof userAgent !== "string") return false;
    if (GUI_USER_AGENT_REGEX.test(userAgent)) return false;
    return CORE_USER_AGENT_REGEX.test(userAgent);
  }
  function parseGroupType(args, isStash) {
    if (isStash) {
      return 3;
    }
    if (typeof args.grouptype === "string" && args.grouptype.trim().toLowerCase() === "smart") {
      return 3;
    }
    const raw = parseNumber(args.grouptype, Number.NaN);
    if (raw === 0 || raw === 1 || raw === 2 || raw === 3) return raw;
    if (typeof args.loadbalance !== "undefined") {
      return parseBool(args.loadbalance) ? 2 : 1;
    }
    return ARG_DEFAULTS.groupType;
  }
  function parseAdblockSource(args) {
    const raw = parseNumber(args.adblock, ARG_DEFAULTS.adblockSource);
    return raw === 0 || raw === 1 || raw === 2 || raw === 3 ? raw : ARG_DEFAULTS.adblockSource;
  }
  function buildFeatureFlags(args, options) {
    const isStash = isStashUserAgent(options?.userAgent);
    const defaultFullConfig = isCoreUserAgent(options?.userAgent) ? true : ARG_DEFAULTS.fullConfig;
    return {
      isStash,
      groupType: parseGroupType(args, isStash),
      ipv6Enabled: parseBool(args.ipv6, ARG_DEFAULTS.ipv6Enabled),
      fullConfig: parseBool(args.full, defaultFullConfig),
      keepAliveEnabled: parseBool(args.keepalive, ARG_DEFAULTS.keepAliveEnabled),
      fakeIPEnabled: parseBool(args.fakeip, ARG_DEFAULTS.fakeIPEnabled),
      quicEnabled: parseBool(args.quic, ARG_DEFAULTS.quicEnabled),
      regexFilter: parseBool(args.regex, ARG_DEFAULTS.regexFilter),
      tunEnabled: parseBool(args.tun, ARG_DEFAULTS.tunEnabled),
      countryThreshold: parseNumber(args.threshold, ARG_DEFAULTS.countryThreshold),
      adblockSource: parseAdblockSource(args)
    };
  }
  var STASH_USER_AGENT_REGEX, GUI_USER_AGENT_REGEX, CORE_USER_AGENT_REGEX;
  var init_parse = __esm({
    "src/args/parse.ts"() {
      "use strict";
      init_primitives();
      init_schema();
      STASH_USER_AGENT_REGEX = /\bstash\b/i;
      GUI_USER_AGENT_REGEX = /\b(?:stash|clash-verge|mihomo\.party|clash-party|sparkle|flclash|clash-nyanpasu|clashmetaforandroid|cmfa|gui\.for\.clash|shadowrocket|surge|loon|quantumult)\b/i;
      CORE_USER_AGENT_REGEX = /\b(?:mihomo|clash\.meta|curl|wget|nikki|openclash|shellcrash|httpie|aria2)\b/i;
    }
  });

  // src/catalog/endpoints.ts
  var CDN_URL, SPEEDTEST_URL;
  var init_endpoints = __esm({
    "src/catalog/endpoints.ts"() {
      "use strict";
      CDN_URL = "https://cdn.jsdelivr.net";
      SPEEDTEST_URL = "https://cp.cloudflare.com";
    }
  });

  // src/catalog/countries.ts
  var QURE, COUNTRY_KEYS, countriesMeta, GT1_MULTIPLIER, HIGH_MULTIPLIER_EXCLUDE_PATTERN, highMultiplierExcludeRegex, countryRegexMap, countryExcludeRegexMap;
  var init_countries = __esm({
    "src/catalog/countries.ts"() {
      "use strict";
      init_endpoints();
      QURE = `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color`;
      COUNTRY_KEYS = {
        hongKong: "香港",
        taiwan: "台湾",
        unitedStates: "美国"
      };
      countriesMeta = {
        [COUNTRY_KEYS.hongKong]: {
          weight: 10,
          pattern: "香港|港|\\b(?:HK|hk)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Hong Kong|HongKong|hongkong|HONG KONG|HONGKONG|深港|HKG|九龙|Kowloon|新界|沙田|荃湾|葵涌|🇭🇰",
          icon: `${QURE}/Hong_Kong.png`
        },
        澳门: {
          pattern: "澳门|\\b(?:MO|mo)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Macau|🇲🇴",
          icon: `${QURE}/Macao.png`
        },
        [COUNTRY_KEYS.taiwan]: {
          weight: 20,
          pattern: "台|新北|彰化|\\b(?:TW|tw)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Taiwan|TAIWAN|TWN|TPE|ROC|🇹🇼|🇼🇸",
          icon: `${QURE}/Taiwan.png`
        },
        新加坡: {
          weight: 30,
          pattern: "新加坡|坡|狮城|\\b(?:SG|sg)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Singapore|SINGAPORE|SIN|🇸🇬",
          icon: `${QURE}/Singapore.png`
        },
        日本: {
          weight: 40,
          pattern: "日本|川日|东京|大阪|泉日|埼玉|沪日|深日|\\b(?:JP|jp)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Japan|JAPAN|JPN|NRT|HND|KIX|TYO|OSA|关西|Kansai|KANSAI|🇯🇵",
          icon: `${QURE}/Japan.png`
        },
        韩国: {
          weight: 45,
          pattern: "韩国|韩|韓|春川|Chuncheon|首尔|\\b(?:KR|kr)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Korea|KOREA|KOR|ICN|🇰🇷",
          icon: `${QURE}/Korea.png`
        },
        [COUNTRY_KEYS.unitedStates]: {
          weight: 50,
          pattern: "美国|美|波特兰|达拉斯|俄勒冈|凤凰城|费利蒙|硅谷|拉斯维加斯|洛杉矶|圣何塞|圣克拉拉|西雅图|芝加哥|纽约|亚特兰大|迈阿密|华盛顿|\\b(?:US|us)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|United States|UnitedStates|UNITED STATES|USA|America|AMERICA|JFK|EWR|IAD|ATL|ORD|MIA|NYC|LAX|SFO|SEA|DFW|SJC|🇺🇸",
          icon: `${QURE}/United_States.png`,
          excludePattern: "美属|亚美尼亚|圣多美|普林西比"
        },
        加拿大: {
          weight: 55,
          pattern: "加拿大|渥太华|温哥华|卡尔加里|蒙特利尔|Montreal|\\b(?:CA|ca)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Canada|CANADA|CAN|YVR|YYZ|YUL|🇨🇦",
          icon: `${QURE}/Canada.png`
        },
        英国: {
          weight: 60,
          pattern: "英国|伦敦|曼彻斯特|Manchester|\\b(?:UK|uk)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Britain|United Kingdom|UNITED KINGDOM|England|GBR|LHR|MAN|🇬🇧",
          icon: `${QURE}/United_Kingdom.png`
        },
        澳大利亚: {
          pattern: "澳洲|澳大利亚|\\b(?:AU|au)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Australia|🇦🇺",
          icon: `${QURE}/Australia.png`
        },
        德国: {
          weight: 70,
          pattern: "德国|德|柏林|法兰克福|慕尼黑|Munich|\\b(?:DE|de)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Germany|GERMANY|DEU|MUC|🇩🇪",
          icon: `${QURE}/Germany.png`,
          excludePattern: "瓜德罗普"
        },
        法国: {
          weight: 80,
          pattern: "法国|法|巴黎|马赛|Marseille|\\b(?:FR|fr)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|France|FRANCE|FRA|CDG|MRS|🇫🇷",
          icon: `${QURE}/France.png`,
          excludePattern: "法属|布基纳法索|法罗"
        },
        俄罗斯: {
          pattern: "俄罗斯|俄|\\b(?:RU|ru)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Russia|🇷🇺",
          icon: `${QURE}/Russia.png`,
          excludePattern: "埃塞俄比亚|白俄罗斯"
        },
        泰国: {
          pattern: "泰国|泰|\\b(?:TH|th)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Thailand|🇹🇭",
          icon: `${QURE}/Thailand.png`,
          excludePattern: "巴泰"
        },
        印度: {
          pattern: "印度|\\b(?:IN|in)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|India|🇮🇳",
          icon: `${QURE}/India.png`,
          excludePattern: "印度洋"
        },
        马来西亚: {
          pattern: "马来西亚|马来|\\b(?:MY|my)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Malaysia|🇲🇾",
          icon: `${QURE}/Malaysia.png`
        },
        阿根廷: {
          pattern: "阿根廷|布宜诺斯艾利斯|\\b(?:AR|ar)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Argentina|EZE|🇦🇷",
          icon: `${QURE}/Argentina.png`
        },
        芬兰: {
          pattern: "芬兰|赫尔辛基|\\b(?:FI|fi)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Finland|HEL|🇫🇮",
          icon: `${QURE}/Finland.png`
        },
        埃及: {
          pattern: "埃及|开罗|\\b(?:EG|eg)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Egypt|CAI|🇪🇬",
          icon: `${QURE}/Egypt.png`
        },
        菲律宾: {
          pattern: "菲律宾|马尼拉|\\b(?:PH|ph)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Philippines|MNL|🇵🇭",
          icon: `${QURE}/Philippines.png`
        },
        土耳其: {
          pattern: "土耳其|伊斯坦布尔|\\b(?:TR|tr)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Turkey|Türkiye|IST|🇹🇷",
          icon: `${QURE}/Turkey.png`
        },
        乌克兰: {
          pattern: "乌克兰|基辅|\\b(?:UA|ua)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Ukraine|KBP|🇺🇦",
          icon: `${QURE}/Ukraine.png`
        }
      };
      GT1_MULTIPLIER = String.raw`(?:1\.\d*[1-9]\d*|[2-9]\d*(?:\.\d+)?|1\d+(?:\.\d+)?)`;
      HIGH_MULTIPLIER_EXCLUDE_PATTERN = String.raw`(?:^|[^\d.])${GT1_MULTIPLIER}\s*(?:[xX×✕✖]|倍)|(?:(?:^|[^A-Za-z\d])[xX]|[×✕✖]|倍率[:：]?\s*)${GT1_MULTIPLIER}|高倍率`;
      highMultiplierExcludeRegex = new RegExp(HIGH_MULTIPLIER_EXCLUDE_PATTERN);
      countryRegexMap = Object.fromEntries(
        Object.entries(countriesMeta).map(([country, meta]) => [country, new RegExp(meta.pattern)])
      );
      countryExcludeRegexMap = Object.fromEntries(
        Object.entries(countriesMeta).flatMap(
          ([country, meta]) => meta.excludePattern ? [[country, new RegExp(meta.excludePattern)]] : []
        )
      );
    }
  });

  // src/catalog/group-names.ts
  function countryGroupName(country) {
    return `${country}${NODE_SUFFIX}`;
  }
  var NODE_SUFFIX, PROXY_GROUPS;
  var init_group_names = __esm({
    "src/catalog/group-names.ts"() {
      "use strict";
      NODE_SUFFIX = "节点";
      PROXY_GROUPS = {
        SELECT: "选择代理",
        MANUAL: "手动选择",
        FALLBACK: "故障转移",
        LANDING: "落地节点",
        LOW_COST: "低倍率节点",
        FRONT_PROXY: "前置代理",
        STATIC_RESOURCES: "静态资源",
        FINANCE: "金融服务",
        MICROSOFT: "微软服务",
        BILIBILI: "哔哩哔哩",
        TAILSCALE: "Tailscale",
        YOUTUBE: "Youtube",
        EHENTAI: "E-Hentai",
        TELEGRAM: "Telegram",
        TWITTER: "Twitter",
        GLOBAL: "GLOBAL",
        FINAL: "Final"
      };
    }
  });

  // src/utils/regex.ts
  function createCaseInsensitiveNodeMatcher(source) {
    return {
      source,
      regex: new RegExp(source, "i"),
      pattern: `(?i)${source}`
    };
  }
  function escapeRegExp(value) {
    return value.replace(REGEXP_SPECIAL_CHARS, "\\$&");
  }
  function buildNodeExcludeFilter(nodes) {
    const names = [...new Set(nodes.map((node) => node.name))];
    if (names.length === 0) return void 0;
    return `^(?:${names.map(escapeRegExp).join("|")})$`;
  }
  function combineExcludeFilters(...filters) {
    const active = filters.filter(Boolean);
    return active.length > 0 ? active.join("|") : void 0;
  }
  var REGEXP_SPECIAL_CHARS;
  var init_regex = __esm({
    "src/utils/regex.ts"() {
      "use strict";
      REGEXP_SPECIAL_CHARS = /[.*+?^${}()|[\]\\]/g;
    }
  });

  // src/catalog/low-cost.ts
  var LOW_COST_NODE_MATCHER, LOW_COST_EXCLUDE_PATTERN;
  var init_low_cost = __esm({
    "src/catalog/low-cost.ts"() {
      "use strict";
      init_regex();
      LOW_COST_NODE_MATCHER = createCaseInsensitiveNodeMatcher(
        String.raw`0\.[0-5]|低倍率|省流|实验性`
      );
      LOW_COST_EXCLUDE_PATTERN = `(?i:${LOW_COST_NODE_MATCHER.source})`;
    }
  });

  // src/analysis/active-countries.ts
  function getActiveCountryNames(countryNodes, minCount) {
    return Object.entries(countryNodes).filter(([, nodes]) => nodes.length >= minCount).sort(([a], [b]) => {
      const wa = countriesMeta[a].weight ?? Infinity;
      const wb = countriesMeta[b].weight ?? Infinity;
      return wa - wb;
    }).map(([country]) => country);
  }
  var init_active_countries = __esm({
    "src/analysis/active-countries.ts"() {
      "use strict";
      init_countries();
    }
  });

  // src/analysis/classify.ts
  function splitByLanding(nodes) {
    const landingNodes = [];
    const nonLandingNodes = [];
    for (const node of nodes) {
      if (node["dialer-proxy"] === PROXY_GROUPS.FRONT_PROXY) {
        landingNodes.push(node);
      } else {
        nonLandingNodes.push(node);
      }
    }
    return { landingNodes, nonLandingNodes };
  }
  function collectCountries(nodes) {
    const countryNodes = /* @__PURE__ */ new Map();
    for (const node of nodes) {
      if (highMultiplierExcludeRegex.test(node.name) || LOW_COST_NODE_MATCHER.regex.test(node.name)) {
        continue;
      }
      for (const [country, regex] of Object.entries(countryRegexMap)) {
        if (!regex.test(node.name)) continue;
        if (countryExcludeRegexMap[country]?.test(node.name)) continue;
        const bucket = countryNodes.get(country);
        if (bucket) {
          bucket.push(node);
        } else {
          countryNodes.set(country, [node]);
        }
        break;
      }
    }
    return Object.fromEntries(countryNodes);
  }
  function collectLowCost(nodes) {
    return nodes.filter((node) => LOW_COST_NODE_MATCHER.regex.test(node.name));
  }
  function isTailscaleNode(node) {
    return node.type === "tailscale";
  }
  function collectTailscale(nodes) {
    return nodes.filter(isTailscaleNode);
  }
  function excludeTailscale(nodes) {
    return nodes.filter((node) => !isTailscaleNode(node));
  }
  function analyzeNodes(nodes, threshold) {
    const validNodes = nodes.filter(
      (node) => typeof node.name === "string" && node.name.length > 0
    );
    const { landingNodes, nonLandingNodes } = splitByLanding(validNodes);
    const landing = landingNodes.length > 0;
    const tailscaleNodes = collectTailscale(validNodes);
    const scopedNodes = excludeTailscale(landing ? nonLandingNodes : validNodes);
    const countryNodes = collectCountries(scopedNodes);
    const countryNames = getActiveCountryNames(countryNodes, threshold);
    const lowCostNodes = collectLowCost(scopedNodes);
    const regionLayout = countryNames.length >= MIN_REGION_GROUPS ? { mode: "grouped", groupedCountries: countryNames, flattenedNodes: [] } : {
      mode: "flattened",
      groupedCountries: [],
      flattenedNodes: excludeTailscale(nonLandingNodes)
    };
    return {
      allNodes: validNodes,
      manualNames: excludeTailscale(validNodes).map((node) => node.name),
      landingNodes,
      nonLandingNodes,
      landing,
      countryNodes,
      countryNames,
      regionLayout,
      lowCostNodes,
      tailscaleNodes,
      hasTailscale: tailscaleNodes.length > 0
    };
  }
  var MIN_REGION_GROUPS;
  var init_classify = __esm({
    "src/analysis/classify.ts"() {
      "use strict";
      init_countries();
      init_group_names();
      init_low_cost();
      init_active_countries();
      MIN_REGION_GROUPS = 2;
    }
  });

  // src/builders/selectors.ts
  function buildFlattenedNodeSource(nodes, landingNodes, tailscaleNodes, regexFilter) {
    if (nodes.length === 0) return null;
    if (regexFilter) {
      const excludeFilter = buildNodeExcludeFilter([...landingNodes, ...tailscaleNodes]);
      return {
        "include-all": true,
        ...excludeFilter ? { "exclude-filter": excludeFilter } : {}
      };
    }
    const proxies = nodes.map((node) => node.name);
    return proxies.length > 0 ? { proxies } : null;
  }
  function buildFlattenedBaseLists({
    landing,
    hasLowCost,
    flattenedNodeSource,
    flattenedNodes
  }) {
    const defaultSelector = buildList(
      landing && PROXY_GROUPS.LANDING,
      flattenedNodeSource,
      hasLowCost && PROXY_GROUPS.LOW_COST,
      "DIRECT"
    );
    const defaultFallback = buildList(
      landing && PROXY_GROUPS.LANDING,
      flattenedNodeSource
    );
    const frontProxySelector = buildList(
      "DIRECT",
      flattenedNodes.map((node) => node.name)
    );
    return {
      defaultSelector,
      // 展平模式下与 defaultSelector 候选完全一致，仅独立成数组避免共享引用。
      defaultProxies: [...defaultSelector],
      defaultProxiesDirect: buildList(
        "DIRECT",
        landing && PROXY_GROUPS.LANDING,
        flattenedNodeSource,
        hasLowCost && PROXY_GROUPS.LOW_COST
      ),
      defaultFallback,
      frontProxySelector
    };
  }
  function buildGroupedBaseLists({
    landing,
    regexFilter,
    hasLowCost,
    suffixedCountryNames,
    tailscaleNodes,
    nonLandingNodes
  }) {
    const tailscaleNames = new Set(tailscaleNodes.map((node) => node.name));
    const frontProxyNames = nonLandingNodes.filter((node) => !tailscaleNames.has(node.name)).map((node) => node.name);
    const defaultFallback = buildList(
      landing && PROXY_GROUPS.LANDING,
      suffixedCountryNames
    );
    return {
      defaultSelector: buildList(
        PROXY_GROUPS.FALLBACK,
        landing && PROXY_GROUPS.LANDING,
        suffixedCountryNames,
        hasLowCost && PROXY_GROUPS.LOW_COST,
        PROXY_GROUPS.MANUAL,
        "DIRECT"
      ),
      defaultProxies: buildList(
        PROXY_GROUPS.SELECT,
        landing && PROXY_GROUPS.LANDING,
        suffixedCountryNames,
        hasLowCost && PROXY_GROUPS.LOW_COST,
        PROXY_GROUPS.MANUAL,
        "DIRECT"
      ),
      defaultProxiesDirect: buildList(
        "DIRECT",
        landing && PROXY_GROUPS.LANDING,
        suffixedCountryNames,
        hasLowCost && PROXY_GROUPS.LOW_COST,
        PROXY_GROUPS.SELECT,
        PROXY_GROUPS.MANUAL
      ),
      defaultFallback,
      frontProxySelector: buildList(
        suffixedCountryNames,
        "DIRECT",
        !regexFilter && frontProxyNames
      )
    };
  }
  function buildBaseLists({
    landing,
    landingNodes,
    lowCostNodes,
    nonLandingNodes,
    tailscaleNodes,
    regexFilter,
    regions
  }) {
    const suffixedCountryNames = regions.groupedCountries.map(countryGroupName);
    const hasLowCost = lowCostNodes.length > 0 || regexFilter;
    if (regions.mode === "flattened") {
      return buildFlattenedBaseLists({
        landing,
        hasLowCost,
        flattenedNodeSource: buildFlattenedNodeSource(
          regions.flattenedNodes,
          landingNodes,
          tailscaleNodes,
          regexFilter
        ),
        flattenedNodes: regions.flattenedNodes
      });
    }
    return buildGroupedBaseLists({
      landing,
      regexFilter,
      hasLowCost,
      suffixedCountryNames,
      tailscaleNodes,
      nonLandingNodes
    });
  }
  var init_selectors = __esm({
    "src/builders/selectors.ts"() {
      "use strict";
      init_group_names();
      init_primitives();
      init_regex();
    }
  });

  // src/catalog/icons.ts
  var QURE2, SELF, STASH, ICONS;
  var init_icons = __esm({
    "src/catalog/icons.ts"() {
      "use strict";
      init_endpoints();
      QURE2 = `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color`;
      SELF = `${CDN_URL}/gh/powerfullz/override-rules@master/icons`;
      STASH = `${CDN_URL}/gh/shindgewongxj/WHATSINStash@master/icon`;
      ICONS = {
        select: `${QURE2}/Proxy.png`,
        manual: `${STASH}/select.png`,
        frontProxy: `${QURE2}/Area.png`,
        landing: `${QURE2}/Airport.png`,
        staticResources: `${QURE2}/Cloudflare.png`,
        finance: `${SELF}/Nasdaq.png`,
        microsoft: `${SELF}/Microsoft_Copilot.png`,
        bilibili: `${QURE2}/bilibili.png`,
        youtube: `${QURE2}/YouTube.png`,
        telegram: `${SELF}/Telegram.png`,
        twitter: `${QURE2}/Twitter.png`,
        ehentai: `${SELF}/Ehentai.png`,
        tailscale: `${SELF}/Tailscale.png`,
        final: `${QURE2}/Final.png`,
        fallback: `${QURE2}/Available_1.png`,
        lowCost: `${QURE2}/Lab.png`,
        global: `${QURE2}/Global.png`
      };
    }
  });

  // src/catalog/rule-sets.ts
  function ruleSet(key, target, options) {
    return options?.length ? `RULE-SET,${key},${target},${options.join(",")}` : `RULE-SET,${key},${target}`;
  }
  var ruleSets, adblockAlternatives, STASH_INLINE_ADDITIONAL_FILTER_RULES, STASH_INLINE_STEAM_FIX_RULES;
  var init_rule_sets = __esm({
    "src/catalog/rule-sets.ts"() {
      "use strict";
      init_endpoints();
      ruleSets = {
        ADBlock: {
          type: "http",
          behavior: "domain",
          format: "yaml",
          interval: 86400,
          url: `${CDN_URL}/gh/217heidai/adblockfilters@main/rules/adblockmihomolite.yaml`,
          path: "./ruleset/ADBlock.yaml"
        },
        StaticResources: {
          type: "http",
          behavior: "domain",
          format: "text",
          interval: 86400,
          url: "https://ruleset.skk.moe/Clash/domainset/cdn.txt",
          path: "./ruleset/StaticResources.txt"
        },
        CDNResources: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: "https://ruleset.skk.moe/Clash/non_ip/cdn.txt",
          path: "./ruleset/CDNResources.txt"
        },
        EHentai: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/EHentai.list`,
          path: "./ruleset/EHentai.list"
        },
        SteamFix: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/SteamFix.list`,
          path: "./ruleset/SteamFix.list"
        },
        AdditionalFilter: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/AdditionalFilter.list`,
          path: "./ruleset/AdditionalFilter.list"
        },
        AdditionalCDNResources: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/AdditionalCDNResources.list`,
          path: "./ruleset/AdditionalCDNResources.list"
        }
      };
      adblockAlternatives = {
        1: {
          type: "http",
          behavior: "domain",
          format: "mrs",
          interval: 86400,
          url: "https://adrules.top/adrules-mihomo.mrs",
          path: "./ruleset/ADBlock.mrs"
        },
        3: {
          type: "http",
          behavior: "domain",
          format: "mrs",
          interval: 86400,
          url: `${CDN_URL}/gh/TG-Twilight/AWAvenue-Ads-Rule@main/Filters/AWAvenue-Ads-Rule-Clash.mrs`,
          path: "./ruleset/ADBlock.mrs"
        }
      };
      STASH_INLINE_ADDITIONAL_FILTER_RULES = [
        "DOMAIN,tigr1234566.github.io",
        "DOMAIN,rezvorck.github.io"
      ];
      STASH_INLINE_STEAM_FIX_RULES = [
        "DOMAIN,steamcdn-a.akamaihd.net",
        "DOMAIN-SUFFIX,cm.steampowered.com",
        "DOMAIN-SUFFIX,steamserver.net"
      ];
    }
  });

  // src/catalog/stash-tiles.ts
  var STASH_SCRIPTS_BASE, CONNECTIVITY_SCRIPT_URL, QURE_WHITE, ORZ3_ALPHA, DEFAULT_TILE_BG, STASH_SCRIPT_PROVIDERS, STASH_TILES;
  var init_stash_tiles = __esm({
    "src/catalog/stash-tiles.ts"() {
      "use strict";
      init_endpoints();
      STASH_SCRIPTS_BASE = `${CDN_URL}/gh/suichyan/override-rules@main/stash`;
      CONNECTIVITY_SCRIPT_URL = `${STASH_SCRIPTS_BASE}/tiles/connectivity.js?v=2`;
      QURE_WHITE = `${CDN_URL}/gh/Koolson/Qure@master/IconSet`;
      ORZ3_ALPHA = `${CDN_URL}/gh/Orz-3/mini@master/Alpha`;
      DEFAULT_TILE_BG = "#663399";
      STASH_SCRIPT_PROVIDERS = {
        "Connectivity-Baidu": {
          url: CONNECTIVITY_SCRIPT_URL,
          interval: 86400
        },
        "Connectivity-Cloudflare": {
          url: CONNECTIVITY_SCRIPT_URL,
          interval: 86400
        },
        "Connectivity-Google": {
          url: CONNECTIVITY_SCRIPT_URL,
          interval: 86400
        },
        "Connectivity-GitHub": {
          url: CONNECTIVITY_SCRIPT_URL,
          interval: 86400
        }
      };
      STASH_TILES = [
        {
          name: "Connectivity-Baidu",
          interval: 600,
          title: "Baidu",
          content: "检测中...",
          icon: `${ORZ3_ALPHA}/baidu.png`,
          backgroundColor: DEFAULT_TILE_BG,
          url: "https://www.baidu.com",
          argument: "url=https://www.baidu.com&method=head",
          collapsed: true
        },
        {
          name: "Connectivity-Cloudflare",
          interval: 600,
          title: "Cloudflare",
          content: "检测中...",
          icon: `${QURE_WHITE}/Cloudflare.png`,
          backgroundColor: DEFAULT_TILE_BG,
          url: "https://www.cloudflare.com",
          argument: "url=https://cp.cloudflare.com/generate_204&method=get",
          collapsed: true
        },
        {
          name: "Connectivity-Google",
          interval: 600,
          title: "Google",
          content: "检测中...",
          icon: `${QURE_WHITE}/Google_Search.png`,
          backgroundColor: DEFAULT_TILE_BG,
          url: "https://www.google.com",
          argument: "url=https://www.google.com/generate_204&method=get",
          collapsed: true
        },
        {
          name: "Connectivity-GitHub",
          interval: 600,
          title: "GitHub",
          content: "检测中...",
          icon: `${ORZ3_ALPHA}/github.png`,
          backgroundColor: DEFAULT_TILE_BG,
          url: "https://github.com",
          argument: "url=https://github.com&method=head",
          collapsed: true
        }
      ];
    }
  });

  // src/catalog/dns.ts
  var FAKE_IP_FILTER, BOOTSTRAP_NAMESERVERS, DOMESTIC_DOH_NAMESERVERS, STASH_NAMESERVERS, STASH_NAMESERVER_POLICY, MIHOMO_PROXY_NAMESERVERS;
  var init_dns = __esm({
    "src/catalog/dns.ts"() {
      "use strict";
      init_group_names();
      FAKE_IP_FILTER = [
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
        "+.apt-agent.com"
      ];
      BOOTSTRAP_NAMESERVERS = [
        "https://223.5.5.5/dns-query",
        "https://1.12.12.12/dns-query"
      ];
      DOMESTIC_DOH_NAMESERVERS = [
        "https://doh.pub/dns-query",
        "https://dns.alidns.com/dns-query"
      ];
      STASH_NAMESERVERS = ["223.5.5.5", "119.29.29.29"];
      STASH_NAMESERVER_POLICY = {
        "+.in-addr.arpa": "rcode://name_error",
        "+.ip6.arpa": "rcode://name_error"
      };
      MIHOMO_PROXY_NAMESERVERS = [
        `tls://1.1.1.1#${PROXY_GROUPS.SELECT}`,
        `tls://8.8.8.8#${PROXY_GROUPS.SELECT}`
      ];
    }
  });

  // src/builders/dns.ts
  function buildDns({
    fakeIPEnabled,
    ipv6Enabled,
    isStash = false
  }) {
    const mode = fakeIPEnabled ? "fake-ip" : "redir-host";
    if (isStash) {
      return {
        "enhanced-mode": mode,
        nameserver: [...STASH_NAMESERVERS],
        "proxy-server-nameserver": [...STASH_NAMESERVERS],
        "nameserver-policy": { ...STASH_NAMESERVER_POLICY },
        ...mode === "fake-ip" && { "fake-ip-filter": [...FAKE_IP_FILTER] }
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
        "geosite:cn,private": [...DOMESTIC_DOH_NAMESERVERS]
      },
      ...mode === "fake-ip" && { "fake-ip-filter": [...FAKE_IP_FILTER] }
    };
  }
  var init_dns2 = __esm({
    "src/builders/dns.ts"() {
      "use strict";
      init_dns();
    }
  });

  // src/builders/full-config.ts
  function buildFullConfig(flags) {
    return {
      "mixed-port": 7890,
      "allow-lan": true,
      "bind-address": "*",
      ipv6: flags.ipv6Enabled,
      "geo-auto-update": true,
      "geo-update-interval": 24,
      mode: "rule",
      "unified-delay": true,
      "tcp-concurrent": true,
      "find-process-mode": "off",
      "log-level": "info",
      "geodata-loader": "standard",
      "external-controller": "127.0.0.1:9090",
      "external-ui-url": "https://github.com/MetaCubeX/metacubexd/archive/refs/heads/gh-pages.zip",
      "external-ui": "ui",
      "disable-keep-alive": !flags.keepAliveEnabled,
      profile: { "store-selected": true }
    };
  }
  var init_full_config = __esm({
    "src/builders/full-config.ts"() {
      "use strict";
    }
  });

  // src/builders/geox.ts
  var geoxUrl;
  var init_geox = __esm({
    "src/builders/geox.ts"() {
      "use strict";
      init_endpoints();
      geoxUrl = {
        geoip: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/geoip.dat`,
        geosite: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/geosite.dat`,
        mmdb: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/country.mmdb`,
        asn: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/GeoLite2-ASN.mmdb`
      };
    }
  });

  // src/builders/rules.ts
  function buildRules({
    quicEnabled,
    hasTailscale,
    adblockSource,
    isStash = false
  }) {
    let quicBlockRule = null;
    if (!quicEnabled) {
      quicBlockRule = isStash ? `SCRIPT,quic,REJECT-DROP,no-track` : `AND,((DST-PORT,443),(NETWORK,UDP)),REJECT-DROP`;
    }
    const adblockRules = [];
    if (adblockSource > 0) {
      if (isStash) {
        adblockRules.push(ruleSet("ADBlock", "REJECT", ["pre-matching", "no-track"]));
        adblockRules.push(
          ...STASH_INLINE_ADDITIONAL_FILTER_RULES.map(
            (rule) => `${rule},REJECT,pre-matching,no-track`
          )
        );
      } else {
        adblockRules.push(ruleSet("ADBlock", "REJECT"));
        adblockRules.push(ruleSet("AdditionalFilter", "REJECT"));
      }
    }
    const steamFixRules = isStash ? STASH_INLINE_STEAM_FIX_RULES.map((rule) => `${rule},DIRECT`) : [ruleSet("SteamFix", "DIRECT")];
    return [
      hasTailscale ? `IP-CIDR,100.64.0.0/10,${PROXY_GROUPS.TAILSCALE},no-resolve` : null,
      hasTailscale ? `IP-CIDR,fd7a:115c:a1e0::/48,${PROXY_GROUPS.TAILSCALE},no-resolve` : null,
      hasTailscale ? `DOMAIN-SUFFIX,ts.net,${PROXY_GROUPS.TAILSCALE}` : null,
      isStash ? `GEOIP,LAN,DIRECT,no-resolve` : `GEOIP,private,DIRECT,no-resolve`,
      ...adblockRules,
      ...steamFixRules,
      `GEOSITE,google-play@cn,DIRECT`,
      `GEOSITE,microsoft@cn,DIRECT`,
      quicBlockRule,
      ruleSet("StaticResources", PROXY_GROUPS.STATIC_RESOURCES),
      ruleSet("CDNResources", PROXY_GROUPS.STATIC_RESOURCES),
      ruleSet("AdditionalCDNResources", PROXY_GROUPS.STATIC_RESOURCES),
      `GEOSITE,category-finance,${PROXY_GROUPS.FINANCE}`,
      `GEOSITE,bilibili,${PROXY_GROUPS.BILIBILI}`,
      `GEOSITE,youtube,${PROXY_GROUPS.YOUTUBE}`,
      `GEOSITE,telegram,${PROXY_GROUPS.TELEGRAM}`,
      `GEOIP,telegram,${PROXY_GROUPS.TELEGRAM},no-resolve`,
      `GEOSITE,twitter,${PROXY_GROUPS.TWITTER}`,
      ruleSet("EHentai", PROXY_GROUPS.EHENTAI),
      `GEOSITE,microsoft,${PROXY_GROUPS.MICROSOFT}`,
      `GEOSITE,cn,DIRECT`,
      `GEOSITE,geolocation-!cn,${PROXY_GROUPS.SELECT}`,
      `GEOIP,cn,DIRECT`,
      `MATCH,${PROXY_GROUPS.FINAL}`
    ].filter(isNotNull);
  }
  var init_rules = __esm({
    "src/builders/rules.ts"() {
      "use strict";
      init_group_names();
      init_rule_sets();
      init_primitives();
    }
  });

  // src/builders/sniffer.ts
  var snifferConfig;
  var init_sniffer = __esm({
    "src/builders/sniffer.ts"() {
      "use strict";
      snifferConfig = {
        sniff: {
          TLS: {
            ports: [443, 8443]
          },
          HTTP: {
            ports: [80, 8080, 8880]
          },
          QUIC: {
            ports: [443, 8443]
          }
        },
        "override-destination": false,
        enable: true,
        "force-dns-mapping": false,
        "skip-domain": ["+.mijia.com", "dlg.io.mi.com", "+.push.apple.com"]
      };
    }
  });

  // src/builders/tun.ts
  function buildTunConfig(tunEnabled, hasTailscale) {
    return {
      enable: tunEnabled,
      stack: "mips",
      "congestion-controller": "bbr",
      device: "mihomo",
      "route-exclude-address": [
        !hasTailscale ? "100.64.0.0/10" : null,
        !hasTailscale ? "fd7a:115c:a1e0::/48" : null,
        "192.168.0.0/16"
      ].filter(isNotNull),
      "dns-hijack": ["any:53"],
      mtu: 9e3
    };
  }
  var init_tun = __esm({
    "src/builders/tun.ts"() {
      "use strict";
      init_primitives();
    }
  });

  // src/builders/config.ts
  function appendGlobalGroup(groups) {
    const global = {
      name: PROXY_GROUPS.GLOBAL,
      icon: ICONS.global,
      "include-all": true,
      type: "select",
      proxies: groups.map((group) => group.name)
    };
    return [...groups, global];
  }
  function buildStashScript(flags) {
    if (!flags.isStash || flags.quicEnabled) return {};
    return {
      script: {
        shortcuts: {
          quic: "network == 'udp' and dst_port == 443"
        }
      }
    };
  }
  function buildStashTiles(flags) {
    if (!flags.isStash) return {};
    return {
      tiles: STASH_TILES.map((tile) => ({ ...tile })),
      "script-providers": Object.fromEntries(
        Object.entries(STASH_SCRIPT_PROVIDERS).map(([key, provider]) => [key, { ...provider }])
      )
    };
  }
  function buildMihomoRuntimeFields(flags, hasTailscale) {
    if (flags.isStash) return {};
    return {
      sniffer: snifferConfig,
      tun: buildTunConfig(flags.tunEnabled, hasTailscale),
      "geodata-mode": true,
      "geo-auto-update": true,
      "geo-update-interval": 24,
      "geox-url": geoxUrl
    };
  }
  function buildRuleProviders(adblockSource, isStash) {
    const { ADBlock, AdditionalFilter, SteamFix, ...baseRuleSets } = ruleSets;
    const providersBySource = {
      0: void 0,
      1: adblockAlternatives[1],
      2: ADBlock,
      3: adblockAlternatives[3]
    };
    const adblockProvider = providersBySource[adblockSource];
    const selected = {
      ...baseRuleSets,
      ...!isStash && { SteamFix },
      ...adblockProvider && {
        ADBlock: adblockProvider,
        ...!isStash && { AdditionalFilter }
      }
    };
    if (!isStash) return selected;
    return Object.fromEntries(
      Object.entries(selected).map(([key, provider]) => [
        key,
        {
          behavior: provider.behavior,
          format: provider.format,
          interval: provider.interval,
          url: provider.url
        }
      ])
    );
  }
  function buildProxies(nodes, flags) {
    if (!flags.isStash || !flags.quicEnabled) return nodes;
    return nodes.map((node) => {
      if (node.udp !== true || node.type === "tailscale" || node["block-quic"] !== void 0) {
        return node;
      }
      return { ...node, "block-quic": false };
    });
  }
  function assembleConfig(config, { flags, nodes, proxyGroups }) {
    return {
      proxies: buildProxies(nodes.allNodes, flags),
      ...config.hosts !== void 0 && { hosts: config.hosts },
      ...flags.fullConfig && buildFullConfig(flags),
      ...buildStashScript(flags),
      "proxy-groups": flags.isStash ? proxyGroups : appendGlobalGroup(proxyGroups),
      "rule-providers": buildRuleProviders(flags.adblockSource, flags.isStash),
      rules: buildRules({
        quicEnabled: flags.quicEnabled,
        hasTailscale: nodes.hasTailscale,
        adblockSource: flags.adblockSource,
        isStash: flags.isStash
      }),
      dns: buildDns({
        fakeIPEnabled: flags.fakeIPEnabled,
        ipv6Enabled: flags.ipv6Enabled,
        isStash: flags.isStash
      }),
      ...buildStashTiles(flags),
      ...buildMihomoRuntimeFields(flags, nodes.hasTailscale)
    };
  }
  var init_config = __esm({
    "src/builders/config.ts"() {
      "use strict";
      init_group_names();
      init_icons();
      init_rule_sets();
      init_stash_tiles();
      init_dns2();
      init_full_config();
      init_geox();
      init_rules();
      init_sniffer();
      init_tun();
    }
  });

  // src/catalog/service-groups.ts
  function prioritizeLowCost(ctx) {
    const { defaultProxies } = ctx.lists;
    if (!defaultProxies.includes(PROXY_GROUPS.LOW_COST)) return defaultProxies;
    return [
      PROXY_GROUPS.LOW_COST,
      ...defaultProxies.filter((candidate) => candidate !== PROXY_GROUPS.LOW_COST)
    ];
  }
  var serviceGroups;
  var init_service_groups = __esm({
    "src/catalog/service-groups.ts"() {
      "use strict";
      init_countries();
      init_group_names();
      init_icons();
      serviceGroups = [
        {
          name: PROXY_GROUPS.STATIC_RESOURCES,
          icon: ICONS.staticResources,
          proxies: prioritizeLowCost
        },
        {
          name: PROXY_GROUPS.FINANCE,
          icon: ICONS.finance,
          proxies: (ctx) => ctx.lists.defaultProxiesDirect
        },
        {
          name: PROXY_GROUPS.MICROSOFT,
          icon: ICONS.microsoft,
          proxies: (ctx) => ctx.lists.defaultProxies
        },
        {
          name: PROXY_GROUPS.BILIBILI,
          icon: ICONS.bilibili,
          proxies: (ctx) => {
            const groupedCountries = ctx.nodes.regionLayout.groupedCountries;
            return groupedCountries.includes(COUNTRY_KEYS.taiwan) && groupedCountries.includes(COUNTRY_KEYS.hongKong) ? [
              "DIRECT",
              countryGroupName(COUNTRY_KEYS.taiwan),
              countryGroupName(COUNTRY_KEYS.hongKong)
            ] : ctx.lists.defaultProxiesDirect;
          }
        },
        {
          name: PROXY_GROUPS.YOUTUBE,
          icon: ICONS.youtube,
          proxies: (ctx) => ctx.lists.defaultProxies
        },
        {
          name: PROXY_GROUPS.TELEGRAM,
          icon: ICONS.telegram,
          proxies: (ctx) => ctx.lists.defaultProxies
        },
        {
          name: PROXY_GROUPS.TWITTER,
          icon: ICONS.twitter,
          proxies: (ctx) => ctx.lists.defaultProxies
        },
        {
          name: PROXY_GROUPS.EHENTAI,
          icon: ICONS.ehentai,
          proxies: (ctx) => ctx.lists.defaultProxies
        }
      ];
    }
  });

  // src/domain/proxy-group.ts
  function ensureNonEmptyNodeSource(nodeSource) {
    if (nodeSource["include-all"]) return nodeSource;
    if (nodeSource.proxies && nodeSource.proxies.length > 0) return nodeSource;
    return { ...nodeSource, proxies: ["DIRECT"] };
  }
  function normalizeNodeSource(candidates, includeAll = false) {
    const proxies = [];
    const nodeSource = {};
    for (const candidate of candidates) {
      if (typeof candidate === "string") {
        proxies.push(candidate);
        continue;
      }
      if (candidate.proxies) proxies.push(...candidate.proxies);
      if (candidate["include-all"]) nodeSource["include-all"] = true;
      if (candidate.filter !== void 0) nodeSource.filter = candidate.filter;
      if (candidate["exclude-filter"] !== void 0) {
        nodeSource["exclude-filter"] = candidate["exclude-filter"];
      }
    }
    if (includeAll) nodeSource["include-all"] = true;
    if (proxies.length > 0) nodeSource.proxies = proxies;
    return ensureNonEmptyNodeSource(nodeSource);
  }
  function buildGroupByType({
    name,
    icon,
    groupType,
    nodeSource
  }) {
    const source = normalizeNodeSource([nodeSource]);
    switch (groupType) {
      case 0:
        return { name, icon, type: "select", ...source };
      case 1:
        return {
          name,
          icon,
          type: "url-test",
          url: SPEEDTEST_URL,
          interval: 300,
          tolerance: 20,
          lazy: true,
          ...source
        };
      case 2:
        return {
          name,
          icon,
          type: "load-balance",
          strategy: "sticky-sessions",
          url: SPEEDTEST_URL,
          interval: 300,
          tolerance: 20,
          lazy: true,
          ...source
        };
      case 3:
        return { name, icon, type: "smart", ...source };
    }
  }
  function selectGroup(name, icon, candidates, includeAll = false, hidden = false) {
    return {
      name,
      icon,
      type: "select",
      ...hidden ? { hidden: true } : {},
      ...normalizeNodeSource(candidates, includeAll)
    };
  }
  function selectAllGroup(name, icon, excludeFilter) {
    return {
      name,
      icon,
      type: "select",
      "include-all": true,
      ...excludeFilter ? { "exclude-filter": excludeFilter } : {}
    };
  }
  function fallbackGroup(name, icon, candidates) {
    return {
      name,
      icon,
      type: "fallback",
      url: SPEEDTEST_URL,
      ...normalizeNodeSource(candidates),
      interval: 300,
      tolerance: 20,
      lazy: true
    };
  }
  var init_proxy_group = __esm({
    "src/domain/proxy-group.ts"() {
      "use strict";
      init_endpoints();
    }
  });

  // src/builders/proxy-groups.ts
  function buildManualGroup(ctx) {
    if (ctx.nodes.regionLayout.mode !== "grouped") return null;
    if (ctx.flags.regexFilter) {
      return selectAllGroup(
        PROXY_GROUPS.MANUAL,
        ICONS.manual,
        buildNodeExcludeFilter(ctx.nodes.tailscaleNodes)
      );
    }
    return selectGroup(PROXY_GROUPS.MANUAL, ICONS.manual, ctx.nodes.manualNames);
  }
  function buildFrontGroups(ctx) {
    return [
      selectGroup(PROXY_GROUPS.SELECT, ICONS.select, ctx.lists.defaultSelector),
      buildManualGroup(ctx),
      ctx.nodes.landing ? selectGroup(PROXY_GROUPS.FRONT_PROXY, ICONS.frontProxy, ctx.lists.frontProxySelector) : null,
      ctx.nodes.landing ? selectGroup(
        PROXY_GROUPS.LANDING,
        ICONS.landing,
        ctx.nodes.landingNodes.map((node) => node.name)
      ) : null
    ];
  }
  function buildServiceGroups(ctx) {
    return serviceGroups.map(
      (def) => selectGroup(def.name, def.icon, def.proxies(ctx), def.includeAll && ctx.flags.regexFilter)
    );
  }
  function buildTailGroups(ctx) {
    return [
      ctx.nodes.hasTailscale ? selectGroup(
        PROXY_GROUPS.TAILSCALE,
        ICONS.tailscale,
        ctx.nodes.tailscaleNodes.map((node) => node.name),
        false,
        true
      ) : null,
      selectGroup(PROXY_GROUPS.FINAL, ICONS.final, [PROXY_GROUPS.SELECT, "DIRECT"]),
      fallbackGroup(PROXY_GROUPS.FALLBACK, ICONS.fallback, ctx.lists.defaultFallback)
    ];
  }
  function buildRegionGroups(ctx) {
    const { flags, nodes } = ctx;
    const hasLowCost = nodes.lowCostNodes.length > 0 || flags.regexFilter;
    const tailscaleExcludeFilter = buildNodeExcludeFilter(nodes.tailscaleNodes);
    const lowCostGroup = hasLowCost ? buildGroupByType({
      name: PROXY_GROUPS.LOW_COST,
      icon: ICONS.lowCost,
      groupType: flags.groupType,
      nodeSource: !flags.regexFilter ? { proxies: nodes.lowCostNodes.map((node) => node.name) } : {
        "include-all": true,
        filter: LOW_COST_NODE_MATCHER.pattern,
        ...tailscaleExcludeFilter ? { "exclude-filter": tailscaleExcludeFilter } : {}
      }
    }) : null;
    const countryGroups = nodes.regionLayout.groupedCountries.map((country) => {
      const meta = countriesMeta[country];
      const excludeFilter = combineExcludeFilters(
        meta.excludePattern,
        HIGH_MULTIPLIER_EXCLUDE_PATTERN,
        LOW_COST_EXCLUDE_PATTERN,
        tailscaleExcludeFilter
      );
      const nodeSource = flags.regexFilter ? {
        "include-all": true,
        filter: meta.pattern,
        ...excludeFilter ? { "exclude-filter": excludeFilter } : {}
      } : { proxies: nodes.countryNodes[country].map((node) => node.name) };
      return buildGroupByType({
        name: countryGroupName(country),
        icon: meta.icon,
        groupType: flags.groupType,
        nodeSource
      });
    });
    return [lowCostGroup, ...countryGroups];
  }
  function buildProxyGroups(ctx) {
    const groups = [
      ...buildFrontGroups(ctx),
      ...buildServiceGroups(ctx),
      ...buildTailGroups(ctx),
      ...buildRegionGroups(ctx)
    ];
    return groups.filter(isNotNull);
  }
  var init_proxy_groups = __esm({
    "src/builders/proxy-groups.ts"() {
      "use strict";
      init_countries();
      init_group_names();
      init_icons();
      init_low_cost();
      init_service_groups();
      init_proxy_group();
      init_primitives();
      init_regex();
    }
  });

  // src/main.ts
  var require_main = __commonJS({
    "src/main.ts"() {
      init_parse();
      init_classify();
      init_selectors();
      init_config();
      init_proxy_groups();
      function readRawArgs() {
        try {
          return $arguments;
        } catch {
          return {};
        }
      }
      function readRawOptions() {
        try {
          return $options;
        } catch {
          return void 0;
        }
      }
      function main(config, options) {
        if (!Array.isArray(config.proxies)) {
          throw new Error("[override-rules] 错误：Clash 配置中缺少有效的 proxies 字段");
        }
        const userAgent = extractUserAgent(options ?? readRawOptions());
        const flags = buildFeatureFlags(readRawArgs(), { userAgent });
        const nodes = analyzeNodes(config.proxies, flags.countryThreshold);
        const lists = buildBaseLists({
          landing: nodes.landing,
          landingNodes: nodes.landingNodes,
          lowCostNodes: nodes.lowCostNodes,
          nonLandingNodes: nodes.nonLandingNodes,
          tailscaleNodes: nodes.tailscaleNodes,
          regexFilter: flags.regexFilter,
          regions: nodes.regionLayout
        });
        const proxyGroups = buildProxyGroups({ flags, nodes, lists });
        return assembleConfig(config, { flags, nodes, proxyGroups });
      }
      globalThis.main = main;
    }
  });
  require_main();
})();
