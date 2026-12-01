/**
 * @name liepin_pure
 * @desc 猎聘净化
 * @author @axkrr
 * @update 2026-12-01
*/

const ENDPOINTS = [
    { path: "/api/com.liepin.cbp.baizhong.op.v2-show-4app", field: "data", value: "auto" },
    { path: "/api/com.liepin.pupa.home.recruitment-anti-fraud-popup", field: "data", value: "auto" },
    { path: "/api/com.liepin.cresume.behavior-expect.guide-popup", field: "data", value: "auto" }
];

const TRACKERS = [
    /^analytics\.oceanengine\.com$/,
    /^(apmplus\.volces\.com|statistic\.liepin\.com)$/
];

const HOSTS = ["api-ac.liepin.com", "api-wanda.liepin.com"];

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
            $done({});
            return;
        }

        const out = purify($request.url, $response.body);
        if (!out) { $done({}); return; }
        $done({ body: out });
    } catch (e) {
        $done({});
    }
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = { purify, ENDPOINTS };
}
