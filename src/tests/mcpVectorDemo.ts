import * as dotenv from "dotenv";
import { MongoClient } from "mongodb";

dotenv.config();

const requireEnv = (key: string) => {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required env var ${key}`);
  }
  return value;
};

const buildMongoUri = (): string => {
  const uri = requireEnv("DB_URI");
  const password = process.env.DB_PASSWORD || "";
  return uri.includes("<db_password>")
    ? uri.replace("<db_password>", encodeURIComponent(password))
    : uri;
};

const VECTOR_INDEX_NAME = process.env.VECTOR_INDEX_NAME || "knowledge_base_vector";
const VECTOR_PATH =
  process.env.VECTOR_PATH && process.env.VECTOR_PATH.trim().length > 0
    ? process.env.VECTOR_PATH
    : "vector";
const VECTOR_LIMIT = Number(process.env.VECTOR_LIMIT || "5");
const VECTOR_CANDIDATES = Number(
  process.env.VECTOR_CANDIDATES || process.env.VECTOR_CANDIATES || "100"
);

type EmbeddingResponse = {
  data: { embedding: number[] }[];
};

const embedTexts = async (texts: string[]): Promise<number[][]> => {
  const apiKey = requireEnv("VOYAGE_API_KEY");
  const model = process.env.VOYAGE_MODEL || "voyage-3";
  const response = await fetch("https://ai.mongodb.com/v1/embeddings", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ input: texts, model }),
  });

  if (!response.ok) {
    throw new Error(`Embedding API error ${response.status}: ${await response.text()}`);
  }

  const json = (await response.json()) as EmbeddingResponse;
  return json.data.map((item) => item.embedding);
};

const ensureVectorIndex = async (
  dbName: string,
  collectionName: string,
  numDimensions: number,
  client: MongoClient
) => {
  const db = client.db(dbName);

  // Check if index already exists
  const existing = await db
    .command({ listSearchIndexes: collectionName, cursor: {} })
    .then((res) => res?.cursor?.firstBatch ?? [])
    .catch(() => []);

  if (existing.some((idx: any) => idx?.name === VECTOR_INDEX_NAME)) {
    return;
  }

  await db.command({
    createSearchIndexes: collectionName,
    indexes: [
      {
        name: VECTOR_INDEX_NAME,
        definition: {
          mappings: {
            dynamic: false,
            fields: {
              [VECTOR_PATH]: {
                type: "vector",
                path: VECTOR_PATH,
                numDimensions,
                similarity: "cosine",
              },
              title: { type: "string" },
              body: { type: "string" },
            },
          },
        },
      },
    ],
  });
};

const seedAndQuery = async () => {
  const uri = buildMongoUri();
  const dbName = requireEnv("DB_NAME");
  const collectionName = "knowledge_base";

  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8000 });

  await client.connect();
  const db = client.db(dbName);
  const collection = db.collection(collectionName);

  const docs = [
    {
      title: "MongoDB + AI",
      body: "MongoDB Atlas Vector Search lets you store embeddings and run semantic search natively.",
    },
    {
      title: "Voyage Embeddings",
      body: "Voyage AI models provide high quality embeddings for retrieval augmented generation.",
    },
    {
      title: "Model Context Protocol",
      body: "The Model Context Protocol wires external tools into LLMs via lightweight servers.",
    },
  ];

  const embeddings = await embedTexts(docs.map((d) => d.body));
  const dimension = embeddings[0]?.length;
  if (!dimension) {
    throw new Error("Could not determine embedding dimension");
  }

  await ensureVectorIndex(dbName, collectionName, dimension, client);

  // Upsert documents with vectors
  await collection.bulkWrite(
    docs.map((doc, i) => ({
      updateOne: {
        filter: { title: doc.title },
        update: {
          $set: {
            ...doc,
            [VECTOR_PATH]: embeddings[i],
          },
        },
        upsert: true,
      },
    }))
  );

  const query = "How does MongoDB support AI applications?";
  const [queryVector] = await embedTexts([query]);

  const pipeline = [
    {
      $vectorSearch: {
        index: VECTOR_INDEX_NAME,
        path: VECTOR_PATH,
        queryVector,
        limit: VECTOR_LIMIT,
        numCandidates: VECTOR_CANDIDATES,
      },
    },
    {
      $project: {
        title: 1,
        body: 1,
        score: { $meta: "vectorSearchScore" },
      },
    },
  ];

  const results = await collection.aggregate(pipeline).toArray();

  console.log(`Top ${results.length} results for: "${query}"`);
  results.forEach((r) => {
    const score = typeof r.score === "number" ? r.score.toFixed(3) : r.score;
    console.log(`- ${r.title} (score ${score})`);
  });

  await client.close();
};

seedAndQuery().catch((err) => {
  console.error("Demo failed:", err.message);
  process.exit(1);
});
