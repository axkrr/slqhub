/**
 * @name amap
 * @desc amap checkin
 * @author @wf021325,@axkrr
 * @update 2027-01-02
*/
const VERSION = 'v1.8.29';
const CK_KEY = 'GD_Val';
const MEMBER_END = { name: '新渠道', host: 'm5.amap.com', node: 'Amap', channel: 'h5_common',
  actID: '5Xb6fVEpEXs', playID: '5Xb6fVQMzVS', signPath: '/ws/car-place/activity/daily_sign/do_sign',
  needsDevice: true };
const ENDS = [
  { name: '旧渠道', host: 'm5.amap.com', node: 'Amap', channel: 'amap',
    actID: '5DRBxfzndQq', playID: '5DRBxfFiaXN', signPath: '/ws/alice/activity/daily_sign/do_sign' },
];
const SIGN_SALT = '@oEEln6dQJK7lRfGxQjlyGthZ4loXcRHR';
const H5_COMMON_SIGN_KEY = 'dca33e0c6ae5be7073e2b4c87642c8f4';
// 备用签名密钥
const H5_SIGN_KEYS = [H5_COMMON_SIGN_KEY, 'oEEln6dQJK7lRfGxQjlyGthZ4loXcRHR'];
let h5KeyIdx = 0;
const RSA_MODULUS = 'bef300cfa40f68ae05c916b6595e36c44d5a5d688955dba02eab8ebe577a254a29b2401a537ca10a2942dc680f9c679a1750167ba35683563ec811a74128e1f67820d4c9d7c9f4f00180b76e5baebcb3c8eb6ea415336bf330ee85dac5bfdb759ce2f6acd117b3f7d3825a0aa712722f9b142e33896b28ed3072f5f4dba89cd9';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_6_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 amap/12.13.1.2034 AliApp(amap/12.13.1.2034) NetType/WiFi';
const UA_MEMBER = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 amap/17.06.1.2019 AliApp(amap/17.06.1.2019) NetType/WiFi';

function notify(title, body) {
  $notification.post(title, '', body || '');
}

