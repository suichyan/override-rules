/**
 * 代理组图标的集中定义。
 *
 * 所有图标都通过 CDN 前缀拼接得到，变更图标或更换 CDN 只需修改此处。
 */

import { CDN_URL } from "./endpoints";

/** Koolson/Qure 彩色图标集。 */
const QURE = `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color`;

/** 本仓库自带图标。 */
const SELF = `${CDN_URL}/gh/powerfullz/override-rules@master/icons`;

/** shindgewongxj/WHATSINStash 图标集。 */
const STASH = `${CDN_URL}/gh/shindgewongxj/WHATSINStash@master/icon`;

/** 各代理组对应的图标 URL。 */
export const ICONS = {
    select: `${QURE}/Proxy.png`,
    manual: `${STASH}/select.png`,
    frontProxy: `${QURE}/Area.png`,
    landing: `${QURE}/Airport.png`,
    staticResources: `${QURE}/Cloudflare.png`,
    finance: `${SELF}/Nasdaq.png`,
    microsoft: `${SELF}/Microsoft_Copilot.png`,
    bilibili: `${QURE}/bilibili.png`,
    youtube: `${QURE}/YouTube.png`,
    telegram: `${SELF}/Telegram.png`,
    twitter: `${QURE}/Twitter.png`,
    ehentai: `${SELF}/Ehentai.png`,
    tailscale: `${SELF}/Tailscale.png`,
    final: `${QURE}/Final.png`,
    fallback: `${QURE}/Available_1.png`,
    lowCost: `${QURE}/Lab.png`,
    global: `${QURE}/Global.png`,
} as const;
