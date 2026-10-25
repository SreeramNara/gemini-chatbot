# Ask the Docs: Gemini RAG Chatbot

**A retrieval-augmented generation (RAG) chatbot that answers questions from your documents and shows the sources for every answer.**

**Live demo:** https://chatbot-frontend-874596362722.northamerica-northeast1.run.app

![Ask the Docs](assets/screenshot.png)

Ask a question, and the backend finds the most relevant passages with vector search. Gemini answers *only* from those passages, and the answer lists the documents it came from. The knowledge base starts preloaded with Google Cloud Run documentation, so you can try it right away, for example "How does Cloud Run decide when to add more instances?" You can also upload your own PDF, text or Markdown files and ask about them.

## Features

- **Grounded answers.** Gemini is told to answer only from the retrieved context and to say when it doesn't know.
- **Source citations.** Each answer lists the files and passages it used, grouped by file.
- **Document upload.** Drag and drop `.pdf`, `.txt` or `.md` files into the knowledge base. Each file shows how many passages were indexed, or a clear error if it has no readable text.
- **Smart re-uploads.** Files are hashed. Re-uploading an unchanged file is skipped, and a new version of a file replaces its old passages instead of duplicating them.
- **Conversation view.** Earlier questions and answers stay on screen, and answers render Markdown (lists, bold, code).
- **Model fallback.** If `gemini-2.5-flash-lite` returns server errors, the backend retries with exponential backoff, then falls back to `gemini-1.5-flash`.

## Architecture

```
React frontend (Cloud Run, nginx)
        │  POST /ingest (file)          POST /chat (question)
        ▼                                   ▼
FastAPI backend (Cloud Run) ──────────────────────────────────────
  Ingest: extract text → chunk (1,500 chars, 200 overlap)
          → embed (gemini-embedding-001) → store in ChromaDB
  Chat:   embed question → retrieve top 10 chunks from ChromaDB
          → prompt Gemini 2.5 Flash Lite with only that context
          → return answer + sources
```

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, Axios, react-markdown |
| Backend | Python, FastAPI, Uvicorn |
| AI | Gemini 2.5 Flash Lite (generation), `gemini-embedding-001` (embeddings), Google GenAI SDK |
| Vector store | ChromaDB (persistent) |
| Infrastructure | Docker, Google Cloud Run, Cloud Build, Artifact Registry, Secret Manager, nginx |

## API

| Method | Endpoint | Body | Returns |
|---|---|---|---|
| `GET` | `/` | | `{"status": "ok"}` health check |
| `POST` | `/ingest` | `multipart/form-data` with `file` | Ingestion stats |
| `POST` | `/chat` | `{"message": "your question"}` | `{"response": "...", "sources": ["file (chunk n)", ...]}` |

## Running locally

**Backend** (Python 3.11+, plus a [Gemini API key](https://aistudio.google.com/apikey)):

```bash
python -m venv venv
source venv/bin/activate              # Windows: venv\Scripts\activate
pip install -r requirements.txt

export GEMINI_API_KEY=your_key        # Windows PowerShell: $env:GEMINI_API_KEY="your_key"
python -c "from ingestion import embed_and_store; embed_and_store()"   # optional: re-embed docs/
uvicorn backend:app --reload --port 8080
```

**Frontend** (Node 20+):

```bash
cd frontend
npm install
echo "VITE_API_BASE=http://localhost:8080" > .env.local   # point at your local backend
npm run dev                                               # http://localhost:5173
```

Without `VITE_API_BASE`, the frontend uses the deployed Cloud Run backend.

## Deployment

Both services run on Google Cloud Run.

**Backend:** `cloudbuild.yaml` builds the Docker image, pushes it to Artifact Registry, and deploys it. The Gemini API key is injected at runtime from Secret Manager, so it never appears in the code or the image.

```bash
gcloud builds submit --config cloudbuild.yaml
```

**Frontend:** `frontend/Dockerfile` builds the React app and serves it with nginx on port 8080. It scales to zero when idle.

```bash
cd frontend
gcloud run deploy chatbot-frontend --source . --region northamerica-northeast1 \
  --allow-unauthenticated --min-instances 0 --max-instances 1 --memory 256Mi
```

## Project structure

```
├── backend.py            # FastAPI app: /chat and /ingest, Gemini calls with retry and fallback
├── ingestion.py          # Text extraction, chunking, embedding, ChromaDB storage, re-upload handling
├── rag_query.py          # Embeds the question and retrieves the top-k chunks
├── chroma_db/            # Prebuilt vector index of the Cloud Run docs (shipped in the container)
├── docs/                 # Source documents for the default knowledge base
├── Dockerfile            # Backend container
├── cloudbuild.yaml       # Backend build → push → deploy
└── frontend/
    ├── src/              # React app (App.jsx, styles)
    ├── Dockerfile        # Frontend container: Vite build + nginx
    └── nginx.conf
```

## Limitations

- Files uploaded to the live demo are stored in the backend container's local ChromaDB. They're shared by all visitors and disappear when Cloud Run restarts the instance. A production version would use a managed vector database and a separate collection per user.
