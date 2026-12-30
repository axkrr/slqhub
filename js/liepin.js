/**
 * @name liepin
 * @desc 猎聘净化
 * @author @axkrr
 * @update 2026-12-30
*/

const ENDPOINTS = [
    { path: "/api/com.liepin.cbp.baizhong.op.v2-show-4app", field: "data", value: "auto" },
    { path: "/api/com.liepin.cbp.baizhong.op.v2-show-4pc", field: "data", value: "auto" },
    { path: "/api/com.liepin.pupa.home.recruitment-anti-fraud-popup", field: "data", value: "auto" },
    { path: "/api/com.liepin.cresume.behavior-expect.guide-popup", field: "data", value: "auto" },
    { path: "/api/com.liepin.cbff.mine.home-page", field: "data.goldCardBanner", value: null },
    { path: "/api/com.liepin.cbff.mine.home-page", field: "data.userNameBanner", value: null },
    { path: "/api/com.liepin.cbff.mine.home-page", field: "data.userCardRight", value: null },
    { path: "/api/com.liepin.cbff.mine.home-page", field: "data.jobMust", value: null },
    { path: "/api/com.liepin.cbff.mine.home-page", field: "data.careerAccelerator", value: null },
    { path: "/api/com.liepin.cbff.mine.home-page", field: "data.bottomConfig2", value: [] }
];

// 只关营销项
const PROMO_SWITCHES = [
    "tw_userc_job_notice_flag",
    "tw_userc_activities_notice_flag",
    "tw_userc_broadcast_notice_flag",
    "tw_userc_job_want_notice_flag"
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
    if (Array.isArray(value)) return [];
    if (Array.isArray(original)) return [];
    if (original && typeof original === "object") return {};
    return null;
}

function purify(url, body) {
    const s = splitUrl(url);
    if (!s || !HOSTS.includes(s.host)) return null;

    const obj = parse(body);
    if (!obj) return null;

    let changed = false;
    for (const ep of ENDPOINTS) {
        if (ep.path !== s.path) continue;
        const loc = locate(obj, ep.field);
        if (!loc) continue;
        const next = shape(loc.parent[loc.key], ep.value);
        if (next === loc.parent[loc.key]) continue;
        loc.parent[loc.key] = next;
        changed = true;
    }
    return changed ? JSON.stringify(obj) : null;
}

function closePushSetting(url, body) {
    if (!/usercx\.user\.v2\.set-push-setting/.test(url)) return null;

    const obj = parse(body);
    if (!obj || !obj.data) return null;

    const mods = obj.data.userModuleSettingVoList;
    if (!Array.isArray(mods)) return null;

    let changed = false;
    for (const m of mods) {
        const list = m && m.pushSwitchVoList;
        if (!Array.isArray(list)) continue;
        for (const sw of list) {
            if (sw && PROMO_SWITCHES.includes(sw.switchKey) && sw.switchStatus !== false) {
                sw.switchStatus = false;
                changed = true;
            }
        }
    }
    return changed ? JSON.stringify(obj) : null;
}

(function main() {
    console.log("[猎聘] 开始净化");
    try {
        const s = splitUrl($request.url);
        if (!s) { console.log("[猎聘] URL解析失败"); $done({}); return; }

        // 必须204
        if (typeof $response === "undefined") {
            if (TRACKERS.some((t) => t.test(s.host))) {
                console.log("[猎聘] 追踪域" + s.host + " 返回204");
                $done({ response: { status: 204, headers: { "Content-Length": "0" }, body: "" } });
                return;
            }
            const req = closePushSetting($request.url, $request.body);
            if (req) { console.log("[猎聘] 已关营销开关 " + s.path); $done({ body: req }); return; }
            console.log("[猎聘] 请求未命中 " + s.path);
            $done({});
            return;
        }

        const out = purify($request.url, $response.body);
        if (!out) { console.log("[猎聘] 响应未命中 " + s.path); $done({}); return; }
        console.log("[猎聘] 已净化 " + s.path + " 长度" + out.length);
        $done({ body: out });
    } catch (e) {
        console.log("[猎聘] 处理失败 " + e);
        $done({});
    } finally {
        console.log("[猎聘] 结束");
    }
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = { purify, closePushSetting, ENDPOINTS, PROMO_SWITCHES };
}