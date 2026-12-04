import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";

interface HttpClientRequest {
    url: string;
    timeout?: number;
    "auto-cookie"?: boolean;
    "auto-redirect"?: boolean;
}

interface HttpClientResponse {
    status?: number;
    statusCode?: number;
}

type HttpClientCallback = (
    error: unknown,
    response: HttpClientResponse | null,
    data?: string
) => void;

interface TileOutput {
    title?: string;
    content?: string;
    icon?: string;
    backgroundColor?: string;
    url?: string;
}

interface ProbeCall {
    method: "get" | "head";
    request: HttpClientRequest;
}

interface MockOutcome {
    delayMs?: number;
    error?: unknown;
    response?: HttpClientResponse | null;
    hang?: boolean;
    throwSync?: Error;
}

interface RunTileOptions {
    argument?: string | Record<string, unknown>;
    scriptName?: string;
    responder: (call: ProbeCall) => MockOutcome;
    fastTimerDelay?: boolean;
}

interface RunTileResult {
    output: TileOutput;
    calls: ProbeCall[];
    guardDelays: number[];
    activeTimersCount: number;
}

const TILE_SCRIPT_PATH = path.resolve("stash/tiles/connectivity.js");
const TILE_SCRIPT_CODE = fs.readFileSync(TILE_SCRIPT_PATH, "utf-8");

function createFakeDate(getNow: () => number): typeof Date {
    return Object.assign(
        function (...args: unknown[]) {
            return Reflect.construct(Date, args) as Date;
        },
        { now: getNow }
    ) as unknown as typeof Date;
}

async function runTile(options: RunTileOptions): Promise<RunTileResult> {
    let now = 1_700_000_000_000;
    const calls: ProbeCall[] = [];
    const guardDelays: number[] = [];
    const activeTimers = new Map<number, ReturnType<typeof setTimeout>>();
    let nextTimerId = 1;

    const fakeSetTimeout = (callback: (...args: unknown[]) => void, delay?: number): number => {
        const id = nextTimerId++;
        guardDelays.push(delay ?? 0);
        const actualDelay = options.fastTimerDelay ? 0 : (delay ?? 0);
        const timer = setTimeout(() => {
            activeTimers.delete(id);
            callback();
        }, actualDelay);
        activeTimers.set(id, timer);
        return id;
    };

    const fakeClearTimeout = (id?: number): void => {
        if (typeof id !== "number") return;
        const timer = activeTimers.get(id);
        if (timer !== undefined) {
            clearTimeout(timer);
            activeTimers.delete(id);
        }
    };

    return await new Promise<RunTileResult>((resolve) => {
        const handleProbe = (
            method: "get" | "head",
            request: HttpClientRequest,
            callback: HttpClientCallback
        ): void => {
            const call: ProbeCall = { method, request };
            calls.push(call);
            const outcome = options.responder(call);
            if (outcome.throwSync) {
                throw outcome.throwSync;
            }
            if (outcome.hang) {
                return;
            }
            queueMicrotask(() => {
                now += outcome.delayMs ?? 0;
                callback(outcome.error ?? null, outcome.response ?? null, "");
            });
        };

        const $httpClient = {
            get(this: unknown, request: HttpClientRequest, callback: HttpClientCallback) {
                assert.equal(this, $httpClient);
                handleProbe("get", request, callback);
            },
            head(this: unknown, request: HttpClientRequest, callback: HttpClientCallback) {
                assert.equal(this, $httpClient);
                handleProbe("head", request, callback);
            },
        };

        const sandbox: Record<string, unknown> = {
            Date: createFakeDate(() => now),
            Promise,
            setTimeout: fakeSetTimeout,
            clearTimeout: fakeClearTimeout,
            console,
            $httpClient,
            $done: (result: TileOutput) => {
                for (const timer of activeTimers.values()) {
                    clearTimeout(timer);
                }
                resolve({
                    output: { ...result },
                    calls,
                    guardDelays,
                    activeTimersCount: activeTimers.size,
                });
            },
        };

        if (options.argument !== undefined) {
            sandbox.$argument = options.argument;
        }
        if (options.scriptName !== undefined) {
            sandbox.$script = { name: options.scriptName, type: "tile" };
        }

        vm.createContext(sandbox);
        // 在 VM 沙箱中执行本仓库的 Stash 面板脚本以验证运行时行为，代码来源受控
        // eslint-disable-next-line sonarjs/code-eval
        vm.runInContext(TILE_SCRIPT_CODE, sandbox, { filename: "connectivity.js" });
    });
}

