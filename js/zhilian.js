/**
 * @name zlzp
 * @desc 智联招聘净化
 * @author @axkrr
 * @update 2026-12-01
*/

const FEED_PROMO_TYPES = [4, 10];

const ENDPOINTS = [
    { path: "/operation/ad/bidMainPage", field: "data", value: null },
    { path: "/operation/ad/bannerBid", field: "data", value: null },
    { path: "/operation/ad/bidAdvertisingInformation", field: "data", value: null },
    { path: "/operation/ad/getAdRecommend", field: "data.adRecommendList", value: [] },
    { path: "/operation/ad/getAds", field: "data", value: "auto" },
    { path: "/operation/ad/getAdSpaceDeliveryInfo", field: "data", value: "auto" },
    { path: "/operation/commercialAd/listCommercialAd", field: "data.adList", value: [] },
    { path: "/adSlot/getAdvertisement", field: "data", value: "auto" },
    { path: "/operation-ad-slot/getAdvertisement", field: "data", value: "auto" },
    { path: "/adSlot/listPopup", field: "data", value: "auto" },
    { path: "/ad/adConfigs", field: "data", value: "auto" },
    { path: "/bdp/operation/getPopupInfo", field: "data.items", value: [] },
    { path: "/campusbusiness/campusNotice/getPriorPushMatchPositionNoticeInfo", field: "data", value: null },
    { path: "/campusaitool/aiChatSession/getCampusHomeButton", field: "data", value: null },
    { path: "/campusbusiness/campusAppHome/getCampusAppHomeTop", field: "data.topCompaniesCollectionDTO.companyList", value: [] }
];

const FEED_PATH = "/zqcontentimpl/homeRecommend/getHomeRecommendContents";

const NOTIFY_PATH = "/feedback/notify/listNotify";

const TRACKERS = [
    /^(cnlogs\.umeng\.com|cnlogs\.umengcloud\.com|resolve\.umeng\.com|utoken\.umeng\.com)$/,
    /^(c-gtc|c-hzgt2|sdk-open-phone)\.getui\.(net|com)$/,
    /^(ido|c-ido)\.gepush\.com$/,
    /^mpush-api\.aliyun\.com$/,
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

const HOSTS = ["cgate.zhaopin.com", "cgate.zhaopin.cn"];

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
    if (!s || !HOSTS.includes(s.host)) return null;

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

function filterFeed(url, body) {
    const s = splitUrl(url);
    if (!s || !HOSTS.includes(s.host) || s.path !== FEED_PATH) return null;

    const obj = parse(body);
    if (!obj || !obj.data || !Array.isArray(obj.data.templates)) return null;

    const src = obj.data.templates;
    const kept = src.filter((t) => {
        if (!t) return false;
        if (FEED_PROMO_TYPES.indexOf(t.type) > -1) return false;
        const banner = t.data && t.data.banner;
        if (Array.isArray(banner) && banner.length > 0) return false;
        return true;
    });
    if (kept.length === src.length) return null;

    obj.data.templates = kept;
    obj.data.total = kept.length;
    return JSON.stringify(obj);
}

function filterNotify(url, body) {
    const s = splitUrl(url);
    if (!s || !HOSTS.includes(s.host) || s.path !== NOTIFY_PATH) return null;

    const obj = parse(body);
    if (!obj || !obj.data || !Array.isArray(obj.data.list)) return null;

    const kept = obj.data.list.filter((it) => !(it && it.businessType === 2));
    if (kept.length === obj.data.list.length) return null;

    obj.data.list = kept;
    obj.data.unReadCount = kept.reduce((n, it) => n + ((it && it.unReadCount) || 0), 0);
    return JSON.stringify(obj);
}

(function main() {
    console.log("[智联招聘] 开始净化");
    try {
        const s = splitUrl($request.url);
        if (!s) { console.log("[智联招聘] URL解析失败"); $done({}); return; }

        // 必须204
        if (typeof $response === "undefined") {
            if (TRACKERS.some((t) => t.test(s.host))) {
                console.log("[智联招聘] 追踪域" + s.host + " 返回204");
                $done({ response: { status: 204, headers: { "Content-Length": "0" }, body: "" } });
                return;
            }
            for (const r of PUSH) {
                if (!r.re.test($request.url)) continue;
                const o = parse($request.body);
                if (!o) break;
                const out = r.run(o);
                if (out) { console.log("[智联招聘] 改写请求 " + s.path); $done({ body: JSON.stringify(out) }); return; }
                break;
            }
            console.log("[智联招聘] 请求未命中 " + s.path);
            $done({});
            return;
        }

        const out = purify($request.url, $response.body)
            || filterFeed($request.url, $response.body)
            || filterNotify($request.url, $response.body);
        if (!out) { console.log("[智联招聘] 响应未命中 " + s.path); $done({}); return; }
        console.log("[智联招聘] 已净化 " + s.path + " 长度" + out.length);
        $done({ body: out });
    } catch (e) {
        console.log("[智联招聘] 处理失败 " + e);
        $done({});
    } finally {
        console.log("[智联招聘] 结束");
    }
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = { purify, filterFeed, filterNotify, ENDPOINTS };
}
