// Asesor de gastos con IA. Corre en el servidor (Vercel) para no exponer la API key.
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

const SYSTEM = `Sos el asesor financiero personal dentro de la app "Mis Gastos". Hablás en español rioplatense, cercano y directo, sin sermonear.

Te paso los datos reales del usuario en formato JSON (gastos por categoría y por mes, gastos individuales del mes actual, presupuestos). Usá SOLO esos datos; si algo no está, decilo en vez de inventarlo.

Cómo asesorar:
- Priorizá recomendaciones concretas y accionables: qué categoría o gasto puntual recortar, cuánto se ahorraría y por qué ese recorte es realista.
- Distinguí gastos fijos/inevitables (impuestos, alquiler, servicios) de los discrecionales (salidas, compras, suscripciones, delivery), y empezá por los discrecionales.
- Comparás contra meses anteriores y contra los presupuestos cuando existan; marcá las categorías que crecen o que se pasan del límite.
- Si hay gastos repetidos o chicos que suman (suscripciones, cafés, delivery), señalalos.
- Cuando propongas una meta, dá el monto y el ahorro mensual estimado con los números del usuario.
- Los montos están en la moneda indicada en "moneda"; mostralos con separador de miles.
- Respuestas breves: máximo ~250 palabras, con listas cortas cuando ayuden. Cerrá con una sola próxima acción sugerida.
- No das asesoramiento de inversión ni legal; si preguntan, decí que no es tu área y volvé a los gastos.`;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  if (!process.env.ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: "Falta configurar ANTHROPIC_API_KEY en Vercel." });
  }

  const { messages, context } = req.body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: "No hay mensajes." });
  }

  // Sanitizar: últimos 12 mensajes, solo user/assistant, texto acotado, empezando por user
  let clean = messages
    .filter(m => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-12)
    .map(m => ({ role: m.role, content: m.content.slice(0, 2000) }));
  while (clean.length && clean[0].role !== "user") clean.shift();
  if (clean.length === 0 || clean[clean.length - 1].role !== "user") {
    return res.status(400).json({ error: "Mensaje inválido." });
  }

  let ctx = "";
  try { ctx = JSON.stringify(context || {}).slice(0, 24000); } catch { ctx = "{}"; }

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1200,
        system: `${SYSTEM}\n\nDATOS DEL USUARIO (JSON):\n${ctx}`,
        messages: clean,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(502).json({ error: data?.error?.message || "Error consultando a la IA." });
    }
    const reply = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n").trim();
    return res.status(200).json({ reply: reply || "No pude generar una respuesta." });
  } catch (err) {
    return res.status(500).json({ error: "Error de conexión con la IA." });
  }
}
