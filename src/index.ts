import * as dotenv from "dotenv";
import { MongoClient } from "mongodb";

dotenv.config();

const getEnv = (key: string, fallback?: string): string => {
  const val = process.env[key] ?? fallback;
  if (val === undefined || val === "") {
    throw new Error(`Missing required env var ${key}`);
  }
  return val;
};

const buildMongoUri = (): string => {
  const raw = getEnv("DB_URI");
  const password = process.env.DB_PASSWORD || "";
  return raw.includes("<db_password>")
    ? raw.replace("<db_password>", encodeURIComponent(password))
    : raw;
};

const DB_NAME = process.env.DB_NAME || "sample_mflix";
const COLLECTION_NAME = process.env.COLLECTION_NAME || "embedded_movies";
const VECTOR_INDEX_NAME = process.env.VECTOR_INDEX_NAME || "plot_embeddings";
const VECTOR_PATH =
  process.env.VECTOR_PATH ||
  // default to the 1536-d field that exists in the sample data
  "plot_embedding";
const VOYAGE_MODEL = process.env.VOYAGE_MODEL || "voyage-code-2";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-1.5-flash-latest";
const LIMIT = Number(process.env.VECTOR_LIMIT || "5");
const NUM_CANDIDATES =
  Number(process.env.VECTOR_CANDIDATES || process.env.VECTOR_CANDIATES || "200") || 200;

const embed = async (texts: string[]): Promise<number[][]> => {
  const apiKey = getEnv("VOYAGE_API_KEY");
  const response = await fetch("https://ai.mongodb.com/v1/embeddings", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ input: texts, model: VOYAGE_MODEL }),
  });

  if (!response.ok) {
    throw new Error(`Voyage API ${response.status}: ${await response.text()}`);
  }

  const json = (await response.json()) as { data: { embedding: number[] }[] };
  return json.data.map((d) => d.embedding);
};

type Hit = { title?: string; year?: number; plot?: string; score?: number };

const vectorSearch = async (query: string): Promise<Hit[]> => {
  const uri = buildMongoUri();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });

  try {
    await client.connect();
    const db = client.db(DB_NAME);
    const collection = db.collection(COLLECTION_NAME);

    const [queryVector] = await embed([query]);

    const pipeline = [
      {
        $vectorSearch: {
          index: VECTOR_INDEX_NAME,
          path: VECTOR_PATH,
          queryVector,
          limit: LIMIT,
          numCandidates: NUM_CANDIDATES,
        },
      },
      {
        $project: {
          _id: 0,
          title: 1,
          year: 1,
          plot: 1,
          score: { $meta: "vectorSearchScore" },
        },
      },
    ];

    const results = (await collection.aggregate(pipeline).toArray()) as Hit[];
    return results;
  } finally {
    await client.close().catch(() => { });
  }
};

const generateWithGemini = async (query: string, hits: Hit[]): Promise<string> => {
  const apiKey = getEnv("GEMINI_API_KEY");
  if (!hits.length) return "No results to ground an answer.";

  const contextLines = hits.map((h, i) => {
    const plot = h.plot ? h.plot.slice(0, 600) : "";
    return `${i + 1}) ${h.title ?? "Untitled"} (${h.year ?? "n/a"}): ${plot}`;
  });

  const prompt = [
    "You are a concise movie assistant. Answer using only the provided context. Cite the item numbers you used.",
    "Context:",
    ...contextLines,
    `Question: ${query}`,
    "Answer with 2-4 sentences and cite like [1], [2] as needed.",
  ].join("\n");

  const body = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
  };

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  }

  const json = await res.json();
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  return text ?? "No answer returned.";
};

const main = async () => {
  const argQuery = process.argv.slice(2).join(" ").trim();
  const query =
    argQuery ||
    "Tales of the night";

  const results = await vectorSearch(query);
  console.log(`Query: "${query}"`);
  results.forEach((doc, i) => {
    const score =
      typeof doc.score === "number" ? doc.score.toFixed(3) : String(doc.score ?? "n/a");
    console.log(`${i + 1}. ${doc.title} (${doc.year}) — score ${score}`);
  });

  if (process.env.GEMINI_API_KEY) {
    const answer = await generateWithGemini(query, results.slice(0, 5));
    console.log("\nAI answer (Gemini):\n", answer);
  } else {
    console.log("\n(GEMINI_API_KEY not set; skipping generation.)");
  }
};

main().catch((err) => {
  console.error("Search failed:", err.message);
  process.exit(1);
});
