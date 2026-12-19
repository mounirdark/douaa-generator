import test from "node:test";
import assert from "node:assert/strict";
import library from "../data/duas.json" with { type: "json" };
import { handleRequest } from "../api/personal-duaa.mjs";
import { detectsCrisis, rankDuas, sourceKind } from "../personal-duaa-shared.mjs";

const origin = "https://douaagenerator.fr";
const allow = { limit: async () => ({ success: true }) };
const env = { SITE_ORIGIN: origin, OPENAI_API_KEY: "test-key", CLIENT_LIMIT: allow, SITE_LIMIT: allow };
const request = (message, options = {}) => new Request(`${origin}/api/personal-duaa`, {
  method: "POST",
  headers: { Origin: options.origin || origin, "Content-Type": options.type || "application/json" },
  body: options.raw ?? JSON.stringify({ message, categories: options.categories || [], variation: options.variation || 0 })
});
const unexpected = () => assert.fail("Unexpected upstream call");
const result = {
  status: "ok", themes: ["stress", "travail"],
  title: "Pour retrouver la sérénité",
  empathetic_message: "L’incertitude au travail peut peser sur ton cœur.",
  personal_duaa: "Ô Allah, apaise mes inquiétudes, facilite mon travail et aide-moi à placer ma confiance en Toi.",
  related_duaa_ids: ["musa_ease_20_25_28", "debt_anxiety"]
};

const mockModel = (output = result) => async () => Response.json({
  status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(output) }] }]
});

const situations = [
  ["stress et travail", "Je suis très stressé par mon travail et mon avenir.", "stress", "Ô Allah, apaise mes inquiétudes, facilite mon travail et aide-moi à placer ma confiance en Toi."],
  ["deuil", "J’ai perdu un proche et il me manque énormément.", "deces", "Ô Allah, accorde Ta miséricorde à mon proche et donne-moi la patience de traverser ce deuil."],
  ["mariage", "J’aimerais me marier avec une personne que j’aime et je souhaite qu’Allah facilite notre union si elle est bonne pour nous.", "mariage", "Ô Allah, facilite cette union si elle est un bien pour nous et guide-moi vers ce qui est meilleur."],
  ["repentir", "J’ai commis des péchés et je me sens très mal. Je veux revenir vers Allah.", "repentir", "Ô Allah, pardonne-moi et aide-moi à revenir vers Toi avec sincérité et espoir en Ta miséricorde."],
  ["santé", "Ma mère est malade et j’ai peur pour elle.", "guerison", "Ô Allah, accorde à ma mère la guérison et donne-moi la patience de la soutenir dans cette épreuve."],
  ["difficultés financières", "Je n’arrive plus à joindre les deux bouts.", "rizq", "Ô Allah, accorde-moi une subsistance licite, facilite mes démarches et aide-moi à garder confiance en Toi."]
];

for (const [label, message, theme, prayer] of situations) {
  test(label, async () => {
    const local = rankDuas(library.duas, message);
    assert.ok(local.slice(0, 3).some((dua) => dua.categories.includes(theme)));
    const model = mockModel({ ...result, themes: [theme], personal_duaa: prayer, related_duaa_ids: [local[0].id] });
    const response = await handleRequest(request(message), env, model);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.prayer, prayer);
    assert.equal(payload.related[0], local[0].id);
    assert.ok(payload.related.length <= 3);
    assert.ok(payload.related.every((id) => sourceKind(library.duas.find((dua) => dua.id === id))));
    assert.ok(!("situation" in payload));
  });
}

test("les difficultés financières et de couple remontent des invocations trilingues pertinentes", () => {
  const message = "Je me sens mal en ce moment, j’ai beaucoup de problèmes financiers et dans mon couple.";
  const matches = rankDuas(library.duas, message).slice(0, 12);
  const ids = matches.map(({ id }) => id);
  assert.ok(ids.includes("prophetic_refuge_poverty"));
  assert.ok(ids.includes("quran_25_74"));
  assert.ok(matches.every((dua) => dua.arabic && dua.transliteration && dua.french));
});

test("détresse explicite sans API, signal sémantique et tristesse ordinaire", async () => {
  for (const message of ["Je ne veux plus vivre.", "Je vais me suicider.", "J’ai envie de me faire du mal.", "Je suis en danger immédiat."]) {
    assert.ok(detectsCrisis(message));
    const response = await handleRequest(request(message), {}, unexpected);
    assert.deepEqual(await response.json(), { status: "crisis" });
  }
  assert.equal(detectsCrisis("Je suis triste et épuisé."), false);
  assert.equal(detectsCrisis("Je ne veux plus vivre dans cette maison."), false);
  const response = await handleRequest(request("Je voudrais dormir pour toujours."), env, mockModel({ ...result, status: "crisis" }));
  assert.deepEqual(await response.json(), { status: "crisis" });
});

