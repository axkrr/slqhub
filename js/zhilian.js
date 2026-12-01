/**
 * @name zhilian_pure
 * @desc 智联招聘净化
 * @author @axkrr
 * @update 2026-12-01
*/

const ENDPOINTS = [
    { path: "/operation/ad/bidMainPage", field: "data", value: null },
    { path: "/operation/ad/bannerBid", field: "data", value: null },
    { path: "/operation/ad/bidAdvertisingInformation", field: "data", value: null },
    { path: "/operation/ad/getAdRecommend", field: "data.adRecommendList", value: [] },
    { path: "/operation/ad/getAds", field: "data", value: "auto" },
    { path: "/operation/ad/getAdSpaceDeliveryInfo", field: "data", value: "auto" },
    { path: "/adSlot/getAdvertisement", field: "data", value: "auto" },
    { path: "/operation-ad-slot/getAdvertisement", field: "data", value: "auto" },
    { path: "/adSlot/listPopup", field: "data", value: "auto" },
    { path: "/ad/adConfigs", field: "data", value: "auto" }
];

const NOTIFY_PATH = "/feedback/notify/listNotify";

const TRACKERS = [
    /^(cnlogs\.umeng\.com|cnlogs\.umengcloud\.com|resolve\.umeng\.com|utoken\.umeng\.com)$/,
    /^(c-gtc|c-hzgt2|sdk-open-phone)\.getui\.(net|com)$/,
    /^pro\.bugly\.qq\.com$/
];

const PUSH = [
    {
        re: /cgate\.zhaopin\.com\/msgPush\/register\/registerAppClient/,
        run: (o) => { if (!("deviceToken" in o)) return null; o.deviceToken = ""; return o; }
    },
    {
        re: /cgate\.zhaopin\.com\/cother\/moreV2\/saveAppPushStatus/,
        run: (o) => { if (!("status" in o)) return null; o.status = "0"; return o; }
    }
];

function splitUrl(url) {
    const m = /^https?:\/\/([^\/?#]+)([^?#]*)/.exec(url);
    if (!m) return null;
    return { host: m[1].split(":")[0], path: m[2] };
}

function parse(text) {
    if (typeof text !== "string" || !text) return null;
    const s = text.replace(/^\uFEFF/, "").trim();
    if (s.charAt(0) !== "{") return null;
    try { return JSON.parse(s); } catch (e) { return null; }
}

function locate(root, dotted) {
    const parts = dotted.split(".");
    let cur = root;
    for (let i = 0; i < parts.length - 1; i++) {
        if (!cur || typeof cur !== "object" || !(parts[i] in cur)) return null;
        cur = cur[parts[i]];
    }
    if (!cur || typeof cur !== "object") return null;
    const last = parts[parts.length - 1];
    if (!(last in cur)) return null;
    return { parent: cur, key: last };
}

function shape(original, value) {
    if (value === null) return null;
    if (Array.isArray(value)) return [];
    if (Array.isArray(original)) return [];
    if (original && typeof original === "object") return {};
    return null;
}

function purify(url, body) {
    const s = splitUrl(url);
    if (!s || s.host !== "cgate.zhaopin.com" && s.host !== "cgate.zhaopin.cn") return null;

    const ep = ENDPOINTS.find((x) => x.path === s.path);
    if (!ep) return null;

    const obj = parse(body);
    if (!obj) return null;

    const loc = locate(obj, ep.field);
    if (!loc) return null;

    const next = shape(loc.parent[loc.key], ep.value);
    if (next === loc.parent[loc.key]) return null;

    loc.parent[loc.key] = next;
    return JSON.stringify(obj);
}

function filterNotify(url, body) {
    const s = splitUrl(url);
    if (!s || s.host !== "cgate.zhaopin.com" && s.host !== "cgate.zhaopin.cn") return null;
    if (s.path !== NOTIFY_PATH) return null;

    const obj = parse(body);
    if (!obj || !obj.data || !Array.isArray(obj.data.list)) return null;

    const kept = obj.data.list.filter((it) => !(it && it.businessType === 2));
    if (kept.length === obj.data.list.length) return null;

    obj.data.list = kept;
    obj.data.unReadCount = kept.reduce((n, it) => n + ((it && it.unReadCount) || 0), 0);
    return JSON.stringify(obj);
}

(function main() {
    try {
        const s = splitUrl($request.url);
        if (!s) { $done({}); return; }

        // 必须204
        if (typeof $response === "undefined") {
            if (TRACKERS.some((t) => t.test(s.host))) {
                $done({ response: { status: 204, headers: { "Content-Length": "0" }, body: "" } });
                return;
            }
            for (const r of PUSH) {
                if (!r.re.test($request.url)) continue;
                const o = parse($request.body);
                if (!o) break;
                const out = r.run(o);
                if (out) { $done({ body: JSON.stringify(out) }); return; }
                break;
            }
            $done({});
            return;
        }

        const out = purify($request.url, $response.body) || filterNotify($request.url, $response.body);
        if (!out) { $done({}); return; }
        $done({ body: out });
    } catch (e) {
        $done({});
    }
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = { purify, filterNotify, ENDPOINTS };
}
