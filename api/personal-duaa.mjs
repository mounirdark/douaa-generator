import library from "../data/duas.json" with { type: "json" };
import { detectsCrisis, redactContactDetails, sourceKind, rankDuas } from "../personal-duaa-shared.mjs";
import { SYSTEM_PROMPT } from "./prompt.mjs";

const categoryIds = library.categories.map(({ id }) => id);
const sources = library.duas.filter(sourceKind);
const sourceIds = new Set(sources.map(({ id }) => id));
const defaultModel = "gpt-5-mini";
const openRouterDefaultModel = "nvidia/nemotron-3.5-super-vl:free";
const maxBodyBytes = 32768;
const schema = {
  type: "object",
  additionalProperties: false,
  required: ["status", "themes", "title", "empathetic_message", "personal_duaa", "related_duaa_ids"],
  properties: {
    status: { type: "string", enum: ["ok", "crisis", "unclear"] },
    themes: { type: "array", items: { type: "string" } },
    title: { type: "string" },
    empathetic_message: { type: "string" },
    personal_duaa: { type: "string" },
    related_duaa_ids: { type: "array", items: { type: "string" } }
  }
};

function generationError(code) {
  return Object.assign(new Error(code), { code });
}

function reply(payload, status = 200, headers = {}) {
  return Response.json(payload, { status, headers: {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers
  } });
}

async function parseBody(request) {
  if (!request.body || Number(request.headers.get("Content-Length")) > maxBodyBytes) return null;
  const reader = request.body.getReader();
  const buffer = new Uint8Array(maxBodyBytes);
  let size = 0;
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      if (size + chunk.value.length > maxBodyBytes) {
        void reader.cancel().catch(() => {});
        return null;
      }
      buffer.set(chunk.value, size);
      size += chunk.value.length;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, size)));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function validShape(result) {
  if (!result || typeof result !== "object" || Object.keys(result).length !== schema.required.length) return false;
  return Object.entries(schema.properties).every(([key, spec]) => {
    const value = result[key];
    return spec.type === "array"
      ? Array.isArray(value) && value.length <= 8 && value.every((item) =>
        typeof item === "string" && item.length <= 200 && (!spec.items.enum || spec.items.enum.includes(item)))
      : typeof value === "string" && value.length <= 1500 && (!spec.enum || spec.enum.includes(value));
  });
}

function validProse(text, limit) {
  return text.trim().length > 0 && text.length <= limit &&
    redactContactDetails(text) === text &&
    !/[<>\u0000-\u0008\u202a-\u202e]|www\.|\p{Script=Arabic}|\b\d+\s*:\s*\d+\b|\b(?:coran|hadith|sunna|sourate|verset|alquran|bukhari|sahih)\b|[«»]|\b(?:allah|le prophète)\s+(?:a dit|dit|a promis|promet|garantit)/iu.test(text);
}

function libraryFallback(message, categories = []) {
  const related = rankDuas(sources, message, categories).slice(0, 3);
  return {
    status: "fallback",
    related: related.map(({ id }) => id),
    related_duas: related.map(({ id, title, arabic, transliteration, french, source, referenceDetails, authenticity, categories: themes }) => ({
      id, title, arabic, transliteration, french, source, referenceDetails, authenticity, categories: themes
    }))
  };
}

