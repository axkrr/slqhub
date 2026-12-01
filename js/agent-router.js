/**
 * AgentRouter 探针 · 查清 $httpClient 兼容层到底怎么了
 *
 * 背景：同一台设备、同一时刻，ctx.http.post 打登录接口返回 200 + JSON（诊断脚本已证实），
 *       但原脚本（ddgksf2013/Scripts/agentrouter_checkin.js）拿到 404 + 空 body，
 *       报「登录接口返回非 JSON（HTTP 404）」。
 *
 * 原脚本的请求层（新旧版一致，2026-11-07 那次更新没动过这里）：
 *   - 分支顺序：$task 优先（当 Quantumult X），其次 $httpClient（当 Surge），最后 Node
 *   - Surge 分支会给 options 塞 4 个 Surge 专用键：
 *       "auto-redirect" / "auto-cookie" / "full-header-mode" / timeout(秒)
 *   - 然后 $httpClient[method](options, callback)
 *
 * 这个探针做五件事：
 *   A. 列出存在哪些 Surge/QX 全局，以及原脚本会走哪个分支
 *   B. $httpClient.post + 完整 Surge options（原样复刻原脚本）
 *   C. $httpClient.post + 只留标准字段（去掉 4 个 Surge 专用键）
 *   D. $task.fetch（如果存在），用 QX 分支的 options
 *   E. 对照组 ctx.http.post（已知正常）
 *
 * 跑完看通知，把结果发回来。B 失败而 C 成功 → 就是 Surge 专用键被兼容层处理错了。
 */

const LOGIN = "https://agentrouter.org/api/user/login";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";
const BODY = JSON.stringify({ username: "probe@example.invalid", password: "x" });

const BASE_HEADERS = {
  "User-Agent": UA,
  "Content-Type": "application/json",
  Accept: "application/json, text/plain, */*",
  Referer: "https://agentrouter.org/login",
  Origin: "https://agentrouter.org",
};

/** 可靠的全局存在性判断：先看 globalThis 属性，再用 typeof 兜底 */
function probeGlobal(name) {
  try {
    if (name in globalThis) {
      const v = globalThis[name];
      if (v === undefined) return "undefined";
      return typeof v;
    }
  } catch (e) {
    /* ignore */
  }
  try {
    // typeof 对未声明标识符是安全的，不会抛 ReferenceError
    // eslint-disable-next-line no-undef
    if (name === "$task") return typeof $task;
    // eslint-disable-next-line no-undef
    if (name === "$httpClient") return typeof $httpClient;
    // eslint-disable-next-line no-undef
    if (name === "$persistentStore") return typeof $persistentStore;
    // eslint-disable-next-line no-undef
    if (name === "$prefs") return typeof $prefs;
    // eslint-disable-next-line no-undef
    if (name === "$done") return typeof $done;
    // eslint-disable-next-line no-undef
    if (name === "$notify") return typeof $notify;
    // eslint-disable-next-line no-undef
    if (name === "$notification") return typeof $notification;
    // eslint-disable-next-line no-undef
    if (name === "$environment") return typeof $environment;
    // eslint-disable-next-line no-undef
    if (name === "$loon") return typeof $loon;
    // eslint-disable-next-line no-undef
    if (name === "$script") return typeof $script;
  } catch (e) {
    return "throw";
  }
  return "undefined";
}

function getGlobal(name) {
  try {
    return globalThis[name];
  } catch (e) {
    return undefined;
  }
}

function hdr(headers, name) {
  if (!headers) return "";
  try {
    if (typeof headers.get === "function") {
      const v = headers.get(name);
      return v === null || v === undefined ? "" : String(v);
    }
  } catch (e) {
    /* ignore */
  }
  const wanted = name.toLowerCase();
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i += 1) {
    if (keys[i].toLowerCase() === wanted) {
      const v = headers[keys[i]];
      return Array.isArray(v) ? String(v[0]) : String(v);
    }
  }
  return "";
}

function brief(body) {
  let s;
  if (typeof body === "string") s = body;
  else if (body === undefined || body === null) s = "";
  else {
    try {
      s = JSON.stringify(body);
    } catch (e) {
      s = String(body);
    }
  }
  return s.length + "B " + JSON.stringify(s.slice(0, 80));
}

/** 原脚本 applyNetworkOptions() 产出：完整 Surge 参数 */
function fullSurgeOptions() {
  return {
    url: LOGIN,
    method: "POST",
    headers: BASE_HEADERS,
    body: BODY,
    "auto-redirect": true,
    "auto-cookie": false,
    "full-header-mode": true,
    timeout: 20, // Surge 的单位是秒
  };
}

/** 只保留跨平台通用字段 */
function minimalOptions() {
  return {
    url: LOGIN,
    method: "POST",
    headers: BASE_HEADERS,
    body: BODY,
  };
}

/** QX 分支：把 Surge 键换成 opts 子对象 */
function qxOptions() {
  return {
    url: LOGIN,
    method: "POST",
    headers: BASE_HEADERS,
    body: BODY,
    timeout: 20,
    opts: { redirection: true, "skip-cert-verify": false, "auto-cookie": false },
  };
}