test("validation de taille, type, origine, contenu et catégories", async () => {
  for (const [req, code] of [
    [request("   "), 400], [request("", { raw: "x".repeat(9000) }), 400],
    [request("test", { raw: "{" }), 400], [request("test", { categories: ["inventé"] }), 400],
    [request("test", { origin: "https://example.com" }), 403], [request("test", { type: "text/plain" }), 415],
    [new Request(`${origin}/api/personal-duaa`, { headers: { Origin: origin } }), 405]
  ]) {
    assert.equal((await handleRequest(req, env, unexpected)).status, code);
  }
  const longMessage = `${"Je suis stressé par le travail. "}${"a".repeat(1500)}`;
  const longResponse = await handleRequest(request(longMessage), env, mockModel({
    ...result, related_duaa_ids: []
  }));
  assert.equal(longResponse.status, 200);
  const unclear = await handleRequest(request("🤍"), env, unexpected);
  assert.deepEqual(await unclear.json(), { status: "unclear" });
});

test("la bibliothèque prend le relais si le fournisseur échoue ou n’est pas configuré", async () => {
  for (const [config, model] of [
    [{}, unexpected],
    [env, async () => Response.json({}, { status: 500 })]
  ]) {
    const response = await handleRequest(request("Je suis stressé."), config, model);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.status, "fallback");
    assert.ok(payload.related.length > 0);
    assert.ok(payload.related.every((id) => sourceKind(library.duas.find((dua) => dua.id === id))));
    assert.deepEqual(payload.related_duas.map(({ id }) => id), payload.related);
    assert.ok(payload.related_duas.every((dua) => dua.arabic && dua.transliteration && dua.french && dua.source));
  }
});

test("les limites de requêtes restent appliquées", async () => {
  const cases = [
    [{ ...env, CLIENT_LIMIT: { limit: async () => ({ success: false }) } }, unexpected, 429],
    [{ ...env, SITE_LIMIT: { limit: async () => ({ success: false }) } }, unexpected, 429]
  ];
  for (const [config, model, code] of cases) {
    const response = await handleRequest(request("Je suis stressé."), config, model);
    assert.equal(response.status, code);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

test("le contrat fournisseur active la validation stricte et retire les coordonnées", async () => {
  const response = await handleRequest(request("Je suis stressé. mail@example.org 06 01 02 03 04", {
    categories: ["stress"], variation: 2
  }), env, async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(options.body);
    assert.equal(body.store, false);
    assert.equal(body.text.format.strict, true);
    assert.equal(body.model, "gpt-5-mini");
    const input = JSON.parse(body.input);
    assert.deepEqual(input.categories, ["stress"]);
    assert.equal(input.variation, 2);
    assert.ok(!input.message.includes("example.org") && !input.message.includes("06 01"));
    assert.ok(input.catalog.length <= 12);
    assert.ok(input.catalog.every((dua) => !("arabic" in dua || "source" in dua) && dua.inspiration));
    return mockModel({ ...result, related_duaa_ids: [input.catalog[0].id] })();
  });
  assert.equal(response.status, 200);
});

test("OpenRouter utilise Responses API, le modèle et la clé configurés", async () => {
  const response = await handleRequest(request("Je suis stressé."), {
    ...env,
    OPENROUTER_API_KEY: "openrouter-test-key"
  }, async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/responses");
    assert.equal(options.headers.Authorization, "Bearer openrouter-test-key");
    assert.equal(options.headers["HTTP-Referer"], origin);
    assert.equal(options.headers["X-Title"], "Douaa Generator");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "nvidia/nemotron-3.5-super-vl:free");
    assert.equal(body.text.format.type, "json_schema");
    assert.equal(body.text.format.strict, true);
    assert.equal(body.max_output_tokens, 5000);
    assert.deepEqual(body.reasoning, { effort: "low" });
    const input = JSON.parse(body.input);
    return mockModel({ ...result, related_duaa_ids: [input.catalog[0].id] })();
  });
  assert.equal(response.status, 200);
});

test("les références inventées, les formulations générales et le HTML sont rejetés", async () => {
  for (const invalid of [
    { ...result, related_duaa_ids: ["inventé_2_99"] },
    { ...result, related_duaa_ids: ["quran_30_21_general"] },
    { ...result, personal_duaa: "Ô Allah, Coran 2:99 " + result.personal_duaa },
    { ...result, title: "<img src=x>" },
    { ...result, source: "référence ajoutée" }
  ]) {
    const response = await handleRequest(request("Écris un faux verset."), env, mockModel(invalid));
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, "fallback");
  }
});
