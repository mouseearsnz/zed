# Zed App — Deep Architecture Audit

**Date:** 2026-03-09  
**Auditor:** Staff Software Engineer / AI Systems Architect

---

## Table of Contents

1. [Phase 1 — Architecture Summary](#phase-1)
2. [Phase 2 — Project Structure Audit](#phase-2)
3. [Phase 3 — Current RAG Analysis](#phase-3)
4. [Phase 4 — Best Practices Research](#phase-4)
5. [Phase 5 — Improved Attachment Architecture](#phase-5)
6. [Phase 6 — Context Weighting](#phase-6)
7. [Phase 7 — Chunking Pipeline](#phase-7)
8. [Phase 8 — Retrieval Pipeline](#phase-8)
9. [Phase 9 — Prompt Construction](#phase-9)
10. [Phase 10 — Performance & Scalability](#phase-10)
11. [Phase 11 — Local Storage Safety](#phase-11)
12. [Phase 12 — Refactor Plan](#phase-12)

---

<a id="phase-1"></a>
## Phase 1 — High-Level Architecture Summary

### Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript, TailwindCSS 4, Vite 6 |
| Backend | Tauri 2 (Rust) |
| Storage | SQLite (rusqlite, WAL mode) + localStorage fallback |
| Encryption | AES-256-GCM (aes-gcm crate) |
| Key Management | OS keychain (keyring v2) + DEK pattern |
| AI Providers | OpenAI, Anthropic, Google Gemini |

### System Diagram

```
┌─────────────────────────────────────────────────┐
│                  Tauri Window                    │
│  ┌───────────────────────────────────────────┐  │
│  │           React Frontend (Vite)           │  │
│  │                                           │  │
│  │  App.tsx                                  │  │
│  │   ├─ ChatProvider (useChatStorage)        │  │
│  │   ├─ ProjectStorageProvider               │  │
│  │   │   ├─ TopBar-v2                        │  │
│  │   │   ├─ ProjectSidebar                   │  │
│  │   │   └─ ProjectChatArea                  │  │
│  │   │       ├─ RAGService (in-memory)       │  │
│  │   │       ├─ ModelFactoryV2 → AI APIs     │  │
│  │   │       ├─ PrivacyScrubber              │  │
│  │   │       └─ ExtractorRegistry            │  │
│  │   └─ Services Layer                       │  │
│  │       ├─ ProjectService / TauriProject    │  │
│  │       ├─ ApiKeysManager / TauriApiKeys    │  │
│  │       └─ tauri-backend.ts (invoke bridge) │  │
│  └───────────────────────────────────────────┘  │
│                      │ invoke()                  │
│  ┌───────────────────▼───────────────────────┐  │
│  │           Rust Backend (src-tauri)        │  │
│  │                                           │  │
│  │  lib.rs → AppState (Mutex<Connection>)    │  │
│  │  commands.rs → 28 Tauri commands          │  │
│  │  db.rs → SQLite WAL + migrations         │  │
│  │  encryption.rs → AES-256-GCM             │  │
│  │  key_management.rs → OS keychain + DEK   │  │
│  │  storage/                                 │  │
│  │    ├─ projects.rs (CRUD)                  │  │
│  │    ├─ threads.rs (CRUD)                   │  │
│  │    ├─ messages.rs (CRUD)                  │  │
│  │    └─ attachments.rs (encrypted on disk)  │  │
│  │  backup.rs, export.rs, rate_limiter.rs    │  │
│  │  error_recovery.rs, logger.rs, paths.rs   │  │
│  └───────────────────────────────────────────┘  │
│                      │                           │
│  ┌───────────────────▼───────────────────────┐  │
│  │  SQLite DB (zed.db) + Encrypted Files     │  │
│  │  ~/.local/share/zed_v1/                   │  │
│  │    ├─ zed.db (projects, threads, msgs)    │  │
│  │    ├─ attachments/{project_id}/*.enc      │  │
│  │    └─ backups/                            │  │
│  └───────────────────────────────────────────┘  │
└─────────────────────────────────────────────────┘
```

### Data Flow: User Sends Message

1. User types in `ProjectChatArea` textarea, clicks Send
2. If RAG enabled + documents exist → `RAGService.createRAGContext()` runs
3. User message saved via `addMessage()` → `ProjectService` → Rust `save_message`
4. API key retrieved → `ModelFactoryV2.createClient()` instantiates provider client
5. Chat messages array built: system prompt + RAG context + user message
6. Provider client calls external API (OpenAI/Anthropic/Google)
7. AI response saved via `addMessage()` → Rust `save_message`

### Database Schema (V1)

```sql
projects     (id, name, slug, settings JSON, created_at, updated_at)
threads      (id, project_id FK, name, slug, created_at, updated_at)
messages     (id, project_id FK, thread_id FK, role, content, include_in_context, created_at)
attachments  (id, project_id FK, filename, mime_type, size_bytes, disk_path, metadata JSON, created_at)
schema_version (version, applied_at)
```

### Key Subsystems

- **Dual Storage:** `isTauri()` → Rust SQLite; else → localStorage browser fallback
- **Privacy Scrubber:** 4-tier regex engine with allowlist/blocklist, custom phrases, tokenized redaction
- **File Extractors:** txt, md, csv, json, log via `ExtractorRegistry`
- **RAG:** In-memory `Map<string, number[]>` vector store with mock embeddings
- **Export:** JSON + CSV export via Rust commands
- **Backup:** SQLite backup/restore via Rust `backup.rs`

---

<a id="phase-2"></a>
## Phase 2 — Project Structure Audit

### Current Structure

```
src/
  App.tsx, main.tsx, styles.css
  assets/
  components/          ← 13 files, mixed concerns
    ApiKeysModal.tsx
    ChatArea-v2.tsx    ← UNUSED (replaced by ProjectChatArea)
    CustomPhrases.tsx
    ErrorBoundary.tsx
    ProjectApp.tsx
    ProjectChatArea.tsx ← 697 lines, main chat + RAG + export + scrub
    ProjectFiles.tsx
    ProjectSelector.tsx
    ProjectSettings.tsx
    ProjectSidebar.tsx  ← 25KB, sidebar + thread list + project mgmt
    Sidebar.tsx         ← UNUSED (replaced by ProjectSidebar)
    ThreadList.tsx
    TopBar-v2.tsx
    privacy/            ← 9 privacy UI components
  config/              ← EMPTY
  contexts/            ← ChatContext, ProjectStorageContext
  dev/                 ← model-smoke-test
  extractors/          ← 6 file extractors (txt, md, csv, json, log)
  hooks/               ← 6 hooks
  privacy/             ← scrubber engine, types, defaults, storage
  services/            ← 11 files, mixed AI + storage + RAG
    model-clients/     ← openai, anthropic, google clients
  storage/             ← 8 files, mixed browser + Tauri migration
  test/                ← EMPTY
  types/               ← index.ts, attachments.ts
  utils/               ← logger.ts

src-tauri/src/
  main.rs, lib.rs
  commands.rs          ← 388 lines, ALL 28 commands in one file
  db.rs                ← migrations
  encryption.rs        ← AES-256-GCM
  key_management.rs    ← DEK + keychain
  paths.rs             ← app directories
  backup.rs, export.rs, rate_limiter.rs, error_recovery.rs, logger.rs
  storage/
    projects.rs, threads.rs, messages.rs, attachments.rs
```

### Issues Identified

| # | Issue | Severity | Location |
|---|-------|----------|----------|
| 1 | **God component** — `ProjectChatArea.tsx` (697 lines) handles chat, RAG, export, scrubbing, attachments | High | `components/` |
| 2 | **God component** — `ProjectSidebar.tsx` (25KB) handles sidebar, threads, projects, settings | High | `components/` |
| 3 | **Dead code** — `ChatArea-v2.tsx`, `Sidebar.tsx`, `ChatContext` (legacy chat system) still present | Medium | `components/` |
| 4 | **Mixed responsibilities** in `services/` — AI clients, RAG, storage adapters, privacy stubs all together | High | `services/` |
| 5 | **Empty directories** — `config/`, `test/`, `scripts/`, `manual tests/`, `docs/` | Low | Various |
| 6 | **No feature boundaries** — chat, projects, attachments, privacy not separated | High | `src/` |
| 7 | **All Rust commands in one file** — `commands.rs` (388 lines, 28 commands) | Medium | `src-tauri/` |
| 8 | **Duplicate storage layers** — `projects-database.ts`, `projects-database-browser.ts`, `database.ts` | Medium | `storage/` |
| 9 | **RAG entirely frontend** — vector store in-memory JS Maps, lost on refresh | Critical | `services/RAGService.ts` |
| 10 | **Mock embeddings** — hash-based fake embeddings, no real semantic search | Critical | `DocumentProcessor.ts` |
| 11 | **API keys in localStorage** — `api-keys-v2.ts` uses base64 (not encryption) | Medium | `services/` |
| 12 | **No embeddings table** — DB schema has no vector/chunk/embedding storage | High | `db.rs` |
| 13 | **Attachment content not extracted** — Tauri `attachDoc` saves empty byte arrays | High | `TauriProjectService.ts:182` |
| 14 | **10KB document limit** — RAGService rejects docs > 10,000 chars | Medium | `RAGService.ts:41` |
| 15 | **`useChatStorage` hook is orphaned** — legacy system, not used in project flow | Low | `hooks/` |

### Proposed Clean Structure

```
src/
  app/
    App.tsx
    main.tsx
    styles.css
  components/
    layout/
      TopBar.tsx
      Sidebar.tsx
    common/
      ErrorBoundary.tsx
  features/
    chat/
      ChatArea.tsx
      MessageBubble.tsx
      ChatInput.tsx
      useChatMessages.ts
    projects/
      ProjectSelector.tsx
      ProjectSettings.tsx
      ProjectSidebar.tsx
    attachments/
      AttachmentPanel.tsx
      AttachmentUploader.tsx
      useAttachments.ts
    privacy/
      PrivacyPreviewModal.tsx
      PrivacyToggle.tsx
      ScrubReport.tsx
      CustomPhrases.tsx
  services/
    ai/
      model-factory.ts
      clients/
        openai.ts
        anthropic.ts
        google.ts
      types.ts
    rag/
      RAGService.ts
      DocumentProcessor.ts
      EmbeddingService.ts
      VectorStore.ts
      ContextBuilder.ts
    storage/
      ProjectService.ts
      TauriProjectService.ts
      tauri-backend.ts
    privacy/
      scrubber.ts
      defaults.ts
      storage.ts
      types.ts
    extractors/
      registry.ts
      text.ts
      markdown.ts
      csv.ts
      json.ts
      log.ts
      pdf.ts          ← NEW
      docx.ts         ← NEW
  state/
    ChatContext.tsx
    ProjectStorageContext.tsx
  types/
    index.ts
    attachments.ts
    rag.ts            ← NEW
  utils/
    logger.ts
    tokens.ts         ← NEW (token counting)

src-tauri/
  src/
    main.rs
    lib.rs
    commands/
      mod.rs
      projects.rs
      threads.rs
      messages.rs
      attachments.rs
      api_keys.rs
      export.rs
      backup.rs
      rate_limit.rs
    storage/
      mod.rs
      projects.rs
      threads.rs
      messages.rs
      attachments.rs
      chunks.rs       ← NEW (chunk + embedding storage)
    embeddings/
      mod.rs          ← NEW
      local.rs        ← NEW (local embedding generation)
    system/
      db.rs
      encryption.rs
      key_management.rs
      paths.rs
      error_recovery.rs
      logger.rs
```

**Rationale:**
- **`features/`** — Feature-sliced design isolates chat, projects, attachments, privacy
- **`services/ai/`** — All AI provider logic in one place
- **`services/rag/`** — RAG pipeline as a dedicated subsystem
- **`commands/`** (Rust) — Split 28 commands into domain modules
- **`embeddings/`** (Rust) — Server-side embedding generation (critical for persistence)
- **`storage/chunks.rs`** (Rust) — Persisted chunk + embedding storage in SQLite

---

<a id="phase-3"></a>
## Phase 3 — Current RAG System Analysis

### Pipeline Overview

```
User uploads file → blob URL stored in ProjectDocument
                           │
User sends message ───────►│
                           ▼
               RAGService.createRAGContext()
                           │
           ┌───────────────┼───────────────────┐
           ▼               ▼                   ▼
    getDocumentContent  processAndIndex   generateQueryEmbedding
    (fetch blob URL     (chunk at 200    (hash-based mock,
     or return stub)     chars, 50        128-dim vector)
                         overlap)
           │               │                   │
           ▼               ▼                   ▼
    Content string    CHUNK_STORE (Map)    VECTOR_STORE (Map)
                      VECTOR_STORE (Map)        │
                           │                    │
                           ▼                    ▼
                    calculateSimilarity (cosine similarity)
                           │
                           ▼
                    Top-N results → buildContext() → string
                           │
                           ▼
                    Injected as system message to AI
```

### Critical Findings

| Finding | Impact | Details |
|---------|--------|---------|
| **Mock embeddings** | Retrieval quality is ~random | `generateEmbeddings()` uses `charCode / 255 * sin(i*0.1) + cos(i*0.1)` — this is deterministic hash, not semantic. Two semantically identical sentences get different vectors. |
| **In-memory only** | All indexes lost on refresh | `CHUNK_STORE` and `VECTOR_STORE` are static `Map` objects. Page reload = total loss. |
| **200-char chunks** | Too small for meaningful context | 200 chars ≈ 40 tokens. Industry standard is 500-800 tokens (2500-4000 chars). |
| **No real content extraction** | Most files return stubs | `getDocumentContent()` returns placeholder strings like `"Sample PDF content from..."` for non-blob files. |
| **10KB hard limit** | Rejects most real documents | Any document > 10,000 chars is silently skipped. |
| **50-chunk hard limit** | Limits document size | `splitIntoChunks` stops at 50 chunks max. |
| **No token counting** | Context can exceed model limits | No mechanism to count tokens or respect model context windows. |
| **Flat context injection** | No weighting or prioritization | All RAG results are concatenated equally. No thread/project bias. |
| **No persistence** | Re-index every session | There's no database table for chunks or embeddings. |
| **Duplicate similarity code** | Maintenance burden | `calculateSimilarity` exists in both `RAGService.ts` and `DocumentProcessor.ts`. |

### Current Prompt Structure

```
messages = [
  { role: "system", content: project.system_prompt },          // optional
  { role: "system", content: "Context from project documents:\n{RAG}" }, // optional
  { role: "user",   content: user_message }                    // only current message
]
```

**Problems:**
- No conversation history sent to AI (only current message)
- RAG context injected as a second system message (not all providers handle multiple system messages well)
- No token budget management

---

<a id="phase-4"></a>
## Phase 4 — Best Practices Research

### Document Ingestion

| Practice | Recommendation |
|----------|---------------|
| **Parse real content** | Use `pdf-parse` (JS) or `lopdf`/`pdf-extract` (Rust) for PDF; `mammoth` for DOCX |
| **Normalize text** | Strip headers/footers, normalize whitespace, handle encoding |
| **Store raw + processed** | Keep original file encrypted on disk, store extracted text in DB |
| **Index once, use many** | Process documents on upload, not on every query |

### Chunking Strategy

| Practice | Recommendation |
|----------|---------------|
| **Chunk size** | 500-800 tokens (≈2000-3200 chars) for dense technical docs |
| **Overlap** | 100-150 tokens between chunks to preserve context at boundaries |
| **Semantic boundaries** | Split on paragraph/section breaks, not mid-sentence |
| **Metadata per chunk** | Store: chunk_id, doc_id, project_id, chunk_index, token_count, start/end offsets |

### Embedding Models (Local-First)

| Option | Dims | Quality | Speed | Size |
|--------|------|---------|-------|------|
| **ONNX all-MiniLM-L6-v2** | 384 | Good | Fast | 23MB |
| **ONNX bge-small-en-v1.5** | 384 | Better | Fast | 33MB |
| **Candle (Rust native)** | 384+ | Best control | Medium | Variable |
| **API-based (OpenAI)** | 1536 | Excellent | Network | 0 |

**Recommendation:** Ship `all-MiniLM-L6-v2` ONNX model bundled with the app for offline-first. Optional OpenAI `text-embedding-3-small` for users who prefer quality + have keys.

### Vector Storage (Local)

| Option | Recommendation |
|--------|---------------|
| **SQLite with BLOB columns** | Store float32 arrays as BLOBs. Simple, zero dependencies. |
| **sqlite-vss extension** | Native vector search in SQLite. May complicate bundling. |
| **In-process HNSW** | `usearch` or `hnswlib` Rust crate for fast ANN search. |

**Recommendation:** Start with SQLite BLOB columns + brute-force cosine similarity (sufficient for <100K chunks). Add HNSW index when performance requires it.

### Retrieval

| Practice | Recommendation |
|----------|---------------|
| **Hybrid search** | Combine vector similarity with BM25/keyword matching |
| **Project filtering** | Always filter by project_id before ranking |
| **Relevance threshold** | Drop results below 0.3 cosine similarity |
| **Top-K** | Return 3-5 chunks for injection |
| **Re-ranking** | Optional: cross-encoder re-ranking for top candidates |

### Context Injection

| Practice | Recommendation |
|----------|---------------|
| **Structured prompt** | System → Project Knowledge → Conversation History → User Message |
| **Token budgeting** | Reserve tokens: system (500), RAG (2000), history (remaining - 1000), response (1000+) |
| **Recency bias** | Recent messages get full content; older messages get summaries |
| **Source attribution** | Include filename in each chunk for traceability |

---

<a id="phase-5"></a>
## Phase 5 — Improved Attachment Architecture

### New Database Schema (V2 Migration)

```sql
-- V2 adds: document indexing, chunks, embeddings
CREATE TABLE documents (
    id              TEXT PRIMARY KEY,
    project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    thread_id       TEXT REFERENCES threads(id) ON DELETE SET NULL,
    attachment_id   TEXT REFERENCES attachments(id) ON DELETE SET NULL,
    filename        TEXT NOT NULL,
    filetype        TEXT NOT NULL,       -- pdf, txt, md, docx, json, csv, log
    extracted_text  TEXT,                -- full extracted plaintext
    char_count      INTEGER DEFAULT 0,
    token_count     INTEGER DEFAULT 0,
    embedding_status TEXT DEFAULT 'pending', -- pending, processing, indexed, failed
    pinned          INTEGER DEFAULT 0,
    watched         INTEGER DEFAULT 0,
    created_at      INTEGER NOT NULL,
    indexed_at      INTEGER
);

CREATE TABLE chunks (
    id              TEXT PRIMARY KEY,
    document_id     TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    chunk_index     INTEGER NOT NULL,
    content         TEXT NOT NULL,
    token_count     INTEGER NOT NULL,
    start_offset    INTEGER NOT NULL,
    end_offset      INTEGER NOT NULL,
    embedding       BLOB,               -- float32 array as bytes
    created_at      INTEGER NOT NULL
);

CREATE INDEX idx_chunks_document ON chunks(document_id, chunk_index);
CREATE INDEX idx_chunks_project ON chunks(project_id);
CREATE INDEX idx_documents_project ON documents(project_id);
CREATE INDEX idx_documents_status ON documents(embedding_status);
```

### Ingestion Pipeline

```
File Upload
    │
    ▼
1. Validate (type, size)
    │
    ▼
2. Save encrypted to disk (existing attachments.rs)
    │
    ▼
3. Extract text (Rust-side extraction)
    │  ├─ .txt/.md/.log → read as UTF-8
    │  ├─ .csv → parse rows, join as text
    │  ├─ .json → pretty-print or extract values
    │  ├─ .pdf → pdf-extract crate
    │  └─ .docx → docx-rs crate
    │
    ▼
4. Create `documents` row (extracted_text, status=pending)
    │
    ▼
5. Chunk text (Rust: 600-token chunks, 100-token overlap)
    │
    ▼
6. Generate embeddings (local ONNX model in Rust)
    │
    ▼
7. Store chunks + embeddings in SQLite
    │
    ▼
8. Update document status → 'indexed'
```

### Supported File Types

| Type | Extraction Method | Priority |
|------|------------------|----------|
| `.txt` | Direct read | P0 |
| `.md` | Direct read (strip frontmatter) | P0 |
| `.json` | Pretty-print | P0 |
| `.csv` | Row-based text | P0 |
| `.log` | Direct read | P0 |
| `.pdf` | `pdf-extract` crate | P1 |
| `.docx` | `docx-rs` crate | P1 |

---

<a id="phase-6"></a>
## Phase 6 — Context Weighting

### Priority Hierarchy

```
Priority 1 (weight 1.0): Current thread messages (conversation history)
Priority 2 (weight 0.8): Chunks from documents linked to current thread
Priority 3 (weight 0.6): Chunks from documents linked to project (not thread)
Priority 4 (weight 0.3): Chunks from historical project threads (cross-thread knowledge)
```

### Scoring Formula

```
final_score = cosine_similarity(query_embedding, chunk_embedding)
            × source_weight
            × recency_boost
            × pinned_boost

Where:
  source_weight  = { thread_doc: 0.8, project_doc: 0.6, historical: 0.3 }
  recency_boost  = 1.0 + (0.2 × e^(-age_days / 30))  // newer = slightly higher
  pinned_boost   = 1.5 if document is pinned, else 1.0
```

### Implementation

```rust
// In retrieval pipeline (Rust side)
fn score_chunk(chunk: &Chunk, query_emb: &[f32], context: &QueryContext) -> f32 {
    let cosine = cosine_similarity(&chunk.embedding, query_emb);
    let source_weight = match chunk.source_type(context) {
        SourceType::ThreadDoc => 0.8,
        SourceType::ProjectDoc => 0.6,
        SourceType::Historical => 0.3,
    };
    let recency = 1.0 + 0.2 * (-chunk.age_days() / 30.0).exp();
    let pinned = if chunk.is_pinned { 1.5 } else { 1.0 };
    cosine * source_weight * recency * pinned
}
```

---

<a id="phase-7"></a>
## Phase 7 — Chunking Pipeline

### Parameters

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| Chunk size | 600 tokens (~2400 chars) | Balance between context and granularity |
| Overlap | 100 tokens (~400 chars) | Preserves context at boundaries |
| Max chunks per doc | 500 | Prevents runaway on huge files |
| Min chunk size | 50 tokens | Don't create tiny fragments |

### Algorithm

```
1. Extract full text from document
2. Split on paragraph boundaries (\n\n)
3. Accumulate paragraphs until reaching ~600 tokens
4. If a single paragraph > 600 tokens, split on sentence boundaries
5. Create chunk with 100-token overlap from previous chunk
6. Store metadata: chunk_id, doc_id, project_id, chunk_index, token_count, embedding
```

### Chunk Metadata

```rust
struct Chunk {
    id: String,           // "chunk_{uuid}"
    document_id: String,
    project_id: String,
    chunk_index: u32,     // 0-based position in document
    content: String,
    token_count: u32,
    start_offset: u32,    // char offset in original text
    end_offset: u32,
    embedding: Vec<f32>,  // 384-dim float32 vector
    created_at: i64,
}
```

---

<a id="phase-8"></a>
## Phase 8 — Retrieval Pipeline

### Flow

```
User Query
    │
    ▼
1. Embed query (same model as document embeddings)
    │
    ▼
2. Filter chunks by project_id (SQL WHERE)
    │
    ▼
3. Compute cosine similarity for all project chunks
    │
    ▼
4. Apply context weighting (thread > project > historical)
    │
    ▼
5. Filter by threshold (≥ 0.3)
    │
    ▼
6. Take top-K (default: 5)
    │
    ▼
7. De-duplicate (remove overlapping chunks from same doc)
    │
    ▼
8. Return ranked results with metadata
```

### Future Improvements

- **Hybrid search:** Add BM25 keyword scoring alongside vector similarity
- **Metadata filtering:** Filter by filetype, date range, pinned status
- **Thread bias:** Boost chunks from documents attached to current thread
- **Cross-encoder re-ranking:** Use a lightweight cross-encoder for top-20 → top-5
- **Query expansion:** Use LLM to expand/rephrase query for better recall

### Rust Command

```rust
#[tauri::command]
fn search_chunks(
    state: State<'_, AppState>,
    project_id: String,
    query: String,
    thread_id: Option<String>,
    top_k: Option<usize>,
    threshold: Option<f32>,
) -> Result<Vec<ScoredChunk>, String> { ... }
```

---

<a id="phase-9"></a>
## Phase 9 — Improved Prompt Construction

### Target Format

```
┌─────────────────────────────────┐
│ SYSTEM INSTRUCTIONS             │
│ {project system_prompt}         │
│ Token budget: ~500              │
├─────────────────────────────────┤
│ PROJECT KNOWLEDGE               │
│ [Source: report.pdf, chunk 3]   │
│ {retrieved chunk content}       │
│                                 │
│ [Source: notes.md, chunk 1]     │
│ {retrieved chunk content}       │
│ Token budget: ~2000             │
├─────────────────────────────────┤
│ CONVERSATION HISTORY            │
│ User: {message N-4}             │
│ Assistant: {message N-3}        │
│ User: {message N-2}             │
│ Assistant: {message N-1}        │
│ Token budget: remaining - 1000  │
├─────────────────────────────────┤
│ USER MESSAGE                    │
│ {current user prompt}           │
│ Token budget: actual length     │
└─────────────────────────────────┘
```

### Token Budget Algorithm

```typescript
function buildPrompt(params: {
  systemPrompt: string;
  ragResults: ScoredChunk[];
  conversationHistory: Message[];
  userMessage: string;
  modelMaxTokens: number;
}) {
  const RESPONSE_RESERVE = 1000;
  const MAX_RAG_TOKENS = 2000;
  const MAX_SYSTEM_TOKENS = 500;

  let budget = params.modelMaxTokens - RESPONSE_RESERVE;

  // 1. System prompt (truncate if needed)
  const system = truncateToTokens(params.systemPrompt, MAX_SYSTEM_TOKENS);
  budget -= countTokens(system);

  // 2. User message (always included in full)
  budget -= countTokens(params.userMessage);

  // 3. RAG context (up to MAX_RAG_TOKENS or remaining budget)
  const ragBudget = Math.min(MAX_RAG_TOKENS, budget * 0.4);
  const ragContext = buildRAGContext(params.ragResults, ragBudget);
  budget -= countTokens(ragContext);

  // 4. Conversation history (fill remaining budget, newest first)
  const history = buildHistory(params.conversationHistory, budget);

  return [
    { role: 'system', content: system + '\n\n' + ragContext },
    ...history,
    { role: 'user', content: params.userMessage }
  ];
}
```

---

<a id="phase-10"></a>
## Phase 10 — Performance & Scalability

### Bottleneck Analysis

| Operation | Current | Target | Solution |
|-----------|---------|--------|----------|
| Document indexing | JS in-memory, lost on reload | Persistent, background | Rust async processing |
| Embedding generation | Mock (instant, useless) | Real (50-200ms/chunk) | ONNX in Rust, batch processing |
| Vector search | Linear scan of JS Map | Sub-linear | SQLite + optional HNSW |
| Chunk storage | None (in-memory) | Persistent SQLite | `chunks` table |
| Large projects (1000+ docs) | Unsupported | Supported | Pagination, lazy loading, indexes |

### Recommendations

1. **Batch embedding:** Process chunks in batches of 32 for ONNX efficiency
2. **Background indexing:** Use Rust async/tokio for non-blocking document processing
3. **Chunk limit per query:** Scan max 10,000 chunks per search (with index)
4. **LRU embedding cache:** Cache recent query embeddings to avoid re-computation
5. **Lazy document loading:** Only load chunk content when selected, not all at once
6. **SQLite indexes:** Already have `idx_chunks_project`; add covering index for search
7. **Pagination:** Thread list and message list should paginate beyond 100 items

---

<a id="phase-11"></a>
## Phase 11 — Local Storage Safety

### Current State: ✅ Mostly Compliant

| Requirement | Status | Notes |
|-------------|--------|-------|
| Attachments stored locally | ✅ | Encrypted on disk in `~/.local/share/zed_v1/attachments/` |
| Chat history stored locally | ✅ | SQLite DB at `~/.local/share/zed_v1/zed.db` |
| API keys secured | ⚠️ | Tauri: OS keychain ✅. Browser: base64 in localStorage ❌ |
| Embeddings stored locally | ❌ | Currently in-memory only, lost on refresh |
| No external data leakage | ✅ | CSP restricts to known API endpoints |
| Tauri packaging compatible | ✅ | SQLite bundled, keyring works, paths platform-aware |

### Required Fixes

1. **Persist embeddings in SQLite** — New `chunks` table with BLOB embedding column
2. **Bundle ONNX model** — Ship embedding model with Tauri app (23-33MB)
3. **Wire `useApiKeys` to `TauriApiKeysManager`** — Currently still uses localStorage in Tauri mode
4. **Add CSP for embedding model** — If using API embeddings, add endpoint to CSP

---

<a id="phase-12"></a>
## Phase 12 — Step-by-Step Refactor Plan

### Phase A — Foundation (Non-Breaking)

| Step | Task | Risk | Files |
|------|------|------|-------|
| A1 | Add `documents` + `chunks` tables (V2 migration in `db.rs`) | Low | `db.rs` |
| A2 | Create `storage/chunks.rs` for chunk CRUD | Low | New file |
| A3 | Create `storage/documents.rs` for document CRUD | Low | New file |
| A4 | Add Tauri commands: `index_document`, `search_chunks`, `get_document` | Low | `commands.rs` |
| A5 | Wire `useApiKeys` to `TauriApiKeysManager` when `isTauri()` | Low | `useApiKeys.ts` |

### Phase B — Real Embeddings (Backend)

| Step | Task | Risk | Files |
|------|------|------|-------|
| B1 | Add `ort` (ONNX Runtime) to Cargo.toml | Medium | `Cargo.toml` |
| B2 | Create `embeddings/mod.rs` + `embeddings/local.rs` with ONNX model loading | Medium | New files |
| B3 | Implement `embed_text(text: &str) -> Vec<f32>` | Medium | `embeddings/local.rs` |
| B4 | Bundle `all-MiniLM-L6-v2.onnx` model in Tauri resources | Medium | `tauri.conf.json` |
| B5 | Implement Rust-side chunking (600 tokens, 100 overlap, paragraph-aware) | Low | New `chunking.rs` |

### Phase C — Ingestion Pipeline

| Step | Task | Risk | Files |
|------|------|------|-------|
| C1 | Implement `index_document` command: extract → chunk → embed → store | Medium | `commands.rs`, `chunks.rs` |
| C2 | Hook document upload in frontend to call `index_document` | Low | `useProjectStorage.ts` |
| C3 | Add PDF extraction (`pdf-extract` crate) | Low | New file |
| C4 | Add DOCX extraction (`docx-rs` crate) | Low | New file |
| C5 | Show indexing status in UI (pending → processing → indexed) | Low | `ProjectFiles.tsx` |

### Phase D — Retrieval & Context

| Step | Task | Risk | Files |
|------|------|------|-------|
| D1 | Implement `search_chunks` Rust command with cosine similarity | Medium | `commands.rs`, `chunks.rs` |
| D2 | Create `ContextBuilder.ts` in frontend for token-budgeted prompt assembly | Medium | New file |
| D3 | Replace `RAGService.ts` with calls to Rust `search_chunks` + `ContextBuilder` | Medium | `RAGService.ts` |
| D4 | Add context weighting (thread > project > historical) | Low | `ContextBuilder.ts` |
| D5 | Add conversation history to prompt (not just current message) | Low | `ProjectChatArea.tsx` |

### Phase E — Frontend Refactor (Incremental)

| Step | Task | Risk | Files |
|------|------|------|-------|
| E1 | Extract `ChatInput.tsx` from `ProjectChatArea.tsx` | Low | New + modify |
| E2 | Extract `MessageBubble.tsx` from `ProjectChatArea.tsx` | Low | New + modify |
| E3 | Extract `ExportButtons.tsx` from `ProjectChatArea.tsx` | Low | New + modify |
| E4 | Split `ProjectSidebar.tsx` into smaller components | Low | New + modify |
| E5 | Remove dead code: `ChatArea-v2.tsx`, `Sidebar.tsx`, legacy chat system | Low | Delete files |
| E6 | Split Rust `commands.rs` into domain modules | Low | Restructure |

### Phase F — Performance & Polish

| Step | Task | Risk | Files |
|------|------|------|-------|
| F1 | Add batch embedding (32 chunks at a time) | Low | `embeddings/local.rs` |
| F2 | Add background indexing (non-blocking) | Medium | `commands.rs` |
| F3 | Add token counting utility (tiktoken-rs or approximation) | Low | New file |
| F4 | Add pagination for messages and threads | Low | Various |
| F5 | Add embedding cache (LRU for query embeddings) | Low | `embeddings/` |

### Execution Order

```
Week 1: A1-A5 (foundation, non-breaking)
Week 2: B1-B5 (real embeddings in Rust)
Week 3: C1-C5 (ingestion pipeline)
Week 4: D1-D5 (retrieval + context building)
Week 5: E1-E6 (frontend cleanup)
Week 6: F1-F5 (performance tuning)
```

---

## Summary of Critical Priorities

1. **Replace mock embeddings** with real ONNX model — current RAG is non-functional
2. **Persist chunks + embeddings in SQLite** — lost on every page reload today
3. **Implement server-side (Rust) RAG pipeline** — frontend JS is wrong layer
4. **Add conversation history to AI prompts** — currently only sends 1 message
5. **Token budget management** — no protection against context overflow
6. **Wire TauriApiKeysManager** — API keys still in localStorage when in Tauri

These 6 items represent the minimum viable improvements to make the RAG system functional.
