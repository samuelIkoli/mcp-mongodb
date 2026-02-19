# MCP MongoDB + Voyage + Gemini Playground

A tiny sandbox for learning the Model Context Protocol (MCP) with MongoDB Atlas vector search, Voyage embeddings, and optional Gemini generation. TBH, I feel like I accidentally just created RAG all over again. It includes:

- Direct Node client flow: embed a query with Voyage → `$vectorSearch` on Atlas → (optional) Gemini answer.
- MCP server wiring: start the MongoDB MCP server and call tools (e.g., `listDatabases`) via VS Code Chat or the included CLI sample.
- Utility scripts for embedding demos and vector search seeding.

## What’s here
- `src/index.ts` – semantic search + (optional) RAG-style Gemini answer.
- `src/mcpClientExample.ts` – minimal JSON-RPC client that spawns the MongoDB MCP server over stdio and calls `listDatabases`.
- `src/tests/generateEmbeddings.ts` – quick Voyage embedding POST example.
- `src/tests/mcpVectorDemo.ts` – seeds sample docs with embeddings and runs `$vectorSearch`.
- `package.json` scripts – build, search, and MCP server runners.

## Prerequisites
- Node 18+ (tested with 22.x).
- Internet access to MongoDB Atlas, Voyage embeddings API, and (optional) Gemini API.
- An Atlas cluster with the sample dataset (`sample_mflix`) or your own data.

## Environment variables
Create a `.env` in the project root. Key values:

```
DB_URI=mongodb+srv://<user>:<password>@<cluster>/?appName=Cluster0
DB_PASSWORD=<password_if_DB_URI_contains_<db_password>>
DB_NAME=sample_mflix
COLLECTION_NAME=embedded_movies

# Vector search
VECTOR_INDEX_NAME=plot_embeddings
VECTOR_PATH=plot_embedding          # matches the 1536-d field in sample_mflix
VECTOR_LIMIT=5
VECTOR_CANDIDATES=200

# Embeddings
VOYAGE_API_KEY=...
VOYAGE_MODEL=voyage-code-2          # 1536-d to match VECTOR_PATH

# Generation (optional)
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-1.5-flash-latest
```

## Install & build
```bash
npm install
npm run build
```

## Run semantic search (and optional Gemini answer)
```bash
npm run search -- "easy company in wwii"
```
This embeds the query with Voyage, runs `$vectorSearch` on your `plot_embeddings` index, prints the ranked hits, and if `GEMINI_API_KEY` is set, returns a concise Gemini answer citing the retrieved items.

## MCP server: start & dry-run
- Start read-only MCP server (uses `DB_URI`, `VOYAGE_API_KEY`):  
  ```bash
  npm run mcp:start
  ```
- Dry-run to list enabled tools without serving:  
  ```bash
  npm run mcp:dryrun
  ```

## VS Code Chat + MCP
1. Open the Chat view (speech bubble) → “Model Context Protocol: Connect Server”.
2. Select the `mongodb` entry from `~/Library/Application Support/Code/User/mcp.json`.
3. Provide `MDB_MCP_CONNECTION_STRING` (full Atlas URI) and optional `MDB_MCP_VOYAGE_API_KEY`.
4. Ask Chat: “Call listDatabases” or “Run a vector search for …” — tools execute via MCP, not the local driver.

## CLI MCP client example
```bash
npm run build
node dist/mcpClientExample.js
```
This spawns the MCP server via stdio and issues `initialize` + `tools/call` → `listDatabases`, printing JSON-RPC responses.

## Embedding/demo scripts
- `npm run embeddings` – hit Voyage and print embedding length/result.
- `npm run demo` – seed a tiny KB, ensure a vector index, and run `$vectorSearch`.

## Notes on dimensions
- The provided Atlas index `plot_embeddings` has two fields:
  - `plot_embedding` (1536 dims) – use `VOYAGE_MODEL=voyage-code-2` or any 1536-d model.
  - `plot_embedding_voyage_3_large` (2048 dims) – requires a 2048-d model; the current key/model set may not produce 2048-d vectors.
- If you switch models, align `VECTOR_PATH`, index definition, and embedding dimensions.

## Troubleshooting
- **PlanExecutor error: vector is not indexed as vector**: field/path mismatch—set `VECTOR_PATH` to a field that’s indexed as `vector`.
- **Dimension mismatch**: ensure embedding model dimension matches the index `numDimensions`.
- **MCP connection issues**: verify `DB_URI` (with password) and that `npx mongodb-mcp-server@latest` can reach the internet.

## License
MIT (project-level). Dependencies follow their respective licenses.
