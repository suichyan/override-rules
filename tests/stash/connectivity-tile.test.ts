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
    argument?: string;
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
                    output: result,
                    calls,
                    guardDelays,
                    activeTimersCount: activeTimers.size,
                });
            },
        };

        if (options.argument !== undefined) {
            sandbox.$argument = options.argument;
        }

        vm.createContext(sandbox);
        // 在 VM 沙箱中执行本仓库的 Stash 面板脚本以验证运行时行为，代码来源受控
        // eslint-disable-next-line sonarjs/code-eval
        vm.runInContext(TILE_SCRIPT_CODE, sandbox, { filename: "connectivity.js" });
    });
}

describe("stash/tiles/connectivity.js", () => {
    it("默认 4 站点全部快速响应时输出绿色正常状态并校验请求参数", async () => {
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
        for (const call of calls) {
            assert.equal(call.request.timeout, 5);
            assert.equal(call.request["auto-cookie"], false);
            assert.equal(call.request["auto-redirect"], false);
        }

        assert.equal(activeTimersCount, 0);
        assert.equal(output.title, "站点连通性");
        assert.equal(output.icon, "checkmark.circle.fill");
        assert.equal(output.backgroundColor, "#16A34A");
        assert.equal(
            output.content,
            ["Baidu: 25ms", "Cloudflare: 65ms", "Google: 145ms", "GitHub: 255ms"].join("\n")
        );
    });

    it("全部连通但存在高于阈值的慢响应时输出琥珀色较慢告警", async () => {
        const { output } = await runTile({
            responder: (call) => ({
                delayMs: call.request.url.includes("github.com") ? 1050 : 20,
                response: { statusCode: 200 },
            }),
        });

        assert.equal(output.title, "站点连通性 · 较慢");
        assert.equal(output.icon, "exclamationmark.triangle.fill");
        assert.equal(output.backgroundColor, "#D97706");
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
        assert.equal(output.backgroundColor, "#D97706");
        assert.equal(
            output.content,
            ["Baidu: 20ms", "Cloudflare: 50ms", "Google: 超时", "GitHub: HTTP 403"].join("\n")
        );
    });

    it("全部站点失败时输出红色异常状态", async () => {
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
        assert.equal(output.backgroundColor, "#DC2626");
        assert.equal(
            output.content,
            ["Baidu: 超时", "Cloudflare: 失败", "Google: HTTP 502", "GitHub: 失败"].join("\n")
        );
    });

    it("支持通过 $argument 自定义标题、超时、慢阈值与站点列表并过滤非法条目", async () => {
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
        assert.equal(output.backgroundColor, "#D97706");
        assert.equal(output.content, ["API: 30ms", "OpenAI: 150ms"].join("\n"));
    });

    it("底层请求无回调时触发防御性定时器超时兜底", async () => {
        const { output, guardDelays } = await runTile({
            fastTimerDelay: true,
            responder: () => ({ hang: true }),
        });

        assert.deepEqual(guardDelays, [7000, 7000, 7000, 7000]);
        assert.equal(output.title, "站点连通性 · 异常");
        assert.equal(output.icon, "xmark.circle.fill");
        assert.equal(output.backgroundColor, "#DC2626");
        assert.equal(
            output.content,
            ["Baidu: 超时", "Cloudflare: 超时", "Google: 超时", "GitHub: 超时"].join("\n")
        );
    });
});