function todayLabel() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getMonth() + 1)}月${p(d.getDate())}日`;
}

function captureCredential() {
  const req = $request || {};
  if (!req.url || req.method === 'OPTIONS') return;
  let ck = null;
  let from = '';
  if (/\/common\/(alipaymini|wxmini)\?_ENCRYPT=/.test(req.url)) {
    // 小程序_ENCRYPT
    let raw = req.url.split('_ENCRYPT=')[1].split('&')[0];
    try { raw = decodeURIComponent(raw); } catch (e) { /* 原样使用 */ }
    const obj = {};
    base64Decode(raw).split('&').forEach((item) => {
      const i = item.indexOf('=');
      if (i > 0) obj[item.slice(0, i)] = item.slice(i + 1);
    });
    ck = { userId: obj.userId, adiu: obj.deviceId, sessionid: obj.sessionId };
    from = '小程序';
  } else if (typeof $response !== 'undefined' && $response.body) {
    // 响应体取uid
    let content = {};
    try { content = (JSON.parse($response.body) || {}).content || {}; } catch (e) { return; }
    const headers = {};
    Object.keys(req.headers || {}).forEach((k) => { headers[k.toLowerCase()] = req.headers[k]; });
    let sessionid = headers.sessionid || '';
    if (!sessionid && headers.cookie) {
      const m = headers.cookie.match(/(?:^|;\s*)sessionid=([^;]+)/);
      if (m) sessionid = m[1];
    }
    ck = { userId: content.uid, adiu: content.adiu, sessionid };
    if (headers.cookie) ck.cookie = headers.cookie;
    if (headers['user-agent']) ck.ua = headers['user-agent'];
    // 顺带存设备字段
    ['cifa', 'div', 'dibv'].forEach((k) => { if (content[k]) ck[k] = content[k]; });
    if (content.adcode) ck.adcode = String(content.adcode);
    from = '高德地图';
  }
  if (!ck || !ck.userId || !ck.adiu || !ck.sessionid || String(ck.sessionid).length <= 30) {
    console.log("[高德] 本次请求缺登录信息");
    return;
  }
  // 合并保留旧设备字段
  let old = {};
  try { old = JSON.parse($persistentStore.read(CK_KEY) || '{}') || {}; } catch (e) { old = {}; }
  const merged = Object.assign({}, old, ck);
  const value = JSON.stringify(merged);
  if ($persistentStore.read(CK_KEY) === value) {
    console.log("[高德] CK已是最新");
    return;
  }
  $persistentStore.write(value, CK_KEY);
  console.log(`[高德] CK获取成功${from}`);
  notify('高德打车签到', merged.cifa
    ? `✅ CK获取成功（来源：${from}），设备字段已存，可关闭GetCookie`
    : `⚠️ CK获取成功（来源：${from}），设备字段还没存上，先别关GetCookie，在福利中心停几秒`);
}

function form(obj) {
  return Object.keys(obj).sort().map((k) => `${k}=${obj[k]}`).join('&');
}

function encodedForm(obj) {
  const values = {};
  Object.keys(obj).forEach((key) => { values[key] = encodeURIComponent(obj[key]); });
  return form(values);
}

function requestSign(channel, signValues, order) {
  if (channel === 'h5_common') {
    return md5(order.map((key) => signValues[key]).join('')
      + `@${H5_SIGN_KEYS[h5KeyIdx]}`).toUpperCase();
  }
  return md5(channel + SIGN_SALT).toUpperCase();
}

async function postSigned(build) {
  let res = await post(build());
  if (res.obj && /signature|签名/i.test(String(res.obj.message || ''))) {
    h5KeyIdx = (h5KeyIdx + 1) % H5_SIGN_KEYS.length;
    console.log(`[高德] 签名失败换key重试${h5KeyIdx}`);
    res = await post(build());
  }
  return res;
}

function randomKey() {
  const chars = 'ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678';
  let key = '';
  for (let i = 0; i < 16; i++) key += chars.charAt(Math.floor(Math.random() * chars.length));
  return key;
}

function buildRequest(path, extra, ck, end, channelOverride) {
  const key = randomKey();
  const channel = channelOverride || end.channel;
  // do_sign 必须带 ts 参与签名，缺 ts 必报 Signature verification failed
  if (channel === 'h5_common' && path.includes('do_sign')
    && !(extra && extra.ts != null)) {
    extra = Object.assign({}, extra, { ts: Math.floor(Date.now() / 1000) });
  }
  const signFields = {};
  if (channel === 'h5_common') {
    Object.keys(extra || {}).forEach((name) => {
      if (name === 'channel' || name === 'playID' || name === 'signTerm' || name === 'ts') {
        signFields[name] = extra[name];
      }
    });
    signFields.channel = channel;
  }
  // do_sign签名不含playID
  const signOrder = path.includes('do_sign')
    ? ['channel', 'signTerm', 'ts'] : ['channel', 'playID', 'ts'];
  const sign = requestSign(channel, signFields,
    signOrder.filter((name) => signFields[name] != null));
  const signedQuery = channel === 'h5_common'
    ? Object.assign({}, signFields, { sign })
    : { channel, sign };
  const query = form({
    adiu: ck.adiu,
    node: end.node,
    env: 'prod',
    xck_channel: 'default',
    xck: encodeURIComponent(rsaEncrypt(key)),
    in: encodeURIComponent(xxteaEncrypt(channel === 'h5_common'
      ? encodedForm(signedQuery) : form(signedQuery), key)),
  });
  const bodyObj = Object.assign({
    bizVersion: '080700',
    h5version: '8.87.10',
    platform: 'ios',
    tid: ck.adiu,
    eId: '',
    adiu: ck.adiu,
    diu: ck.adiu,
    imei: ck.adiu,
    idfa: ck.adiu,
    enterprise: '0',
    ts: channel === 'h5_common' ? Math.floor(Date.now() / 1000) : Date.now(),
    uid: ck.userId,
    userId: ck.userId,
    channel,
    dip: '20020',
    adCode: '',
    actID: end.actID,
    node: end.node,
    sign,
  }, end.needsDevice ? {
    // 新渠道公共参数
    bizVersion: '100100',
    h5version: '10.10.16',
    adcode: ck.adcode || '',
    adCode: ck.adcode || '',
    app_lang: 'zh-Hans',
    biz_lang: 'zh-Hans',
    i18n_tz_offset: '28800000',
    i18n_zone: '156',
    cifa: ck.cifa || '',
    div: ck.div || '',
    dibv: ck.dibv || '',
  } : {}, extra);
  if (end.needsDevice) { delete bodyObj.dip; }
  const encryptedBody = channel === 'h5_common' ? encodedForm(bodyObj) : form(bodyObj);
  return {
    url: `https://${end.host}${path}?${query}`,
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': end.needsDevice ? UA_MEMBER : UA,
      sessionid: ck.sessionid,
      ...(end.host === 'm5-zb.amap.com'
        ? { Origin: 'https://dache.amap.com', Referer: 'https://dache.amap.com/',
            Accept: 'application/json, text/plain, */*',
            'Accept-Language': 'zh-CN,zh-Hans;q=0.9',
            Cookie: `sessionid=${ck.sessionid}` } : {}),
    },
    body: `in=${encodeURIComponent(xxteaEncrypt(encryptedBody, key))}`,
  };
}

