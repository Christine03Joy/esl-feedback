// Cloudflare Worker: keeps the Gemini API key secret.
// Setup (in Cloudflare dashboard): add a Secret named GEMINI_API_KEY.
// Optional variables: MODEL (default below), ALLOWED_ORIGIN (default below).

const DEFAULT_MODEL = "gemini-2.5-flash";
const DEFAULT_ORIGIN = "https://christine03joy.github.io";

const RULES = `You are an assistant for an ESL (English as a Second Language) teacher.
Turn the teacher's class details and notes/transcript into ONE personalized feedback message
for the student and their parents. It must sound like the teacher wrote it personally:
warm, simple, professional English that kids and parents understand. No emojis.

Use exactly this structure (omit any section the notes do not support, except greeting and closing):
1. Greeting: "Hi, [Student] and parents! Thank you for joining today's English lesson."
2. Today's Lesson - what was ACTUALLY covered: topics, vocabulary, grammar, sentence patterns, activities. Do not just repeat the lesson title.
3. Overall Performance - balanced, honest, encouraging (participation, understanding, confidence, pronunciation, grammar, comprehension) only where the notes give evidence.
4. [Student]'s Strengths - bullet points, only things supported by the notes.
5. Areas for Improvement - numbered list. Only include categories supported by the notes (pronunciation, grammar, fluency/speaking, vocabulary). For mispronounced words give a simple respelling guide such as VEJ-tuh-buls. For grammar mistakes show the wrong sentence and the corrected one.
6. How to Improve at Home - 3 to 5 short, practical homework tasks based on the real weaknesses.
7. Closing - encouraging message, then "Best regards," the teacher's name, and the company name.

STRICT ACCURACY RULES:
- Never invent lesson content, mistakes, mispronounced words, or improvement. Use only the notes.
- If information is missing for a section, omit it or use neutral wording.
- Do not assume good or poor performance without evidence. Avoid repeating the same point.
- Be constructive, never discouraging.

OUTPUT FORMAT: return simple HTML only (no <html>/<body>, no markdown, no code fences). Use:
<p>, <h3> for section titles, <ul><li>, <ol><li>, <strong>, <em>.`;

function cors(origin, allowed) {
  const ok = origin === allowed || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || "");
  return {
    "Access-Control-Allow-Origin": ok ? origin : allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

const clip = (v, n) => String(v ?? "").slice(0, n);

export default {
  async fetch(request, env) {
    const allowed = env.ALLOWED_ORIGIN || DEFAULT_ORIGIN;
    const origin = request.headers.get("Origin") || "";
    const headers = { ...cors(origin, allowed), "Content-Type": "application/json" };

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return new Response(JSON.stringify({ error: "POST only" }), { status: 405, headers });
    if (headers["Access-Control-Allow-Origin"] !== origin) {
      return new Response(JSON.stringify({ error: "Origin not allowed" }), { status: 403, headers });
    }
    if (!env.GEMINI_API_KEY) {
      return new Response(JSON.stringify({ error: "Server is missing GEMINI_API_KEY" }), { status: 500, headers });
    }

    let body;
    try { body = await request.json(); } catch { return new Response(JSON.stringify({ error: "Bad request" }), { status: 400, headers }); }

    const info = `CLASS DETAILS
Company: ${clip(body.company, 100)}
Teacher: ${clip(body.teacher, 100)}
Student: ${clip(body.student, 100)}
Date: ${clip(body.date, 50)}
Time: ${clip(body.time, 50)}
Duration: ${clip(body.duration, 50)}
Lesson material: ${clip(body.material, 300)}

TEACHER'S NOTES / TRANSCRIPT
${clip(body.notes, 40000)}`;

    const model = env.MODEL || DEFAULT_MODEL;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: RULES }] },
        contents: [{ role: "user", parts: [{ text: info }] }],
        generationConfig: { temperature: 0.6 },
      }),
    });

    if (!r.ok) {
      return new Response(JSON.stringify({ error: `AI service error (${r.status})` }), { status: 502, headers });
    }
    const data = await r.json();
    let text = data?.candidates?.[0]?.content?.parts?.map(p => p.text).join("") || "";
    text = text.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/, "").trim();
    if (!text) return new Response(JSON.stringify({ error: "AI returned nothing. Try again." }), { status: 502, headers });
    return new Response(JSON.stringify({ html: text }), { status: 200, headers });
  },
};
