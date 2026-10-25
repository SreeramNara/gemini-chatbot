import { useEffect, useRef, useState } from "react";
import axios from "axios";
import ReactMarkdown from "react-markdown";
import "./App.css";

// Backend URL. Override with VITE_API_BASE in frontend/.env.local for local testing.
const API_BASE =
  import.meta.env.VITE_API_BASE ||
  "https://chatbot-service-874596362722.northamerica-northeast1.run.app";

const ACCEPTED_TYPES = ".pdf,.txt,.md";

const SUGGESTED_QUESTIONS = [
  "How does Cloud Run decide when to add more instances?",
  "How do I give a Cloud Run service access to a secret?",
  "What's the difference between a Cloud Run service and a job?",
];

// "scaling.txt (chunk 2)" -> { file: "scaling.txt", chunk: "2" }
function parseSource(source) {
  const match = /^(.*) \(chunk (\d+)\)$/.exec(source);
  return match ? { file: match[1], chunk: match[2] } : { file: source, chunk: null };
}

// The backend returns one entry per retrieved chunk, often several from the same
// file. Group them so each file is cited once with its chunk numbers.
function groupSources(sources = []) {
  const byFile = new Map();
  for (const source of sources) {
    const { file, chunk } = parseSource(source);
    if (!byFile.has(file)) byFile.set(file, []);
    if (chunk !== null && !byFile.get(file).includes(chunk)) byFile.get(file).push(chunk);
  }
  return [...byFile].map(([file, chunks]) => ({
    file,
    chunks: chunks.sort((a, b) => a - b),
  }));
}

function errorMessage(err, fallback) {
  if (err.response?.data?.detail) return String(err.response.data.detail);
  if (err.code === "ERR_NETWORK") return "Couldn't reach the server. Check your connection and try again.";
  return fallback;
}

export default function App() {
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [thinking, setThinking] = useState(false);

  const [uploads, setUploads] = useState([]);
  const [dragging, setDragging] = useState(false);

  const threadEndRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, thinking]);

  async function ask(text) {
    const q = text.trim();
    if (!q || thinking) return;

    setQuestion("");
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setThinking(true);

    try {
      const res = await axios.post(`${API_BASE}/chat`, { message: q });
      const data = res.data || {};

      // The backend reports failures with a 200 status and an "error" field.
      if (data.error) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", error: "The answer couldn't be generated. Try asking again." },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", text: data.response || "", sources: groupSources(data.sources) },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", error: errorMessage(err, "The question couldn't be sent. Try again.") },
      ]);
    } finally {
      setThinking(false);
      inputRef.current?.focus();
    }
  }

  async function upload(file) {
    if (!file) return;
    const id = `${file.name}-${Date.now()}`;
    setUploads((prev) => [{ id, name: file.name, status: "uploading" }, ...prev]);

    const update = (patch) =>
      setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)));

    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await axios.post(`${API_BASE}/ingest`, formData);
      const data = res.data || {};

      if (data.status === "error") {
        const noText = /extract text/i.test(data.message || "");
        update({
          status: "error",
          detail: noText
            ? "No text found. Scanned PDFs and images aren't supported."
            : "This file couldn't be added. Try a PDF, TXT or Markdown file.",
        });
        return;
      }

      const added = data.stats?.new_chunks_added;
      update({
        status: "ready",
        detail:
          added === 0
            ? "Already added, no changes"
            : added
            ? `Added ${added} passage${added === 1 ? "" : "s"}`
            : "Added",
      });
    } catch (err) {
      update({ status: "error", detail: errorMessage(err, "Upload failed. Try again.") });
    }
  }

  function onFilesChosen(fileList) {
    [...fileList].forEach(upload);
  }

  function onKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      ask(question);
    }
  }

  const empty = messages.length === 0;

  return (
    <div className="app">
      <aside
        className={`library${dragging ? " library--dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFilesChosen(e.dataTransfer.files);
        }}
      >
        <div className="brand">
          <span className="brand__mark" aria-hidden="true" />
          <span className="brand__name">Ask the docs</span>
        </div>

        <h2 className="library__title">Knowledge base</h2>

        <ul className="shelf">
          <li className="shelf__item">
            <span className="shelf__name">Google Cloud Run documentation</span>
            <span className="shelf__detail">Preloaded</span>
          </li>
          {uploads.map((u) => (
            <li key={u.id} className={`shelf__item shelf__item--${u.status}`}>
              <span className="shelf__name">{u.name}</span>
              <span className="shelf__detail" role={u.status === "error" ? "alert" : undefined}>
                {u.status === "uploading" ? "Reading and indexing…" : u.detail}
              </span>
            </li>
          ))}
        </ul>

        <button type="button" className="dropzone" onClick={() => fileInputRef.current?.click()}>
          <span className="dropzone__title">Add a document</span>
          <span className="dropzone__hint">Drop a PDF, TXT or Markdown file here, or click to choose one</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          multiple
          hidden
          onChange={(e) => {
            onFilesChosen(e.target.files);
            e.target.value = "";
          }}
        />

        <p className="library__note">
          Answers only use what's in the knowledge base, and every answer lists the documents it came from.
        </p>
      </aside>

      <main className="desk">
        <div className="thread" aria-live="polite">
          {empty ? (
            <section className="welcome">
              <h1 className="welcome__title">Ask the docs.</h1>
              <p className="welcome__lede">
                Ask a question about Google Cloud Run, or add your own document and ask about that.
                Every answer is drawn from the documents and shows where it came from.
              </p>
              <div className="suggestions">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button key={q} type="button" className="suggestion" onClick={() => ask(q)}>
                    {q}
                  </button>
                ))}
              </div>
            </section>
          ) : (
            messages.map((m, i) =>
              m.role === "user" ? (
                <p key={i} className="question">
                  {m.text}
                </p>
              ) : (
                <article key={i} className={`answer${m.error ? " answer--error" : ""}`}>
                  {m.error ? (
                    <p>{m.error}</p>
                  ) : (
                    <>
                      <div className="answer__body">
                        <ReactMarkdown>{m.text}</ReactMarkdown>
                      </div>
                      {m.sources?.length > 0 && (
                        <div className="sources">
                          <h3 className="sources__title">Sources</h3>
                          <ul className="sources__list">
                            {m.sources.map((s) => (
                              <li key={s.file} className="source">
                                <mark className="source__file">{s.file}</mark>
                                {s.chunks.length > 0 && (
                                  <span className="source__chunks">
                                    {s.chunks.length === 1 ? "passage " : "passages "}
                                    {s.chunks.join(", ")}
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </article>
              )
            )
          )}

          {thinking && (
            <div className="searching" role="status">
              <span className="searching__track" aria-hidden="true">
                <span className="searching__bar" />
              </span>
              Searching the documents…
            </div>
          )}
          <div ref={threadEndRef} />
        </div>

        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <label htmlFor="question" className="visually-hidden">
            Your question
          </label>
          <textarea
            id="question"
            ref={inputRef}
            className="composer__input"
            rows={1}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Ask a question"
          />
          <button type="submit" className="composer__send" disabled={!question.trim() || thinking}>
            Ask
          </button>
        </form>
      </main>
    </div>
  );
}
