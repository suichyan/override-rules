/**
 * Stash 面板（Tile）与外部脚本源（`script-providers`）的声明式目录。
 */

import { CDN_URL } from "./endpoints";
import type { StashScriptProvider, StashTile } from "../types/clash";

/** Stash 客户端脚本的远端 CDN 基址。 */
const STASH_SCRIPTS_BASE = `${CDN_URL}/gh/suichyan/override-rules@main/stash`;

/** Stash 外部脚本源注册表。 */
export const STASH_SCRIPT_PROVIDERS = {
    "site-connectivity": {
        url: `${STASH_SCRIPTS_BASE}/tiles/connectivity.js`,
        interval: 86400,
    },
} satisfies Record<string, StashScriptProvider>;

/** 已注册的 Stash 脚本源名称。 */
type StashScriptProviderKey = keyof typeof STASH_SCRIPT_PROVIDERS;

/** 与 `STASH_SCRIPT_PROVIDERS` 强绑定的面板配置项，防止引用未注册的脚本名称。 */
type RegisteredStashTile = Omit<StashTile, "name"> & { name: StashScriptProviderKey };

/** Stash 首页展示的面板配置。 */
export const STASH_TILES: readonly RegisteredStashTile[] = [
    {
        name: "site-connectivity",
        interval: 600,
        title: "站点连通性",
        content: "正在检测...",
        icon: "network",
        backgroundColor: "#2563EB",
    },
];