function post(req) {
  return new Promise((resolve) => {
    $httpClient.post(req, (err, resp, data) => {
      if (err) return resolve({ error: String(err && err.message ? err.message : err) });
      let obj = null;
      try { obj = JSON.parse(data); } catch (e) {  }
      if (!obj) return resolve({ error: `响应异常（HTTP ${resp && resp.status ? resp.status : '?'}）` });
      resolve({ obj });
    });
  });
}

function isAuthFail(message) {
  return /not\s*login|login|登录|登陆|会话|session|过期|失效|未授权|unauthor/i.test(String(message || ''));
}

async function queryToday(end, ck, extra, tries) {
  const n = tries || 0;
  const show = await postSigned(() => buildRequest('/ws/car-place/show', Object.assign({
    playID: end.playID,
    playTypes: 'dailySign',
    playIDs: end.playID,
    ts: Date.now(),
  }, extra || {}), ck, end));
  if (show.error) return { error: `查询失败：${show.error}` };
  const obj = show.obj;
  if (String(obj.code) === '202' && n < 2) {
    await new Promise((r) => setTimeout(r, 3000));
    return queryToday(end, ck, extra, n + 1);
  }
  if (String(obj.code) !== '1') {
    return { error: isAuthFail(obj.message) ? 'CK已失效' : `查询失败：code=${obj.code}，message=${obj.message || '无'}` };
  }
  const daily = obj.data && obj.data.playMap && obj.data.playMap.dailySign;
  if (!obj.data || !obj.data.actID) return { expired: true };
  if (!daily || !Array.isArray(daily.signList)) return { error: '活动数据异常，活动可能已变更' };
  const today = daily.signList.find((t) => t && t.date === todayLabel());
  if (!today) return { error: '未找到今日签到数据，活动可能已变更' };
  return { daily, today };
}

async function signOneEnd(end, ck) {
  if (end.needsDevice && !ck.cifa) {
    return `⚠️ ${end.name}：还没抓到设备字段，开启GetCookie进福利中心一次即可`;
  }
  const { daily, today, error, expired } = await queryToday(end, ck);
  if (daily && daily.signTerm != null) { globalThis.__signTerm = daily.signTerm; }
  if (expired) return `⚠️ ${end.name}：活动已过期，等待新一期`;
  if (error) {
    // 兜底逐个试signTerm
    for (const term of [4, 5, 1, 2, 3, 6, 7, 8]) {
      const done = await postSigned(() => buildRequest(end.signPath, {
        playID: end.playID, signTerm: term, signType: '1',
        signDay: new Date().getDay() + 1, div: end.needsDevice ? (ck.div || '') : '',
      }, ck, end));
      if (done.error) continue;
      const obj = done.obj;
      if (String(obj.code) === '1' || String(obj.code) === '102002' || /已签|重复/.test(String(obj.message || ''))) {
        const amount = awardAmount(null, obj);
        return `✅ ${end.name}：${String(obj.code) === '1' ? '签到成功' : '今日已签到'}（${todayLabel()}${amount != null ? `，奖励${amount}里程` : ''}）`;
      }
      if (!/signTerm/.test(String(obj.message || ''))) break;
    }
    return `⚠️ ${end.name}：活动已过期，等待新一期`;
  }
  const award = today.award && today.award.amount != null ? `，奖励${today.award.amount}里程` : '';
  if (Number(today.isSign) === 1) return `✅ ${end.name}：今日已签到（${today.date}${award}）`;

  const done = await postSigned(() => buildRequest(end.signPath, {
    playID: end.playID,
    signTerm: daily.signTerm,
    signType: '1',
    signDay: today.day,
    // 新渠道div不可覆盖
    div: end.needsDevice ? (ck.div || '') : '',
  }, ck, end));
  if (done.error) return `❌ ${end.name}：签到请求失败：${done.error}`;
  const obj = done.obj;
  if (String(obj.code) === '1') {
    // 复查防假成功
    const verify = await queryToday(end, ck);
    if (verify.today && Number(verify.today.isSign) === 1) {
      return `✅ ${end.name}：签到成功（${today.date}${award}）`;
    }
    return `❌ ${end.name}：签到未生效，服务器仍显示今日未签到`;
  }
  if (/已签|重复/.test(String(obj.message || ''))) {
    return `✅ ${end.name}：今日已签到（${today.date}${award}）`;
  }
  if (isAuthFail(obj.message)) return `❌ ${end.name}：CK已失效`;
  return `❌ ${end.name}：签到失败：${obj.message || `code=${obj.code}`}`;
}

