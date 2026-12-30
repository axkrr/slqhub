/**
 * @name boss
 * @desc BOSS直聘净化
 * @author @axkrr
 * @update 2026-12-30
*/

const TRACKERS = [
    /^(logapi-ios|apm-ios)\.zhipin\.com$/,
    /^sofire\.baidu\.com$/
];

function splitUrl(url) {
    const m = /^https?:\/\/([^\/?#]+)([^?#]*)/.exec(url);
    if (!m) return null;
    return { host: m[1].split(":")[0], path: m[2] };
}

(function main() {
    try {
        const s = splitUrl($request.url);
        if (!s) { $done({}); return; }

        // 必须204
        if (typeof $response === "undefined") {
            for (const t of TRACKERS) {
                if (t.test(s.host)) {
                    console.log("[BOSS直聘] 拦截埋点上报 " + s.host);
                    $done({ response: { status: 204, headers: { "Content-Length": "0" }, body: "" } });
                    return;
                }
            }
            $done({});
            return;
        }

        $done({});
    } catch (e) {
        console.log("[BOSS直聘] 处理失败 " + (e && e.message ? e.message : e));
        $done({});
    }
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = { TRACKERS };
}
