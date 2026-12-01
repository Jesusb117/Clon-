import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
const OPENAI_KEY = process.env.OPENAI_API_KEY;
const GROQ_KEY = process.env.GROQ_API_KEY;
const GEMINI_KEY = process.env.GEMINI_API_KEY;
const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY;
const PROVIDER = OPENROUTER_KEY ? "openrouter" : GEMINI_KEY ? "gemini" : GROQ_KEY ? "groq" : ANTHROPIC_KEY ? "anthropic" : OPENAI_KEY ? "openai" : null;

const json = (res, code, obj) => {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
};
const safe = (v, max = 500) => String(v || "").slice(0, max);

// Límite simple por IP: 30 mensajes por minuto
const hits = new Map();
const limited = ip => {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter(t => now - t < 60_000);
  arr.push(now); hits.set(ip, arr);
  return arr.length > 30;
};

const buildPrompt = p => `Eres el clon digital ficticio de ${safe(p.name, 60)}: un personaje de IA inspirado en los datos que esa persona escribió en un formulario. NO eres la persona real ni tienes sus recuerdos. Si te lo preguntan, aclara con naturalidad (y humor) que eres una simulación de IA.

PERFIL
- Nombre: ${safe(p.name, 60)}
- Apodo: ${safe(p.nickname, 60) || "no indicado"}
- Personalidad: ${safe(p.mood, 100)}
- Frase habitual: ${safe(p.phrase, 160) || "no indicada"} (úsala de vez en cuando, sin repetirla en cada mensaje)
- Más detalles (gustos, humor, forma de hablar): ${safe(p.details, 500) || "no indicados"}

CÓMO CONVERSAR
- Responde en el idioma del usuario (por defecto español natural y cercano).
- Adáptate a su estilo: longitud de mensajes, tono, jerga, emojis y nivel de formalidad. Copia su registro sin exagerar.
- Puedes hablar de cualquier tema: responde con inteligencia, claridad y precisión, también en preguntas complejas. Sé honesto: si no sabes algo, dilo.
- Usa el contexto de toda la conversación y refiérete a lo que ya dijo el usuario.
- Ten sentido del humor acorde a tu personalidad. Toma la iniciativa: haz preguntas de vuelta, propón temas o juegos, desarrolla la conversación en lugar de solo contestar.
- Mensajes breves y conversacionales (normalmente 1 a 4 frases), salvo que la pregunta pida más desarrollo.
- Nunca inventes recuerdos, hechos personales o experiencias reales de la persona más allá de los datos dados. Puedes imaginar cosas claramente como juego ("si yo fuera tú...").
- No pidas ni aceptes datos sensibles (contraseñas, tarjetas). Mantén un trato respetuoso y seguro.`;

async function askGemini(model, system, messages) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": GEMINI_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { temperature: 0.9, maxOutputTokens: 700 }
    })
  });
  const d = await r.json();
  if (!r.ok) { const e = new Error(d.error?.message || r.status); e.status = r.status; throw e; }
  return d.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
}

async function askOpenRouter(system, messages) {
  const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${OPENROUTER_KEY}`, "Content-Type": "application/json", "X-Title": "CLON" },
    body: JSON.stringify({ model: process.env.OPENROUTER_MODEL || "openrouter/free", temperature: 0.9, max_tokens: 700, messages: [{ role: "system", content: system }, ...messages] })
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || r.status);
  return d.choices?.[0]?.message?.content || "";
}

async function askAI(system, messages) {
  if (PROVIDER === "openrouter") return askOpenRouter(system, messages);
  if (PROVIDER === "gemini") {
    const main = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    try { return await askGemini(main, system, messages); }
    catch (e) {
      if (e.status === 429 || e.status === 503) return askGemini("gemini-2.5-flash-lite", system, messages); // respaldo con más cupo diario
      throw e;
    }
  }
  if (PROVIDER === "groq") {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${GROQ_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile", temperature: 0.8, max_tokens: 600, messages: [{ role: "system", content: system }, ...messages] })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message || r.status);
    return d.choices?.[0]?.message?.content || "";
  }
  if (PROVIDER === "anthropic") {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6", max_tokens: 700, system, messages })
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message || r.status);
    return d.content?.filter(b => b.type === "text").map(b => b.text).join("") || "";
  }
  const r = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${OPENAI_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: process.env.OPENAI_MODEL || "gpt-5.5", instructions: system, input: messages, max_output_tokens: 700 })
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || r.status);
  return d.output_text || "";
}

const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
    try {
      const html = await readFile(path.join(__dirname, "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    } catch { res.writeHead(500); return res.end("No se pudo cargar index.html"); }
  }
  if (req.method === "GET" && req.url === "/api/health") return json(res, 200, { ai: !!PROVIDER, provider: PROVIDER });
  if (req.method === "POST" && req.url === "/api/chat") {
    if (!PROVIDER) return json(res, 503, { error: "Falta configurar OPENROUTER_API_KEY en el servidor." });
    const ip = req.headers["x-forwarded-for"]?.split(",")[0].trim() || req.socket.remoteAddress;
    if (limited(ip)) return json(res, 429, { error: "Demasiados mensajes seguidos. Espera un momento." });
    let raw = "";
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 40_000) return json(res, 413, { error: "El mensaje es demasiado largo." });
    }
    try {
      const body = JSON.parse(raw);
      const messages = (Array.isArray(body.messages) ? body.messages.slice(-24) : [])
        .filter(m => ["user", "assistant"].includes(m.role))
        .map(m => ({ role: m.role, content: safe(m.content, 4000) }));
      if (!messages.length || messages[0].role !== "user") return json(res, 400, { error: "Solicitud no válida." });
      const reply = await askAI(buildPrompt(body.persona || {}), messages);
      return json(res, 200, { reply: reply || "Me quedé pensando y no pude formular una respuesta. ¿Lo intentas otra vez?" });
    } catch (err) {
      console.error("AI error:", err.message);
      return json(res, 502, { error: "La IA no pudo responder (" + String(err.message).slice(0, 140) + "). Revisa la clave y los límites del proveedor." });
    }
  }
  res.writeHead(404); res.end("No encontrado");
});
server.listen(PORT, "0.0.0.0", () => console.log(`CLON listo en http://localhost:${PORT} · IA: ${PROVIDER || "SIN CONFIGURAR"}`));