function awardAmount(today, obj) {
  const candidates = [
    today && today.award && today.award.amount,
    obj && obj.data && obj.data.award && obj.data.award.amount,
    obj && obj.data && obj.data.amount,
    obj && obj.award && obj.award.amount,
    obj && obj.data && obj.data.signAward && obj.data.signAward.amount,
  ];
  for (const v of candidates) if (v != null && v !== '') return v;
  return null;
}

async function signMember(ck) {
  const end = MEMBER_END;
  const q = await queryToday(end, ck);
  if (q.error) return `❌ 新渠道：${q.error}`;
  const { daily, today } = q;
  const award = today.award && today.award.amount != null ? `，奖励${today.award.amount}里程` : '';
  if (Number(today.isSign) === 1) return `✅ 新渠道：今日已签到（${today.date}${award}）`;
  const done = await postSigned(() => buildRequest(end.signPath, {
    playID: end.playID,
    signTerm: daily.signTerm,
    signType: '1',
    signDay: today.day,
    miniApp: '1',
    div: ck.div || '',
  }, ck, end));
  if (done.error) return `❌ 新渠道：签到请求失败：${done.error}`;
  const obj = done.obj;
  if (String(obj.code) === '1') {
    const v = await queryToday(end, ck);
    if (v.today && Number(v.today.isSign) === 1) return `✅ 新渠道：签到成功（${today.date}${award}）`;
    return '❌ 新渠道：签到未生效，服务器仍显示今日未签到';
  }
  if (String(obj.code) === '102002' || /已签|重复/.test(String(obj.message || ''))) {
    return `✅ 新渠道：今日已签到（${today.date}${award}）`;
  }
  if (isAuthFail(obj.message)) return '❌ 新渠道：CK已失效';
  return `❌ 新渠道：签到失败：${obj.message || `code=${obj.code}`}`;
}

async function runSignIn() {
  let ck = null;
  try { ck = JSON.parse($persistentStore.read(CK_KEY) || 'null'); } catch (e) { ck = null; }
  if (!ck || !ck.sessionid || String(ck.sessionid).length <= 30) {
    console.log("[高德] 未获取CK");
    notify('高德打车签到', '❌ 未获取CK，请开启GetCookie进打车福利中心抓取');
    return;
  }
  const lines = [];
  for (const end of ENDS) {
    const line = await signOneEnd(end, ck);
    console.log(`[高德] ${line.replace(/^\S+ /, '')}`);
    lines.push(line);
  }
  const memberLine = await signMember(ck);
  console.log(`[高德] ${memberLine.replace(/^\S+ /, '')}`);
  lines.push(memberLine);
  if (lines.every((line) => line.includes('CK已失效'))) {
    notify('高德打车签到', '❌ CK已失效，请开启GetCookie进打车福利中心重新抓取');
    return;
  }
  const okLines = lines.filter((line) => line.startsWith('✅'));
  if (okLines.length === 1) {
    notify('高德打车签到', okLines[0].replace(/^(✅\s*)(旧渠道|新渠道)：/, '$1'));
  } else if (okLines.length > 1) {
    notify('高德打车签到', okLines.join('\n'));
  } else {
    notify('高德打车签到', lines.join('\n'));
  }
}

