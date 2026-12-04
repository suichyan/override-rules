/**
 * Stash 面板（Tile）与外部脚本源（`script-providers`）的声明式目录。
 */

import { CDN_URL } from "./endpoints";
import type { StashScriptProvider, StashTile } from "../types/clash";

/** Stash 客户端脚本的远端 CDN 基址。 */
const STASH_SCRIPTS_BASE = `${CDN_URL}/gh/suichyan/override-rules@main/stash`;

/** 关键站点连通性检测脚本 URL（附带 ?v=2 触发 Stash 刷新本地 24h 脚本缓存）。 */
const CONNECTIVITY_SCRIPT_URL = `${STASH_SCRIPTS_BASE}/tiles/connectivity.js?v=2`;

/** Koolson/Qure 纯白透明图标集（108x108 PNG，适配彩色卡片底色）。 */
const QURE_WHITE = `${CDN_URL}/gh/Koolson/Qure@master/IconSet`;

/** Orz-3/mini 纯白透明图标集。 */
const ORZ3_ALPHA = `${CDN_URL}/gh/Orz-3/mini@master/Alpha`;

/** 默认折叠面板背景色（与 Stash 官方示例一致）。 */
const DEFAULT_TILE_BG = "#663399";

/** Stash 外部脚本源注册表。 */
export const STASH_SCRIPT_PROVIDERS = {
    "Connectivity-Baidu": {
        url: CONNECTIVITY_SCRIPT_URL,
        interval: 86400,
    },
    "Connectivity-Cloudflare": {
        url: CONNECTIVITY_SCRIPT_URL,
        interval: 86400,
    },
    "Connectivity-Google": {
        url: CONNECTIVITY_SCRIPT_URL,
        interval: 86400,
    },
    "Connectivity-GitHub": {
        url: CONNECTIVITY_SCRIPT_URL,
        interval: 86400,
    },
} satisfies Record<string, StashScriptProvider>;

/** 已注册的 Stash 脚本源名称。 */
type StashScriptProviderKey = keyof typeof STASH_SCRIPT_PROVIDERS;

/** 与 `STASH_SCRIPT_PROVIDERS` 强绑定的面板配置项，防止引用未注册的脚本名称。 */
type RegisteredStashTile = Omit<StashTile, "name"> & { name: StashScriptProviderKey };

/** Stash 第三方服务折叠面板配置（4 个关键站点独立卡片）。 */
export const STASH_TILES: readonly RegisteredStashTile[] = [
    {
        name: "Connectivity-Baidu",
        interval: 600,
        title: "Baidu",
        content: "检测中...",
        icon: `${ORZ3_ALPHA}/baidu.png`,
        backgroundColor: DEFAULT_TILE_BG,
        url: "https://www.baidu.com",
        argument: "url=https://www.baidu.com&method=head",
        collapsed: true,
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
        collapsed: true,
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
        collapsed: true,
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
        collapsed: true,
    },
];
