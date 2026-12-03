import { createClient } from "npm:@supabase/supabase-js@2";

const encoder = new TextEncoder();
const TOKEN_LIFETIME_SECONDS = 8 * 60 * 60;
const ALLOWED_ORIGINS = new Set(["https://k-king-0622.github.io"]);

function corsHeaders(origin: string | null) {
  const allowed = !origin || ALLOWED_ORIGINS.has(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return {
    allowed,
    headers: {
      ...(origin && allowed ? { "Access-Control-Allow-Origin": origin } : {}),
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin",
    },
  };
}

function respond(body: unknown, status: number, headers: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

function base64url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decodeBase64url(value: string) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

function hmacKey(secret: string) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function issueToken(secret: string) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = base64url(encoder.encode(JSON.stringify({ iss: "training-workbench", scope: "workbench", exp: now + TOKEN_LIFETIME_SECONDS })));
  const unsigned = header + "." + payload;
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(unsigned));
  return unsigned + "." + base64url(new Uint8Array(signature));
}

async function tokenIsValid(token: string, secret: string) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const header = JSON.parse(new TextDecoder().decode(decodeBase64url(parts[0])));
    const payload = JSON.parse(new TextDecoder().decode(decodeBase64url(parts[1])));
    if (header.alg !== "HS256" || header.typ !== "JWT") return false;
    const verified = await crypto.subtle.verify("HMAC", await hmacKey(secret), decodeBase64url(parts[2]), encoder.encode(parts[0] + "." + parts[1]));
    return verified && payload.iss === "training-workbench" && payload.scope === "workbench" && Number(payload.exp) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function answerMatches(actual: string, expected: string) {
  return actual.normalize("NFC").trim().toLocaleLowerCase("zh-CN") === expected.normalize("NFC").trim().toLocaleLowerCase("zh-CN");
}

async function sha256(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function createAdminClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const legacyKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
  const key = legacyKey || secretKeys.default;
  if (!url || !key) throw new Error("Supabase 服务端密钥未配置");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function fingerprint(req: Request, pepper: string) {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = req.headers.get("cf-connecting-ip") || forwarded || "unknown";
  return sha256(pepper + ":" + address);
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  const cors = corsHeaders(origin);
  if (!cors.allowed) return respond({ error: "来源不受允许" }, 403, cors.headers);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors.headers });
  if (req.method !== "POST") return respond({ error: "仅支持 POST 请求" }, 405, cors.headers);

  try {
    const body = await req.json();
    const question = Deno.env.get("WORKBENCH_QUESTION")?.trim();
    const answer = Deno.env.get("WORKBENCH_ANSWER")?.trim();
    const secret = Deno.env.get("WORKBENCH_TOKEN_SECRET");
    if (!question || !answer || !secret || secret.length < 32) {
      return respond({ error: "维护者尚未完成进入问题、答案和令牌密钥配置" }, 503, cors.headers);
    }
    if (body?.action === "question") return respond({ question }, 200, cors.headers);

    const admin = createAdminClient();
    if (body?.action === "verify") {
      const key = await fingerprint(req, secret);
      const { data: attempt, error } = await admin.rpc("consume_workbench_attempt", { p_fingerprint_hash: key }).maybeSingle();
      if (error) throw error;
      if (!attempt?.allowed) return respond({ error: "尝试次数过多，请 15 分钟后再试。" }, 429, cors.headers);
      if (typeof body.answer !== "string" || !answerMatches(body.answer, answer)) {
        return respond({ error: "答案不正确，请再试一次。" }, 401, cors.headers);
      }
      const { error: clearError } = await admin.rpc("clear_workbench_attempt", { p_fingerprint_hash: key });
      if (clearError) console.error("Unable to clear answer attempts", clearError.message);
      return respond({ token: await issueToken(secret), expiresIn: TOKEN_LIFETIME_SECONDS }, 200, cors.headers);
    }

    const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] || "";
    if (!await tokenIsValid(bearer, secret)) return respond({ error: "访问凭证无效或已过期，请重新答题。" }, 401, cors.headers);

    if (body?.action === "read") {
      const { data, error } = await admin.from("shared_workbench").select("data,revision").eq("id", 1).single();
      if (error) throw error;
      return respond({ data: data.data, revision: Number(data.revision) }, 200, cors.headers);
    }

    if (body?.action === "save") {
      if (!body.data || typeof body.data !== "object" || !Array.isArray(body.data.events) || !Array.isArray(body.data.models)) {
        return respond({ error: "工作台数据格式不正确" }, 400, cors.headers);
      }
      if (encoder.encode(JSON.stringify(body.data)).length > 2_000_000) return respond({ error: "工作台数据超过 2 MB 限制" }, 413, cors.headers);
      const revision = Number(body.revision);
      if (!Number.isSafeInteger(revision) || revision < 1) return respond({ error: "数据版本号无效" }, 400, cors.headers);
      const { data: updated, error } = await admin.from("shared_workbench")
        .update({ data: body.data, revision: revision + 1, updated_at: new Date().toISOString() })
        .eq("id", 1).eq("revision", revision).select("revision").maybeSingle();
      if (error) throw error;
      if (!updated) {
        const { data: latest, error: readError } = await admin.from("shared_workbench").select("revision").eq("id", 1).single();
        if (readError) throw readError;
        return respond({ error: "共享数据已有更新", revision: Number(latest.revision) }, 409, cors.headers);
      }
      return respond({ revision: Number(updated.revision) }, 200, cors.headers);
    }

    return respond({ error: "未知操作" }, 400, cors.headers);
  } catch (error) {
    console.error("workbench function error", error);
    return respond({ error: error instanceof Error ? error.message : "服务器内部错误" }, 500, cors.headers);
  }
});