function utf8Bytes(t){const n=[];for(let e=0;e<t.length;e++){let o=t.charCodeAt(e);if(o<128)n.push(o);else if(o<2048)n.push(192|o>>6,128|63&o);else if(o>=55296&&o<=56319&&e+1<t.length){o=65536+((1023&o)<<10)+(1023&t.charCodeAt(++e)),n.push(240|o>>18,128|o>>12&63,128|o>>6&63,128|63&o)}else n.push(224|o>>12,128|o>>6&63,128|63&o)}return n}const B64="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";function base64Encode(t){let n="";for(let e=0;e<t.length;e+=3){const o=t[e],r=e+1<t.length?t[e+1]:0,s=e+2<t.length?t[e+2]:0;n+=B64[o>>2]+B64[(3&o)<<4|r>>4],n+=e+1<t.length?B64[(15&r)<<2|s>>6]:"=",n+=e+2<t.length?B64[63&s]:"="}return n}function base64Decode(t){const n=String(t).replace(/[^A-Za-z0-9+/=]/g,"");let e="";for(let t=0;t<n.length;t+=4){const o=B64.indexOf(n[t]),r=B64.indexOf(n[t+1]),s="="===n[t+2]?-1:B64.indexOf(n[t+2]),f="="===n[t+3]?-1:B64.indexOf(n[t+3]);if(o<0||r<0)break;e+=String.fromCharCode(o<<2|r>>4),s>=0&&(e+=String.fromCharCode((15&r)<<4|s>>2)),f>=0&&(e+=String.fromCharCode((3&s)<<6|f))}return e}function xxteaEncrypt(t,n){const e=utf8Bytes(t);e.push(0);const o=utf8Bytes(n);for(;o.length<16;)o.push(0);const r=[0,1,2,3].map(t=>o[4*t]|o[4*t+1]<<8|o[4*t+2]<<16|o[4*t+3]<<24),s=Math.floor(e.length/4)+1,f=4-e.length%4,l=new Array(s).fill(f|f<<8|f<<16|f<<24);e.forEach((t,n)=>{l[n>>2]=l[n>>2]&~(255<<((3&n)<<3))|t<<((3&n)<<3)});const h=(t,n,e,o,s)=>(e>>>5^n<<2)+(n>>>3^e<<4)^(t^n)+(r[3&o^s]^e);let c=Math.floor(6+52/s),a=0,u=l[s-1];for(;c-- >0;){a=a+2654435769|0;const t=a>>>2&3;for(let n=0;n<s-1;n++){const e=l[n+1];l[n]=l[n]+h(a,e,u,n,t)|0,u=l[n]}const n=l[0];l[s-1]=l[s-1]+h(a,n,u,s-1,t)|0,u=l[s-1]}const i=[];return l.forEach(t=>{i.push(255&t,t>>8&255,t>>16&255,t>>24&255)}),base64Encode(i)}function rsaEncrypt(t){const n=utf8Bytes(t),e=128-n.length-3,o=[0,2];for(let t=0;t<e;t++)o.push(1+Math.floor(255*Math.random()));o.push(0,...n);let r=0n;o.forEach(t=>{r=r<<8n|BigInt(t)});const s=BigInt(`0x${RSA_MODULUS}`);let f=1n,l=r%s,h=65537n;for(;h>0n;)1n&h&&(f=f*l%s),l=l*l%s,h>>=1n;const c=new Array(128).fill(0);for(let t=127;t>=0&&f>0n;t--)c[t]=Number(0xffn&f),f>>=8n;return base64Encode(c)}function md5(t){const n=[7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21],e=[];for(let t=0;t<64;t++)e.push(0|Math.floor(4294967296*Math.abs(Math.sin(t+1))));const o=utf8Bytes(t),r=8*o.length;for(o.push(128);o.length%64!=56;)o.push(0);for(let t=0;t<8;t++)o.push(255&Math.floor(r/Math.pow(2,8*t)));let s=1732584193,f=-271733879,l=-1732584194,h=271733878;const c=(t,n)=>t<<n|t>>>32-n;for(let t=0;t<o.length;t+=64){const r=[];for(let n=0;n<16;n++){const e=t+4*n;r.push(o[e]|o[e+1]<<8|o[e+2]<<16|o[e+3]<<24)}let a=s,u=f,i=l,g=h;for(let t=0;t<64;t++){let o,s;t<16?(o=u&i|~u&g,s=t):t<32?(o=g&u|~g&i,s=(5*t+1)%16):t<48?(o=u^i^g,s=(3*t+5)%16):(o=i^(u|~g),s=7*t%16),o=o+a+e[t]+r[s]|0,a=g,g=i,i=u,u=u+c(o,n[t])|0}s=s+a|0,f=f+u|0,l=l+i|0,h=h+g|0}return[s,f,l,h].map(t=>[0,8,16,24].map(n=>(t>>n&255).toString(16).padStart(2,"0")).join("")).join("")}

(async () => {
  try {
    if (typeof $request !== 'undefined') {
      console.log(`[高德] ${VERSION}抓CK`);
      captureCredential();
    } else {
      console.log(`[高德] ${VERSION}开始签到`);
      await runSignIn();
    }
  } catch (e) {
    console.log(`[高德] 异常${e && e.message ? e.message : e}`);
    if (typeof $request === 'undefined') notify('高德打车签到', '❌ 脚本异常，请查看日志');
  } finally {
    $done({});
  }
})();
