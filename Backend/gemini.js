import { GoogleGenAI } from "@google/genai";
import { config } from "dotenv";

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
  {
    maxAttempts = 3,
    maxWaitMs = 5_000,
    requestTimeoutMs = 10_000,
    maxElapsedMs = 15_000,
  } = {},
) {
  let waitedMs = 0;
  const startTime = Date.now();

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const remainingsMs = maxElapsedMs - (Date.now() - startTime);

    if (remainingsMs <= 0) {
      throw new Error("Gemini request exceeded total time budget");
    }

    const callParams = {
      ...params,
      config: {
        ...params.config,
        httpOptions: {
          ...params.config?.httpOptions,
          timeout: Math.min(requestTimeoutMs, remainingsMs),
        },
      },
    };

    console.log(`Attempt ${attempt} of ${maxAttempts} starting.`);

    try {
      return await ai.models.generateContent(callParams);
    } catch (error) {
      const status = error?.status;
      const isAbortError = error?.name === "AbortError";

      if (status !== 429 && status !== 503 && !isAbortError) {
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

      const elapsedMs = Date.now() - startTime;

      if (
        waitedMs + delayMs > maxWaitMs ||
        elapsedMs + delayMs >= maxElapsedMs
      ) {
        throw error;
      }

      console.log(
        `Retrying after ${isAbortError ? "Timeout" : status} in ${(delayMs / 1000).toFixed(1)}s` +
          ` (attempt ${attempt} of ${maxAttempts})`,
      );

      await sleep(delayMs);
      waitedMs += delayMs;
    }
  }
}

export { ai };
