import * as dotenv from "dotenv";

dotenv.config();

const generateEmbeddings = async () => {
  const apiKey = process.env.VOYAGE_API_KEY;
  const model = process.env.VOYAGE_MODEL || "voyage-3";

  if (!apiKey) {
    throw new Error("Missing VOYAGE_API_KEY in .env");
  }

  const url = "https://ai.mongodb.com/v1/embeddings";
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };

  const data = {
    input: [
      "MongoDB is redefining what a database is in the AI era.",
      "Voyage AI embedding and reranking models are state-of-the-art.",
    ],
    model,
  };

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error(`Embedding API error: ${response.status} ${await response.text()}`);
  }

  const result = await response.json();

  console.log("first embedding length:", result.data?.[0]?.embedding?.length);
  console.log(JSON.stringify(result, null, 2));
};

generateEmbeddings().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