describe("stash/tiles/connectivity.js - 单站点折叠面板模式", () => {
    it("流畅响应（< 300ms）时返回翡翠绿并保留原有图标、标题与跳转链接", async () => {
        const { output, calls, activeTimersCount } = await runTile({
            argument: "url=https://www.baidu.com&method=head",
            responder: () => ({ delayMs: 25, response: { status: 200 } }),
        });

        assert.equal(calls.length, 1);
        assert.equal(calls[0].method, "head");
        assert.equal(calls[0].request.url, "https://www.baidu.com");
        assert.equal(calls[0].request.timeout, 5);
        assert.equal(calls[0].request["auto-cookie"], false);
        assert.equal(calls[0].request["auto-redirect"], false);
        assert.equal(activeTimersCount, 0);
        assert.deepEqual(output, {
            content: "25ms · 流畅",
            backgroundColor: "#2E8B57",
        });
        assert.equal("icon" in output, false);
        assert.equal("title" in output, false);
        assert.equal("url" in output, false);
    });

    it("正常响应（300~999ms）时返回钢青蓝与 GET 请求参数", async () => {
        const { output, calls } = await runTile({
            argument: "url=https://www.google.com/generate_204&method=get",
            responder: () => ({ delayMs: 420, response: { status: 204 } }),
        });

        assert.equal(calls[0].method, "get");
        assert.equal(calls[0].request.url, "https://www.google.com/generate_204");
        assert.deepEqual(output, {
            content: "420ms · 正常",
            backgroundColor: "#3A7CA5",
        });
    });

    it("慢响应（>= 1000ms）时返回暖琥珀告警", async () => {
        const { output } = await runTile({
            argument: "url=https://github.com&method=head",
            responder: () => ({ delayMs: 1200, response: { statusCode: 200 } }),
        });

        assert.deepEqual(output, {
            content: "1200ms · 较慢",
            backgroundColor: "#D49017",
        });
    });

    it("超时、网络失败、非 2xx/3xx 状态码与异常响应时输出对应中文状态与深红底色", async () => {
        const cases: Array<{ outcome: MockOutcome; expectedContent: string }> = [
            { outcome: { error: "Request timed out" }, expectedContent: "连接超时" },
            { outcome: { error: "network unreachable" }, expectedContent: "连接失败" },
            { outcome: { response: { status: 403 } }, expectedContent: "HTTP 403" },
            { outcome: { response: null }, expectedContent: "响应异常" },
            { outcome: { throwSync: new Error("bridge error") }, expectedContent: "连接失败" },
        ];

        for (const testCase of cases) {
            const { output } = await runTile({
                argument: "url=https://cp.cloudflare.com/generate_204&method=get",
                responder: () => testCase.outcome,
            });
            assert.deepEqual(output, {
                content: testCase.expectedContent,
                backgroundColor: "#C94A4A",
            });
        }
    });

    it("显式传入 title、fast、slow、timeout 时应用自定义阈值并在输出中包含标题", async () => {
        const { output, calls } = await runTile({
            argument: "title=自定义节点&url=https://github.com&timeout=2&fast=100&slow=500",
            responder: () => ({ delayMs: 180, response: { status: 200 } }),
        });

        assert.equal(calls[0].method, "head");
        assert.equal(calls[0].request.timeout, 2);
        assert.deepEqual(output, {
            title: "自定义节点",
            content: "180ms · 正常",
            backgroundColor: "#3A7CA5",
        });
    });

    it("单站点模式下底层请求无回调时触发防御性定时器超时兜底", async () => {
        const { output, guardDelays } = await runTile({
            argument: "url=https://github.com",
            fastTimerDelay: true,
            responder: () => ({ hang: true }),
        });

        assert.deepEqual(guardDelays, [7000]);
        assert.deepEqual(output, {
            content: "连接超时",
            backgroundColor: "#C94A4A",
        });
    });

    it("未传 $argument 时按 $script.name 预设自动进入单站点折叠模式", async () => {
        const expectedPresets = [
            {
                scriptName: "Connectivity-Baidu",
                method: "head",
                url: "https://www.baidu.com",
            },
            {
                scriptName: "Connectivity-Cloudflare",
                method: "get",
                url: "https://cp.cloudflare.com/generate_204",
            },
            {
                scriptName: "Connectivity-Google",
                method: "get",
                url: "https://www.google.com/generate_204",
            },
            {
                scriptName: "Connectivity-GitHub",
                method: "head",
                url: "https://github.com",
            },
        ] as const;

        for (const preset of expectedPresets) {
            const { output, calls } = await runTile({
                scriptName: preset.scriptName,
                responder: () => ({ delayMs: 45, response: { status: 204 } }),
            });

            assert.equal(calls.length, 1);
            assert.equal(calls[0].method, preset.method);
            assert.equal(calls[0].request.url, preset.url);
            assert.deepEqual(output, {
                content: "45ms · 流畅",
                backgroundColor: "#2E8B57",
            });
            assert.equal("title" in output, false);
            assert.equal("icon" in output, false);
            assert.equal("url" in output, false);
        }
    });

    it("支持对象形式的 $argument 传参", async () => {
        const { output, calls } = await runTile({
            argument: { url: "https://github.com", method: "head", fast: 200 },
            responder: () => ({ delayMs: 120, response: { status: 200 } }),
        });

        assert.equal(calls.length, 1);
        assert.equal(calls[0].method, "head");
        assert.equal(calls[0].request.url, "https://github.com");
        assert.deepEqual(output, {
            content: "120ms · 流畅",
            backgroundColor: "#2E8B57",
        });
    });
});

