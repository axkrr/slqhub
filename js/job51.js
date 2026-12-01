/**
 * @name job51_pure
 * @desc 前程无忧净化
 * @author @axkrr
 * @update 2026-12-01
*/

const ENDPOINTS = [
    { path: "/api/market/get_launch.php", field: "resultbody.person", value: [] },
    { path: "/api/market/adtrace.php", field: "resultbody", value: "auto" },
    { path: "/launch-hub/open/noauth/popUp/getHomePagePopUp", field: "resultbody", value: "auto" },
    { path: "/launch-hub/open/noauth/popUp/checkPopUpCondition", field: "resultbody.popUpFlag", value: false },
    { path: "/open/operation/get/banner-list", field: "resultbody.banners", value: [] },
    { path: "/open/operation/get/latest/banner-list", field: "resultbody.banners", value: [] },
    { path: "/launch-hub/open/noauth/bcop/getPreloadPageUrls", field: "resultbody", value: "auto" },
    { path: "/open/51job-activities/secJob/queryTempPromoteV2", field: "resultbody", value: "auto" }
];

const ASSISTANT_PATH = "/open/user-push/assistant/im-page/query";

const PROMO_MSG = /vip_upgrade|reward_notice|right_open|user_task_job_report|attention_zone|_coin_|promotion|activity/i;

const TRACKERS = [
    /^(scdata\.51job\.com|scdata\.51jobapp\.com)$/,
    /^(c-gtc|c-hzgt2|sdk-open-phone)\.getui\.(net|com)$/
];

const PUSH = [
    {
        re: /51jobapp\.com\/open\/(noauth\/user-setting|hr\/setting)\/push\/switch/,
        run: (o) => { if (!("phoneSystemSwitch" in o)) return null; o.phoneSystemSwitch = "0"; return o; }
    }
];

const HOSTS = ["cupid.51jobapp.com", "appapi.51jobapp.com"];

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
    if (typeof value === "boolean") return value;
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

function filterAssistant(url, body) {
    const s = splitUrl(url);
    if (!s || !HOSTS.includes(s.host) || s.path !== ASSISTANT_PATH) return null;

    const obj = parse(body);
    if (!obj || !obj.resultbody || !Array.isArray(obj.resultbody.unReadMsgPool)) return null;

    const src = obj.resultbody.unReadMsgPool;
    const kept = src.filter((it) => it && !PROMO_MSG.test(String(it.msgType || "")));
    if (kept.length === src.length) return null;

    obj.resultbody.unReadMsgPool = kept;
    obj.resultbody.msgNum = kept.length;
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

        const out = purify($request.url, $response.body) || filterAssistant($request.url, $response.body);
        if (!out) { $done({}); return; }
        $done({ body: out });
    } catch (e) {
        $done({});
    }
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = { purify, filterAssistant, ENDPOINTS };
}