function callHttpClient(options) {
  const client = getGlobal("$httpClient");
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        resolve("⏱ 超时（15s 无回调）");
      }
    }, 15000);

    try {
      const fn = client && client.post;
      if (typeof fn !== "function") {
        clearTimeout(timer);
        resolve("$httpClient.post 不是函数（typeof=" + typeof fn + "）");
        return;
      }
      fn.call(client, options, function (error, response, data) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (error) {
          resolve("❌ 回调 error: " + (error && error.message ? error.message : String(error)));
          return;
        }
        const status = response && (response.status || response.statusCode);
        const ct = hdr(response && response.headers, "content-type") || "(空)";
        const bodyInfo = brief(data);
        const flag = status === 200 ? "✅" : "⚠️";
        resolve(flag + " status=" + status + " | ct=" + ct + " | body=" + bodyInfo);
      });
    } catch (e) {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve("❌ 同步抛异常: " + (e && e.message ? e.message : String(e)));
      }
    }
  });
}

function callTaskFetch(options) {
  const task = getGlobal("$task");
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        resolve("⏱ 超时（15s 未 resolve）");
      }
    }, 15000);

    try {
      const fn = task && task.fetch;
      if (typeof fn !== "function") {
        clearTimeout(timer);
        resolve("$task.fetch 不是函数（typeof=" + typeof fn + "）");
        return;
      }
      fn.call(task, options).then(
        function (response) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          const status = response && (response.statusCode || response.status);
          resolve(
            (status === 200 ? "✅" : "⚠️") +
              " status=" + status +
              " | ct=" + (hdr(response && response.headers, "content-type") || "(空)") +
              " | body=" + brief(response && response.body)
          );
        },
        function (reason) {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve("❌ rejected: " + (reason && reason.message ? reason.message : String(reason)));
        }
      );
    } catch (e) {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve("❌ 同步抛异常: " + (e && e.message ? e.message : String(e)));
      }
    }
  });
}

export default async function (ctx) {
  const L = [];
  const names = [
    "$task",
    "$httpClient",
    "$persistentStore",
    "$prefs",
    "$done",
    "$notify",
    "$notification",
    "$environment",
    "$loon",
    "$script",
    "$argument",
  ];
  const present = {};
  names.forEach(function (n) {
    present[n] = probeGlobal(n);
  });

  const hasTask = present["$task"] === "object";
  const hasHttpClient = present["$httpClient"] === "object";

  L.push("=== A. 全局存在性 ===");
  names.forEach(function (n) {
    L.push("  " + n + " = " + present[n]);
  });
  L.push("");
  L.push(">>> 原脚本会走: " + (hasTask
    ? "$task.fetch（当成 Quantumult X）"
    : hasHttpClient
      ? "$httpClient.post（当成 Surge）"
      : "Node / 不支持"));

  const task = getGlobal("$task");
  if (task && typeof task === "object") {
    try {
      L.push("  $task 键: " + Object.keys(task).join(","));
    } catch (e) {
      /* ignore */
    }
  }
  const client = getGlobal("$httpClient");
  if (client && typeof client === "object") {
    try {
      L.push(
        "  $httpClient 方法: " +
          ["get", "post", "put", "delete", "head", "options", "patch"]
            .map(function (m) {
              return m + "=" + typeof client[m];
            })
            .join(" ")
      );
    } catch (e) {
      /* ignore */
    }
  }

  L.push("");
  L.push("=== B. $httpClient.post + 完整 Surge 参数（复刻原脚本） ===");
  L.push("  " + (hasHttpClient ? await callHttpClient(fullSurgeOptions()) : "不可用，跳过"));

  L.push("");
  L.push("=== C. $httpClient.post + 只留标准字段（去 Surge 专用键） ===");
  L.push("  " + (hasHttpClient ? await callHttpClient(minimalOptions()) : "不可用，跳过"));

  L.push("");
  L.push("=== D. $task.fetch（QX 分支） ===");
  L.push("  " + (hasTask ? await callTaskFetch(qxOptions()) : "不可用，跳过"));

  L.push("");
  L.push("=== E. 对照组 ctx.http.post（已知正常） ===");
  try {
    const resp = await ctx.http.post(LOGIN, {
      headers: BASE_HEADERS,
      body: BODY,
      timeout: 20000,
      redirect: "follow",
      credentials: "omit",
    });
    const text = await resp.text();
    L.push(
      "  " + (resp.status === 200 ? "✅" : "⚠️") +
      " status=" + resp.status +
      " | ct=" + (hdr(resp.headers, "content-type") || "(空)") +
      " | body=" + brief(text)
    );
  } catch (e) {
    L.push("  ❌ 抛异常: " + (e && e.message ? e.message : String(e)));
  }

  // 结论提示
  L.push("");
  L.push("=== 判读 ===");
  L.push("  B 通、C 通 → 原脚本本身能跑，404 是偶发（WAF/网络）");
  L.push("  B 挂、C 通 → Surge 专用键把请求弄坏了，原生版可彻底绕开");
  L.push("  B 挂、C 挂 → $httpClient 兼容层整体有问题，只能用原生版");
  L.push("  E 通 → 传输层没问题，问题一定在兼容层");

  const text = L.join("\n");
  console.log("[AgentRouter 探针]\n" + text);
  try {
    ctx.notify({ title: "[AgentRouter] 兼容层探针", body: text.slice(0, 900) });
  } catch (e) {
    /* ignore */
  }
}