describe("stash/tiles/connectivity.js - 多站点聚合兼容模式", () => {
    it("默认 4 站点全部快速响应时输出翡翠绿与 SF Symbol 图标", async () => {
        const latencies: Record<string, number> = {
            "https://www.baidu.com": 25,
            "https://cp.cloudflare.com/generate_204": 40,
            "https://www.google.com/generate_204": 80,
            "https://github.com": 110,
        };

        const { output, calls, activeTimersCount } = await runTile({
            responder: (call) => ({
                delayMs: latencies[call.request.url],
                response: { status: call.request.url.includes("generate_204") ? 204 : 200 },
            }),
        });

        assert.equal(calls.length, 4);
        assert.deepEqual(
            calls.map((call) => [call.method, call.request.url]),
            [
                ["head", "https://www.baidu.com"],
                ["get", "https://cp.cloudflare.com/generate_204"],
                ["get", "https://www.google.com/generate_204"],
                ["head", "https://github.com"],
            ]
        );
        assert.equal(activeTimersCount, 0);
        assert.equal(output.title, "站点连通性");
        assert.equal(output.icon, "network.badge.shield.half.filled");
        assert.equal(output.backgroundColor, "#2E8B57");
        assert.equal(
            output.content,
            ["Baidu: 25ms", "Cloudflare: 65ms", "Google: 145ms", "GitHub: 255ms"].join("\n")
        );
    });

    it("全部连通但存在高于阈值的慢响应时输出暖琥珀较慢告警", async () => {
        const { output } = await runTile({
            responder: (call) => ({
                delayMs: call.request.url.includes("github.com") ? 1050 : 20,
                response: { statusCode: 200 },
            }),
        });

        assert.equal(output.title, "站点连通性 · 较慢");
        assert.equal(output.icon, "exclamationmark.triangle.fill");
        assert.equal(output.backgroundColor, "#D49017");
        assert.match(output.content ?? "", /GitHub: \d+ms/);
    });

    it("部分站点超时或返回异常状态码时统计可用数量并标注失败原因", async () => {
        const { output } = await runTile({
            responder: (call) => {
                if (call.request.url.includes("baidu.com")) {
                    return { delayMs: 20, response: { status: 200 } };
                }
                if (call.request.url.includes("cloudflare.com")) {
                    return { delayMs: 30, response: { status: 204 } };
                }
                if (call.request.url.includes("google.com")) {
                    return { error: "Request timed out" };
                }
                return { response: { status: 403 } };
            },
        });

        assert.equal(output.title, "站点连通性 (2/4)");
        assert.equal(output.icon, "exclamationmark.triangle.fill");
        assert.equal(output.backgroundColor, "#D49017");
        assert.equal(
            output.content,
            ["Baidu: 20ms", "Cloudflare: 50ms", "Google: 超时", "GitHub: HTTP 403"].join("\n")
        );
    });

    it("全部站点失败时输出深红异常状态", async () => {
        const { output } = await runTile({
            responder: (call) => {
                if (call.request.url.includes("baidu.com")) {
                    return { error: "请求超时" };
                }
                if (call.request.url.includes("cloudflare.com")) {
                    return { error: "network unreachable" };
                }
                if (call.request.url.includes("google.com")) {
                    return { response: { status: 502 } };
                }
                return { throwSync: new Error("bridge error") };
            },
        });

        assert.equal(output.title, "站点连通性 · 异常");
        assert.equal(output.icon, "xmark.circle.fill");
        assert.equal(output.backgroundColor, "#C94A4A");
        assert.equal(
            output.content,
            ["Baidu: 超时", "Cloudflare: 失败", "Google: HTTP 502", "GitHub: 失败"].join("\n")
        );
    });

    it("支持通过 $argument 自定义 sites 列表并过滤非法条目", async () => {
        const { output, calls } = await runTile({
            argument:
                "title=自定义检测&timeout=2&slow=100&sites=API|https://example.com/health?v=1,Bad|ftp://example.com,OpenAI|https://chatgpt.com|GET,NoUrl",
            responder: (call) => ({
                delayMs: call.request.url.includes("chatgpt.com") ? 120 : 30,
                response: { status: 200 },
            }),
        });

        assert.equal(calls.length, 2);
        assert.deepEqual(
            calls.map((call) => [call.method, call.request.url, call.request.timeout]),
            [
                ["head", "https://example.com/health?v=1", 2],
                ["get", "https://chatgpt.com", 2],
            ]
        );
        assert.equal(output.title, "自定义检测 · 较慢");
        assert.equal(output.icon, "exclamationmark.triangle.fill");
        assert.equal(output.backgroundColor, "#D49017");
        assert.equal(output.content, ["API: 30ms", "OpenAI: 150ms"].join("\n"));
    });

    it("多站点模式下底层请求无回调时触发防御性定时器超时兜底", async () => {
        const { output, guardDelays } = await runTile({
            fastTimerDelay: true,
            responder: () => ({ hang: true }),
        });

        assert.deepEqual(guardDelays, [7000, 7000, 7000, 7000]);
        assert.equal(output.title, "站点连通性 · 异常");
        assert.equal(output.icon, "xmark.circle.fill");
        assert.equal(output.backgroundColor, "#C94A4A");
        assert.equal(
            output.content,
            ["Baidu: 超时", "Cloudflare: 超时", "Google: 超时", "GitHub: 超时"].join("\n")
        );
    });
});
