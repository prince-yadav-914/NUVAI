const express = require("express");
const path = require("path");

const app = express();

app.use(express.json({ limit: "12mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.post("/api/ask", async (req, res) => {
  try {
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
      return res.status(503).json({
        error: "Server owner has not configured the AI key."
      });
    }

    const prompt = String(req.body.prompt || "").slice(0, 12000);
    const mode = req.body.mode === "teacher" ? "teacher" : "chat";
    const image = typeof req.body.image === "string"
      ? req.body.image
      : null;

    if (!prompt.trim() && !image) {
      return res.status(400).json({
        error: "Question is empty."
      });
    }

    if (image && !/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) {
      return res.status(400).json({
        error: "Please select a valid JPG, PNG, WEBP or GIF image."
      });
    }

    const systemPrompt = mode === "teacher"
      ? "You are Alex, a helpful school teacher for classes 9 to 12. Explain concepts accurately and simply. For teaching requests, return BOARD, EXPLANATION and SPEECH sections."
      : "You are NUV AI, a helpful and accurate AI assistant. Reply in the student's language. If an image is provided, carefully understand it and answer the user's question about it.";

    const userPrompt = prompt.trim() || "इस फोटो में क्या है? इसे विस्तार से समझाइए।";

    const userContent = image
      ? [
          { type: "text", text: userPrompt },
          {
            type: "image_url",
            image_url: { url: image }
          }
        ]
      : userPrompt;

    const model = image
      ? "qwen/qwen3.8-27b"
      : "openai/gpt-oss-120b";

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: model,
          temperature: 0.4,
          max_completion_tokens: 1800,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userContent }
          ]
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error?.message || "AI provider error"
      });
    }

    res.json({
      answer: data.choices?.[0]?.message?.content || "No answer received."
    });

  } catch (error) {
    res.status(500).json({
      error: error.message
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("NUV AI running on port " + PORT);
});
