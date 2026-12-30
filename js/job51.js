/**
 * @name job51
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
    { path: "/open/51job-activities/secJob/queryTempPromoteV2", field: "resultbody", value: "auto" },
    { path: "/open/tab/good-job/modules", field: "resultbody.kingKongList", value: [] },
    { path: "/open/tab/good-job/modules", field: "resultbody.zoneList", value: [] },
    { path: "/open/tab/good-job/modules", field: "resultbody.bannerList", value: [] },
    { path: "/open/user-task/user/task/init", field: "resultbody.availableTaskList", value: [] },
    { path: "/open/my-page/v2", field: "resultbody.rightsGuidanceCopy", value: null },
    { path: "/open/my-page/v2", field: "resultbody.rightsGuidanceList", value: [] },
    { path: "/open/my-page/v2", field: "resultbody.taskGuide", value: null },
    { path: "/open/user-task/main", field: "resultbody.taskList", value: [] },
    { path: "/open/user-task/main", field: "resultbody.showDailyReport", value: false },
    { path: "/open/user-task/clock/clock-module", field: "resultbody", value: "auto" },
    { path: "/open/noauth/advancedFilterCard/info", field: "resultbody", value: "auto" }
];

const CARD_PATH = "/open/new-second-tab/card-list";

const DYNAMIC_PATH = "/open/noauth/recommend/job-tab-dynamic";

const ASSISTANT_PATH = "/open/user-push/assistant/im-page/query";
const IM_CONFIG_PATH = "/imbc/open/common/risk/getGlobalConfig";
const QUICK_SCREEN_PATH = "/imchat/open/chat/quickScreen/list";
const ASSEMBLE_PATH = "/open/user-push/assistant/queryAssembleList";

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

const HOSTS = ["cupid.51jobapp.com", "appapi.51jobapp.com", "cupid.51job.com"];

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

function filterCardList(url, body) {
    const s = splitUrl(url);
    if (!s || !HOSTS.includes(s.host) || s.path !== CARD_PATH) return null;

    const obj = parse(body);
    const items = obj && obj.resultbody && obj.resultbody.cardList && obj.resultbody.cardList.items;
    if (!Array.isArray(items)) return null;

    const kept = items.filter((it) => !(it && it.cardType === "zone"));
    if (kept.length === items.length) return null;

    obj.resultbody.cardList.items = kept;
    return JSON.stringify(obj);
}

function filterDynamic(url, body) {
    const s = splitUrl(url);
    if (!s || !HOSTS.includes(s.host) || s.path !== DYNAMIC_PATH) return null;

    const obj = parse(body);
    const rb = obj && obj.resultbody;
    if (!rb) return null;

    let changed = false;
    if (Array.isArray(rb.adsTabFeeds) && rb.adsTabFeeds.length) {
        rb.adsTabFeeds = [];
        changed = true;
    }
    if (Array.isArray(rb.alienCardItemListVO) && rb.alienCardItemListVO.length) {
        rb.alienCardItemListVO = [];
        changed = true;
    }
    const jl = rb.jobList && rb.jobList.items;
    if (Array.isArray(jl)) {
        const kept = jl.filter((it) => !(it && it.isPromotion));
        if (kept.length !== jl.length) { rb.jobList.items = kept; changed = true; }
    }
    return changed ? JSON.stringify(obj) : null;
}

function filterAssistant(url, body) {
    const s = splitUrl(url);
    if (!s || !HOSTS.includes(s.host)) return null;

    const obj = parse(body);
    if (!obj || !obj.resultbody) return null;
    let changed = false;

    if (s.path === ASSISTANT_PATH && Array.isArray(obj.resultbody.unReadMsgPool)) {
        const src = obj.resultbody.unReadMsgPool;
        const kept = src.filter((it) => it && !PROMO_MSG.test(String(it.msgType || "")));
        if (kept.length !== src.length) {
            obj.resultbody.unReadMsgPool = kept;
            obj.resultbody.msgNum = kept.length;
            if (kept.length === 0) obj.resultbody.lastMsg = null;
            changed = true;
        }
    }

    // IM配置开关
    if (s.path.endsWith(IM_CONFIG_PATH) && obj.resultbody.clientConfig) {
        const cc = obj.resultbody.clientConfig;
        for (const k of ["IMActivityEnable", "isPushSwitchGiftsCallback"]) {
            if (k in cc && cc[k] !== false) { cc[k] = false; changed = true; }
        }
    }

    if (s.path.endsWith(QUICK_SCREEN_PATH)) { obj.resultbody = {}; return JSON.stringify(obj); }

    if (s.path === ASSEMBLE_PATH) {
        for (const k of ["activityMessageList"]) {
            const v = obj.resultbody[k];
            if (Array.isArray(v) && v.length) { obj.resultbody[k] = []; changed = true; }
        }
        if ("activityUnReadCount" in obj.resultbody && obj.resultbody.activityUnReadCount !== 0) {
            obj.resultbody.activityUnReadCount = 0;
            changed = true;
        }
    }
    return changed ? JSON.stringify(obj) : null;
}

(function main() {
    console.log("[前程无忧] 开始净化");
    try {
        const s = splitUrl($request.url);
        if (!s) { console.log("[前程无忧] URL解析失败"); $done({}); return; }

        // 必须204
        if (typeof $response === "undefined") {
            if (TRACKERS.some((t) => t.test(s.host))) {
                console.log("[前程无忧] 追踪域" + s.host + " 返回204");
                $done({ response: { status: 204, headers: { "Content-Length": "0" }, body: "" } });
                return;
            }
            for (const r of PUSH) {
                if (!r.re.test($request.url)) continue;
                const o = parse($request.body);
                if (!o) break;
                const out = r.run(o);
                if (out) { console.log("[前程无忧] 改写请求 " + s.path); $done({ body: JSON.stringify(out) }); return; }
                break;
            }
            console.log("[前程无忧] 请求未命中 " + s.path);
            $done({});
            return;
        }

        const out = purify($request.url, $response.body)
            || filterCardList($request.url, $response.body)
            || filterDynamic($request.url, $response.body)
            || filterAssistant($request.url, $response.body);
        if (!out) { console.log("[前程无忧] 响应未命中 " + s.path); $done({}); return; }
        console.log("[前程无忧] 已净化 " + s.path + " 长度" + out.length);
        $done({ body: out });
    } catch (e) {
        console.log("[前程无忧] 处理失败 " + e);
        $done({});
    } finally {
        console.log("[前程无忧] 结束");
    }
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = { purify, filterCardList, filterDynamic, filterAssistant, ENDPOINTS };
}