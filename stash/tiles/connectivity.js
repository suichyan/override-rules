/**
 * Stash 面板脚本：关键站点连通性与延迟检测。
 *
 * 通过 Stash `$httpClient` 探测指定站点或默认站点列表，
 * 支持单站点折叠面板模式（通过 `$argument` 传入 `url`）以及多站点聚合模式。
 *
 * 可选 `$argument` 参数（以 `&` 分隔）：
 * - url: 单站点探测 URL（传入合法 http/https 地址时启用单站点模式，保留面板图标与跳转链接）
 * - method: 单站点请求方法，支持 head / get（默认 head）
 * - title: 自定义面板标题（单站点模式下为空时不覆盖 YAML 中的标题）
 * - timeout: 单次请求超时时间，单位秒，范围 1~15（默认 5）
 * - fast: 流畅响应阈值，单位毫秒，最小 10（默认 300）
 * - slow: 慢响应告警阈值，单位毫秒，不小于 fast 与 50（默认 1000）
 * - sites: 多站点模式自定义站点列表，逗号分隔，每项格式为 `名称|URL` 或 `名称|URL|method`
 */

(() => {
    "use strict";

    const DEFAULT_TITLE = "站点连通性";
    const DEFAULT_TIMEOUT_SEC = 5;
    const DEFAULT_FAST_MS = 300;
    const DEFAULT_SLOW_MS = 1000;
    const HTTP_URL_REGEX = /^https?:\/\//i;

    const COLORS = {
        fast: "#2E8B57",
        normal: "#3A7CA5",
        slow: "#D49017",
        fail: "#C94A4A",
    };

    const ICONS = {
        ok: "network.badge.shield.half.filled",
        warn: "exclamationmark.triangle.fill",
        fail: "xmark.circle.fill",
    };

    const DEFAULT_SITES = [
        { name: "Baidu", url: "https://www.baidu.com", method: "head" },
        { name: "Cloudflare", url: "https://cp.cloudflare.com/generate_204", method: "get" },
        { name: "Google", url: "https://www.google.com/generate_204", method: "get" },
        { name: "GitHub", url: "https://github.com", method: "head" },
    ];

    const SITE_PRESETS = {
        "connectivity-baidu": { name: "Baidu", url: "https://www.baidu.com", method: "head" },
        "connectivity-cloudflare": {
            name: "Cloudflare",
            url: "https://cp.cloudflare.com/generate_204",
            method: "get",
        },
        "connectivity-google": {
            name: "Google",
            url: "https://www.google.com/generate_204",
            method: "get",
        },
        "connectivity-github": { name: "GitHub", url: "https://github.com", method: "head" },
    };

    function safeDecode(value) {
        try {
            return decodeURIComponent(value);
        } catch {
            return value;
        }
    }

    function parseArgumentObject(rawArgument, params) {
        for (const key of Object.keys(rawArgument)) {
            const val = rawArgument[key];
            if (val !== undefined && val !== null) {
                params[key] = String(val).trim();
            }
        }
        return params;
    }

    function parseRawArgument(rawArgument) {
        const params = Object.create(null);
        if (rawArgument && typeof rawArgument === "object" && !Array.isArray(rawArgument)) {
            return parseArgumentObject(rawArgument, params);
        }
        if (typeof rawArgument !== "string" || !rawArgument.trim()) {
            return params;
        }

        for (const segment of rawArgument.split("&")) {
            const eqIndex = segment.indexOf("=");
            if (eqIndex <= 0) continue;

            const key = safeDecode(segment.slice(0, eqIndex)).trim();
            const value = safeDecode(segment.slice(eqIndex + 1)).trim();
            if (key) {
                params[key] = value;
            }
        }

        return params;
    }

    function resolveScriptPreset() {
        if (typeof $script !== "object" || $script === null || typeof $script.name !== "string") {
            return null;
        }
        const key = $script.name.trim().toLowerCase();
        return Object.prototype.hasOwnProperty.call(SITE_PRESETS, key) ? SITE_PRESETS[key] : null;
    }

    function parseTimeoutSec(rawValue) {
        if (!rawValue) return DEFAULT_TIMEOUT_SEC;
        const parsed = Number(rawValue);
        if (!Number.isFinite(parsed)) return DEFAULT_TIMEOUT_SEC;
        return Math.min(15, Math.max(1, parsed));
    }

    function parseFastMs(rawValue) {
        if (!rawValue) return DEFAULT_FAST_MS;
        const parsed = Number(rawValue);
        if (!Number.isFinite(parsed) || parsed < 10) return DEFAULT_FAST_MS;
        return parsed;
    }

    function parseSlowMs(rawValue, minSlow, fallback) {
        if (!rawValue) return fallback;
        const parsed = Number(rawValue);
        if (!Number.isFinite(parsed) || parsed < minSlow) return fallback;
        return parsed;
    }

    function normalizeMethod(rawMethod) {
        return (rawMethod ?? "head").trim().toLowerCase() === "get" ? "get" : "head";
    }

    function parseSingleSite(rawEntry) {
        const parts = rawEntry.split("|");
        if (parts.length < 2) return null;

        const name = parts[0].trim();
        const url = parts[1].trim();
        const method = normalizeMethod(parts[2]);

        if (!name || !HTTP_URL_REGEX.test(url)) {
            return null;
        }

        return { name, url, method };
    }

    function parseSites(rawValue) {
        if (!rawValue) return DEFAULT_SITES;

        const parsed = [];
        for (const entry of rawValue.split(",")) {
            const site = parseSingleSite(entry);
            if (site) {
                parsed.push(site);
            }
        }

        return parsed.length > 0 ? parsed : DEFAULT_SITES;
    }

    function parseOptions() {
        const rawArgument = typeof $argument !== "undefined" ? $argument : "";
        const params = parseRawArgument(rawArgument);
        const timeoutSec = parseTimeoutSec(params.timeout);
        const parsedFastMs = parseFastMs(params.fast);
        const minSlow = params.fast ? Math.max(50, parsedFastMs) : 50;
        const slowFallback = Math.max(DEFAULT_SLOW_MS, parsedFastMs);
        const slowMs = parseSlowMs(params.slow, minSlow, slowFallback);
        const fastMs = Math.min(parsedFastMs, slowMs);

        if (params.url && HTTP_URL_REGEX.test(params.url)) {
            const title = params.title || "";
            return {
                mode: "single",
                title,
                timeoutSec,
                fastMs,
                slowMs,
                site: {
                    name: title,
                    url: params.url,
                    method: normalizeMethod(params.method),
                },
            };
        }

        const preset = resolveScriptPreset();
        if (preset) {
            const title = params.title || "";
            return {
                mode: "single",
                title,
                timeoutSec,
                fastMs,
                slowMs,
                site: {
                    name: title,
                    url: preset.url,
                    method: params.method ? normalizeMethod(params.method) : preset.method,
                },
            };
        }

        return {
            mode: "multi",
            title: params.title || DEFAULT_TITLE,
            timeoutSec,
            fastMs,
            slowMs,
            sites: parseSites(params.sites),
        };
    }

    function classifyError(error) {
        const message = typeof error === "string" ? error : String(error ?? "");
        const kind = /timeout|timed?\s*out|超时/i.test(message) ? "timeout" : "error";
        return { ok: false, kind, latency: null, status: 0 };
    }

    function classifyHttpResponse(response, latency) {
        const rawStatus =
            response && typeof response === "object"
                ? (response.status ?? response.statusCode ?? 0)
                : 0;
        const status = Number(rawStatus);

        if (status >= 200 && status < 400) {
            return { ok: true, kind: "ok", latency, status };
        }

        return {
            ok: false,
            kind: status > 0 ? "http" : "invalid",
            latency: null,
            status,
        };
    }

    function dispatchHttpProbe(site, timeoutSec, onResult) {
        const startedAt = Date.now();
        const request = {
            url: site.url,
            timeout: timeoutSec,
            "auto-cookie": false,
            "auto-redirect": false,
        };
        let settled = false;
        let guardTimer = null;

        const finish = (outcome) => {
            if (settled) return;
            settled = true;
            if (guardTimer !== null) {
                clearTimeout(guardTimer);
            }
            onResult({ name: site.name, ...outcome });
        };

        guardTimer = setTimeout(
            () => {
                finish({ ok: false, kind: "timeout", latency: null, status: 0 });
            },
            (timeoutSec + 2) * 1000
        );

        const onResponse = (error, response) => {
            if (error) {
                finish(classifyError(error));
                return;
            }
            const latency = Math.max(0, Date.now() - startedAt);
            finish(classifyHttpResponse(response, latency));
        };

        try {
            if (site.method === "get") {
                $httpClient.get(request, onResponse);
            } else {
                $httpClient.head(request, onResponse);
            }
        } catch {
            finish({ ok: false, kind: "error", latency: null, status: 0 });
        }
    }

    function probeSite(site, timeoutSec) {
        return new Promise((resolve) => {
            dispatchHttpProbe(site, timeoutSec, resolve);
        });
    }

    function formatSingleFailure(result) {
        if (result.kind === "timeout") return "连接超时";
        if (result.kind === "http") return `HTTP ${result.status}`;
        if (result.kind === "invalid") return "响应异常";
        return "连接失败";
    }

    function buildSingleTileResult(result, options) {
        const titlePatch = options.title ? { title: options.title } : {};

        if (!result.ok) {
            return {
                ...titlePatch,
                content: formatSingleFailure(result),
                backgroundColor: COLORS.fail,
            };
        }

        if (result.latency < options.fastMs) {
            return {
                ...titlePatch,
                content: `${result.latency}ms · 流畅`,
                backgroundColor: COLORS.fast,
            };
        }

        if (result.latency < options.slowMs) {
            return {
                ...titlePatch,
                content: `${result.latency}ms · 正常`,
                backgroundColor: COLORS.normal,
            };
        }

        return {
            ...titlePatch,
            content: `${result.latency}ms · 较慢`,
            backgroundColor: COLORS.slow,
        };
    }

    function formatMultiDetail(result) {
        if (result.ok) return `${result.latency}ms`;
        if (result.kind === "timeout") return "超时";
        if (result.kind === "http") return `HTTP ${result.status}`;
        if (result.kind === "invalid") return "异常";
        return "失败";
    }

    function buildMultiTileResult(results, options) {
        const content = results
            .map((item) => `${item.name}: ${formatMultiDetail(item)}`)
            .join("\n");
        const okResults = results.filter((item) => item.ok);
        const okCount = okResults.length;

        if (okCount === 0) {
            return {
                title: `${options.title} · 异常`,
                content,
                icon: ICONS.fail,
                backgroundColor: COLORS.fail,
            };
        }

        if (okCount < results.length) {
            return {
                title: `${options.title} (${okCount}/${results.length})`,
                content,
                icon: ICONS.warn,
                backgroundColor: COLORS.slow,
            };
        }

        const hasSlowSite = okResults.some((item) => item.latency >= options.slowMs);
        if (hasSlowSite) {
            return {
                title: `${options.title} · 较慢`,
                content,
                icon: ICONS.warn,
                backgroundColor: COLORS.slow,
            };
        }

        return {
            title: options.title,
            content,
            icon: ICONS.ok,
            backgroundColor: COLORS.fast,
        };
    }

    const options = parseOptions();

    if (options.mode === "single") {
        probeSite(options.site, options.timeoutSec)
            .then((result) => {
                $done(buildSingleTileResult(result, options));
            })
            .catch(() => {
                $done({
                    ...(options.title ? { title: options.title } : {}),
                    content: "脚本异常",
                    backgroundColor: COLORS.fail,
                });
            });
    } else {
        Promise.all(options.sites.map((site) => probeSite(site, options.timeoutSec)))
            .then((results) => {
                $done(buildMultiTileResult(results, options));
            })
            .catch(() => {
                $done({
                    title: `${options.title} · 异常`,
                    content: "检测脚本执行失败",
                    icon: ICONS.fail,
                    backgroundColor: COLORS.fail,
                });
            });
    }
})();
