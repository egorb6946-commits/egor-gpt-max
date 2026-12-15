const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "40kb" }));
app.use("/api/", rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false }));
app.use(express.static("public"));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.GROQ_API_KEY) });
});

app.post("/api/chat", async (req, res) => {
  try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) return res.status(503).json({ error: "Сервер ещё не настроен: добавьте GROQ_API_KEY в Secrets." });

    const incoming = req.body?.messages;
    if (!Array.isArray(incoming) || incoming.length === 0 || incoming.length > 20) {
      return res.status(400).json({ error: "Некорректная история чата." });
    }

    const messages = [{
      role: "system",
      content: "Ты EGOR GPT MAX — дружелюбный, полезный ИИ-помощник. Отвечай на языке пользователя, обычно по-русски. Будь ясным и безопасным."
    }];

    for (const item of incoming) {
      if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") {
        return res.status(400).json({ error: "Некорректное сообщение." });
      }
      const content = item.content.trim();
      if (!content || content.length > 4000) return res.status(400).json({ error: "Сообщение пустое или слишком длинное." });
      messages.push({ role: item.role, content });
    }

    const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages,
        temperature: 0.7,
        max_completion_tokens: 900
      })
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("Groq API error:", upstream.status, data?.error?.message || "unknown");
      return res.status(502).json({ error: "ИИ-сервис вернул ошибку. Проверьте API-ключ, доступ и лимиты Groq." });
    }

    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== "string" || !reply.trim()) {
      return res.status(502).json({ error: "ИИ не вернул текстовый ответ." });
    }
    res.json({ reply: reply.trim() });
  } catch (error) {
    console.error("Chat route error:", error.message);
    res.status(500).json({ error: "Внутренняя ошибка сервера." });
  }
});

app.listen(PORT, "0.0.0.0", () => console.log(`EGOR GPT MAX listening on ${PORT}`));
