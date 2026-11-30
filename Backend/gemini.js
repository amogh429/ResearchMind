import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function embedText(text, taskType) {
  const response = await ai.models.embedContent({
    model: `gemini-embedding-001`,
    contents: text,
    config: { outputDimensionality: 768, taskType },
  });
  return response.embeddings[0].values;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function generateWithRetry(
  params,
  { maxAttempts = 3, maxWaitMs = 5_000 } = {},
) {
  let waitedMs = 0;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (error) {
      const status = error?.status;

      if (status !== 429 && status !== 503) {
        throw error;
      }

      if (attempt === maxAttempts) {
        throw error;
      }

      let delayMs;

      if (status === 429) {
        const match = error.message?.match(/retry in ([\d.]+)s/);

        if (match) {
          delayMs = Number(match[1]) * 1000;
        }
      }
      if (!delayMs) {
        delayMs = 2 ** (attempt - 1) * 1000;
      }

      if (waitedMs + delayMs > maxWaitMs) {
        throw error;
      }

      console.log(`Retrying after ${status} in ${(delayMs / 1000).toFixed(1)}s` + ` (attempt ${attempt} of ${maxAttempts})`);

      await sleep(delayMs);
      waitedMs += delayMs;
    }
  }
}

export { ai };
