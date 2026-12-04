/**
 * Stash 面板脚本：关键站点连通性与延迟检测。
 *
 * 通过 Stash `$httpClient` 并发探测国内直连基线与常用海外服务，
 * 按结果动态更新面板标题、内容、SF Symbols 图标与背景颜色。
 *
 * 可选 `$argument` 参数（以 `&` 分隔）：
 * - title: 自定义面板标题（默认 "站点连通性"）
 * - timeout: 单次请求超时时间，单位秒，范围 1~15（默认 5）
 * - slow: 慢响应告警阈值，单位毫秒，最小 50（默认 1000）
 * - sites: 自定义站点列表，逗号分隔，每项格式为 `名称|URL` 或 `名称|URL|method`
 */

(() => {
    "use strict";

    const DEFAULT_TITLE = "站点连通性";
    const DEFAULT_TIMEOUT_SEC = 5;
    const DEFAULT_SLOW_MS = 1000;

    const COLORS = {
        ok: "#16A34A",
        warn: "#D97706",
        fail: "#DC2626",
    };

    const ICONS = {
        ok: "checkmark.circle.fill",
        warn: "exclamationmark.triangle.fill",
        fail: "xmark.circle.fill",
    };

    const DEFAULT_SITES = [
        { name: "Baidu", url: "https://www.baidu.com", method: "head" },
        { name: "Cloudflare", url: "https://cp.cloudflare.com/generate_204", method: "get" },
        { name: "Google", url: "https://www.google.com/generate_204", method: "get" },
        { name: "GitHub", url: "https://github.com", method: "head" },
    ];

    function safeDecode(value) {
        try {
            return decodeURIComponent(value);
        } catch {
            return value;
        }
    }

    function parseRawArgument(rawArgument) {
        const params = Object.create(null);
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

    function parseTimeoutSec(rawValue) {
        if (!rawValue) return DEFAULT_TIMEOUT_SEC;
        const parsed = Number(rawValue);
        if (!Number.isFinite(parsed)) return DEFAULT_TIMEOUT_SEC;
        return Math.min(15, Math.max(1, parsed));
    }

    function parseSlowMs(rawValue) {
        if (!rawValue) return DEFAULT_SLOW_MS;
        const parsed = Number(rawValue);
        if (!Number.isFinite(parsed) || parsed < 50) return DEFAULT_SLOW_MS;
        return parsed;
    }

    function parseSingleSite(rawEntry) {
        const parts = rawEntry.split("|");
        if (parts.length < 2) return null;

        const name = parts[0].trim();
        const url = parts[1].trim();
        const rawMethod = (parts[2] ?? "head").trim().toLowerCase();
        const method = rawMethod === "get" ? "get" : "head";

        if (!name || !/^https?:\/\//i.test(url)) {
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
        const rawArgument = typeof $argument === "string" ? $argument : "";
        const params = parseRawArgument(rawArgument);
        const title = params.title || DEFAULT_TITLE;

        return {
            title,
            timeoutSec: parseTimeoutSec(params.timeout),
            slowMs: parseSlowMs(params.slow),
            sites: parseSites(params.sites),
        };
    }

    function classifyError(error) {
        const message = typeof error === "string" ? error : String(error ?? "");
        return /timeout|timed?\s*out|超时/i.test(message) ? "超时" : "失败";
    }

    function classifyHttpResponse(response, latency) {
        const rawStatus =
            response && typeof response === "object"
                ? (response.status ?? response.statusCode ?? 0)
                : 0;
        const status = Number(rawStatus);

        if (status >= 200 && status < 400) {
            return { ok: true, latency, detail: `${latency}ms` };
        }

        return {
            ok: false,
            latency: null,
            detail: status > 0 ? `HTTP ${status}` : "异常",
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
                finish({ ok: false, latency: null, detail: "超时" });
            },
            (timeoutSec + 2) * 1000
        );

        const onResponse = (error, response) => {
            if (error) {
                finish({ ok: false, latency: null, detail: classifyError(error) });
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
            finish({ ok: false, latency: null, detail: "失败" });
        }
    }

    function probeSite(site, timeoutSec) {
        return new Promise((resolve) => {
            dispatchHttpProbe(site, timeoutSec, resolve);
        });
    }

    function buildTileResult(results, options) {
        const content = results.map((item) => `${item.name}: ${item.detail}`).join("\n");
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
                backgroundColor: COLORS.warn,
            };
        }

        const hasSlowSite = okResults.some((item) => item.latency >= options.slowMs);
        if (hasSlowSite) {
            return {
                title: `${options.title} · 较慢`,
                content,
                icon: ICONS.warn,
                backgroundColor: COLORS.warn,
            };
        }

        return {
            title: options.title,
            content,
            icon: ICONS.ok,
            backgroundColor: COLORS.ok,
        };
    }

    const options = parseOptions();
    Promise.all(options.sites.map((site) => probeSite(site, options.timeoutSec)))
        .then((results) => {
            $done(buildTileResult(results, options));
        })
        .catch(() => {
            $done({
                title: `${options.title} · 异常`,
                content: "检测脚本执行失败",
                icon: ICONS.fail,
                backgroundColor: COLORS.fail,
            });
        });
})();
