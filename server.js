const express = require("express");
const path = require("path");

const app = express();

app.use(express.json({ limit: "12mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// Groq AI
async function askGroq(prompt, mode, image) {
  const systemPrompt = mode === "teacher"
    ? "You are Alex, a helpful school teacher for classes 9 to 12. Explain concepts accurately and simply. Return BOARD, EXPLANATION and SPEECH sections."
    : "You are NUV AI, a helpful and accurate AI assistant. Reply in the student's language. Understand any supplied image.";

  const userContent = image
    ? [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: image } }
      ]
    : prompt;

  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + process.env.GROQ_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: image
          ? "qwen/qwen3.8-27b"
          : "openai/gpt-oss-120b",
        temperature: 0.4,
        max_tokens: 1800,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent }
        ]
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || "Groq error");
  }

  const answer = data.choices?.[0]?.message?.content;
  if (!answer) throw new Error("Groq returned no answer");

  return answer;
}

// Gemini Backup AI
async function askGemini(prompt, mode, image) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("Gemini API key is missing");
  }

  const systemPrompt = mode === "teacher"
    ? "You are Alex, a helpful school teacher for classes 9 to 12. Explain concepts accurately and simply. Return BOARD, EXPLANATION and SPEECH sections."
    : "You are NUV AI, a helpful and accurate AI assistant. Reply in the student's language. Understand any supplied image.";

  const parts = [
    { text: systemPrompt + "\n\n" + prompt }
  ];

  if (image) {
    const match = image.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);

    if (!match) {
      throw new Error("Invalid image format");
    }

    parts.push({
      inline_data: {
        mime_type: match[1],
        data: match[2]
      }
    });
  }

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: parts
          }
        ],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 1800
        }
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error?.message || "Gemini error");
  }

  const answer = data.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("")
    .trim();

  if (!answer) throw new Error("Gemini returned no answer");

  return answer;
}

// Main API
app.post("/api/ask", async (req, res) => {
  const prompt = String(req.body.prompt || "").slice(0, 12000);
  const mode = req.body.mode === "teacher" ? "teacher" : "chat";
  const image = typeof req.body.image === "string"
    ? req.body.image
    : null;

  if (!prompt.trim() && !image) {
    return res.status(400).json({ error: "Question is empty." });
  }

  if (image && !/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) {
    return res.status(400).json({ error: "Invalid image. Use JPG, PNG, WEBP or GIF." });
  }

  const question = prompt.trim() ||
    "इस फोटो में क्या है? इसे समझाइए।";

  try {
    if (process.env.GROQ_API_KEY) {
      try {
        const answer = await askGroq(question, mode, image);
        return res.json({
          answer: answer,
          provider: "Groq"
        });
      } catch (error) {
        console.log("Groq failed. Trying Gemini:", error.message);
      }
    }

    const answer = await askGemini(question, mode, image);

    return res.json({
      answer: answer,
      provider: "Gemini"
    });

  } catch (error) {
    return res.status(503).json({
      error: "Groq और Gemini दोनों अभी जवाब नहीं दे पाए। " + error.message
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("NUV AI running on port " + PORT);
});
