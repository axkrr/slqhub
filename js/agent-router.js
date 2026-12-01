/**
 * AgentRouter 接口诊断 · Egern 版
 *
 * 用法：在 Egern 里建一个 generic 或 schedule 脚本，script_url 指向这个文件，
 *       跑一次，看通知内容。它不登录、不碰账号，只探测传输层。
 *
 * 它会做三件事：
 *   1. 用 ctx.http.post 打登录接口（空账号），看状态码和 content-type
 *   2. 用 ctx.http.get 打同一个地址，对比返回
 *   3. 把每次请求用的参数（timeout / redirect / credentials）一起报出来
 *
 * 预期（正常）：
 *   POST → 200 + application/json，body 里有 "无效的参数" 或 "用户名或密码错误"
 * 如果 POST 出现 404 / 空 body / text/html，就是 Egern 传输层的问题，
 * 不是脚本、也不是站点。
 */

const BASE = "https://agentrouter.org";
const LOGIN = BASE + "/api/user/login";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

function ct(headers) {
  if (!headers) return "(无)";
  try {
    if (typeof headers.get === "function") return String(headers.get("content-type") || "(无)");
  } catch (e) {
    /* ignore */
  }
  const keys = Object.keys(headers);
  for (let i = 0; i < keys.length; i += 1) {
    if (keys[i].toLowerCase() === "content-type") return String(headers[keys[i]]);
  }
  return "(无)";
}

async function probe(ctx, label, fn) {
  const started = Date.now();
  try {
    const resp = await fn();
    const body = await resp.text();
    const line =
      label + " → " + resp.status +
      " | " + ct(resp.headers) +
      " | " + body.length + "B" +
      " | " + (Date.now() - started) + "ms";
    return line + "\n    " + JSON.stringify(body.slice(0, 100));
  } catch (e) {
    return label + " → 抛异常: " + (e && e.message ? e.message : String(e));
  }
}

export default async function (ctx) {
  const lines = [];

  // 1. POST，正常应该 200 + JSON
  lines.push(
    await probe(ctx, "POST(300ms)", () =>
      ctx.http.post(LOGIN, {
        headers: { "User-Agent": UA, "Content-Type": "application/json" },
        body: JSON.stringify({ username: "probe@example.invalid", password: "x" }),
        timeout: 20000,
        redirect: "follow",
        credentials: "omit",
      })
    )
  );

  // 2. GET，正常应该 401 + JSON
  lines.push(
    await probe(ctx, "GET", () =>
      ctx.http.get(LOGIN, {
        headers: { "User-Agent": UA },
        timeout: 20000,
        redirect: "follow",
        credentials: "omit",
      })
    )
  );

  // 3. POST 但不传 redirect / credentials，看默认值行为是否不同
  lines.push(
    await probe(ctx, "POST(仅超时)", () =>
      ctx.http.post(LOGIN, {
        headers: { "User-Agent": UA, "Content-Type": "application/json" },
        body: JSON.stringify({ username: "probe@example.invalid", password: "x" }),
        timeout: 20000,
      })
    )
  );

  // 4. 确认 ctx.http 到底有哪些方法（判断有没有 fetch）
  const methods = Object.keys(ctx.http).sort().join(",");
  lines.push("ctx.http 方法: " + (methods || "(空)"));

  const text = lines.join("\n\n");
  console.log("[AgentRouter 诊断]\n" + text);
  ctx.notify({ title: "[AgentRouter] 接口诊断", body: text.slice(0, 800) });
}