async function generate(env, message, categories, variation, fetchModel) {
  const usingOpenRouter = Boolean(env.OPENROUTER_API_KEY);
  const apiKey = env.OPENROUTER_API_KEY || env.OPENAI_API_KEY;
  const model = usingOpenRouter
    ? env.OPENROUTER_MODEL || openRouterDefaultModel
    : env.OPENAI_MODEL || defaultModel;
  const endpoint = usingOpenRouter
    ? "https://openrouter.ai/api/v1/responses"
    : "https://api.openai.com/v1/responses";
  const candidates = rankDuas(sources, message, categories).slice(0, 12);
  const candidateIds = new Set(candidates.map(({ id }) => id));
  const catalog = candidates.map(({ id, title, categories: themes, situations, french, meaning, context }) => ({
    id, title, themes, situations,
    inspiration: (meaning || context || french || "").slice(0, 350)
  }));
  const headers = { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" };
  if (usingOpenRouter) {
    headers["HTTP-Referer"] = env.SITE_ORIGIN || "https://douaagenerator.fr";
    headers["X-Title"] = "Douaa Generator";
  }
  const upstream = await fetchModel(endpoint, {
    method: "POST",
    headers,
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      model,
      instructions: SYSTEM_PROMPT,
      input: JSON.stringify({ message, categories, variation, themes: categoryIds, catalog }),
      store: false,
      reasoning: { effort: usingOpenRouter ? "low" : "minimal" },
      max_output_tokens: 5000,
      text: { format: { type: "json_schema", name: "personal_duaa", strict: true, schema } }
    })
  });
  if (!upstream.ok) throw generationError(`provider_http_${upstream.status}`);
  let response;
  try {
    response = await upstream.json();
  } catch {
    throw generationError("provider_invalid_json");
  }
  if (response.status !== "completed") throw generationError(`provider_${response.status || "incomplete"}`);
  const content = response.output?.filter(({ type }) => type === "message").flatMap(({ content }) => content) || [];
  const output = content.find(({ type }) => type === "output_text");
  if (!output || content.some(({ type }) => type === "refusal")) throw generationError("provider_no_output_or_refusal");
  let result;
  try {
    result = JSON.parse(output.text);
  } catch {
    throw generationError("provider_malformed_output");
  }
  if (!validShape(result)) throw generationError("provider_invalid_shape");
  if (result.status !== "ok") return { status: result.status };
  if (result.themes.some((id) => !categoryIds.includes(id)) ||
      result.related_duaa_ids.some((id) => !sourceIds.has(id) || !candidateIds.has(id))) {
    throw generationError("provider_invalid_identifiers");
  }

  const title = result.title.trim();
  const empathy = result.empathetic_message.trim();
  const prayer = result.personal_duaa.trim();
  if (!validProse(title, 100) || !validProse(empathy, 400) || !validProse(prayer, 1000) ||
      !/^Ô Allah\b/i.test(prayer) || prayer.length < 60) throw generationError("provider_invalid_prose");

  const keywordMatches = rankDuas(sources, message, categories);
  const ranked = rankDuas(sources, message, categories, result.themes);
  const related = [...new Set([
    ...keywordMatches.slice(0, 1).map(({ id }) => id),
    ...result.related_duaa_ids,
    ...ranked.map(({ id }) => id)
  ])].slice(0, 3);
  return { status: "ok", title, empathy, prayer, related: [...new Set(related)].slice(0, 3) };
}

export async function handleRequest(request, env, fetchModel = fetch) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/personal-duaa" || url.search) return reply({ status: "not_found" }, 404);
  const requestOrigin = request.headers.get("Origin");
  const allowedOrigin = env.SITE_ORIGIN || url.origin;
  if (requestOrigin !== allowedOrigin) return reply({ status: "origin" }, 403);
  const corsHeaders = { "Access-Control-Allow-Origin": allowedOrigin, Vary: "Origin" };
  const respond = (payload, status = 200, headers = {}) =>
    reply(payload, status, { ...corsHeaders, ...headers });
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: {
      ...corsHeaders,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "600"
    } });
  }
  if (request.method !== "POST") return respond({ status: "method" }, 405, { Allow: "POST, OPTIONS" });
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return respond({ status: "format" }, 415);
  }

  const body = await parseBody(request);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const categories = body?.categories;
  const variation = body?.variation ?? 0;
  if (!message || !Array.isArray(categories) || categories.length > 8 ||
      !categories.every((id) => categoryIds.includes(id)) ||
      !Number.isSafeInteger(variation) || variation < 0 || variation > 10000) {
    return respond({ status: "invalid" }, 400);
  }
  if (detectsCrisis(message)) return respond({ status: "crisis" });
  if (!/\p{L}/u.test(message)) return respond({ status: "unclear" });

  try {
    if (!env.OPENROUTER_API_KEY && !env.OPENAI_API_KEY) {
      return respond(libraryFallback(message, categories));
    }
    const client = request.headers.get("CF-Connecting-IP") || "unknown";
    const ip = await env.CLIENT_LIMIT.limit({ key: client });
    if (!ip.success) return respond({ status: "limited" }, 429, { "Retry-After": "60" });
    const site = await env.SITE_LIMIT.limit({ key: "personal-duaa" });
    if (!site.success) return respond({ status: "limited" }, 429, { "Retry-After": "60" });
    const cleanMessage = redactContactDetails(message);
    try {
      return respond(await generate(env, cleanMessage, [...new Set(categories)], variation, fetchModel));
    } catch {
      return respond(libraryFallback(cleanMessage, categories));
    }
  } catch {
    return respond(libraryFallback(redactContactDetails(message), categories));
  }
}

export default { fetch: (request, env) => handleRequest(request, env) };
