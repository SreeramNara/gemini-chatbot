# Gemini RAG Chatbot

**A retrieval-augmented generation (RAG) chatbot that answers questions from your documents and cites its sources.**

**Live demo:** https://sreeramnara.github.io/gemini-chatbot/

![RAG Chatbot](assets/screenshot.png)

Upload a PDF, text or Markdown file, then ask questions about it. The backend finds the most relevant passages with vector search and has Gemini answer *only* from those passages. Each answer lists the document chunks it came from. The knowledge base starts preloaded with Google Cloud Run documentation, so you can ask questions right away, for example "How does Cloud Run autoscaling work?"

## Features

- **Document upload:** ingest `.pdf`, `.txt` and `.md` files through the UI or API.
- **Semantic search:** text is split into overlapping chunks, embedded with Gemini, and stored in ChromaDB.
- **Grounded answers:** Gemini is told to answer only from the retrieved context and to say when it doesn't know.
- **Source citations:** every answer shows which document and chunk it came from.
- **Smart re-uploads:** files are hashed. Re-uploading an unchanged file is skipped, and uploading a new version of a file replaces its old chunks instead of duplicating them.
- **Model fallback:** if `gemini-2.5-flash-lite` returns server errors, the backend retries with exponential backoff, then falls back to `gemini-1.5-flash`.

## Architecture

```
React frontend (GitHub Pages)
        │  POST /ingest (file)          POST /chat (question)
        ▼                                   ▼
FastAPI backend (Google Cloud Run) ───────────────────────────────
  Ingest: extract text → chunk (1,500 chars, 200 overlap)
          → embed (gemini-embedding-001) → store in ChromaDB
  Chat:   embed question → retrieve top 10 chunks from ChromaDB
          → prompt Gemini 2.5 Flash Lite with only that context
          → return answer + sources
```

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, Vite, Axios |
| Backend | Python, FastAPI, Uvicorn |
| AI | Gemini 2.5 Flash Lite (generation), `gemini-embedding-001` (embeddings), Google GenAI SDK |
| Vector store | ChromaDB (persistent) |
| Infrastructure | Docker, Google Cloud Run, Cloud Build, Artifact Registry, Secret Manager |
| Frontend hosting | GitHub Pages via GitHub Actions |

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
npm run dev
```

Without `VITE_API_BASE`, the frontend uses the deployed Cloud Run backend.

## Deployment

- **Backend:** `cloudbuild.yaml` builds the Docker image, pushes it to Artifact Registry, and deploys it to Cloud Run. The Gemini API key is injected at runtime from Secret Manager, so it never appears in the code or the image.
  ```bash
  gcloud builds submit --config cloudbuild.yaml
  ```
- **Frontend:** `.github/workflows/deploy-frontend.yml` builds the React app and publishes it to GitHub Pages on every push to `main` that changes `frontend/`.

## Project structure

```
├── backend.py            # FastAPI app: /chat and /ingest, Gemini calls with retry and fallback
├── ingestion.py          # Text extraction, chunking, embedding, ChromaDB storage, re-upload handling
├── rag_query.py          # Embeds the question and retrieves the top-k chunks
├── chroma_db/            # Prebuilt vector index of the Cloud Run docs (shipped in the container)
├── docs/                 # Source documents for the default knowledge base
├── frontend/             # React + Vite UI
├── Dockerfile
├── cloudbuild.yaml       # Build → push → deploy to Cloud Run
└── .github/workflows/    # GitHub Pages deployment for the frontend
```

## Limitations

- Files uploaded to the live demo are stored in the container's local ChromaDB. They're shared by all users and disappear when Cloud Run restarts the instance. A production version would use a managed vector database and per-user collections.
