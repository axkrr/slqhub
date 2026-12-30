/**
 * @name kkjp
 * @desc 解锁无限变声功能
 * @author @怎么肥事,@axkrr
 * @update 2026-12-30
*/

let obj = JSON.parse($response.body);

obj.data = obj.data || {};

const url = $request.url;

console.log("[KK键盘] 开始解锁变声次数");

if (/checkCount|consumeCount/.test(url)) {
    obj.data.totalCount = 999;
    obj.data.currCount = 999;
    console.log("[KK键盘] 变声次数已置满");
}

if (/createTtsAudio/.test(url)) {
    obj.data.freeCount = 999;
    console.log("[KK键盘] 免费次数已置满");
}

$done({ body: JSON.stringify(obj) });
