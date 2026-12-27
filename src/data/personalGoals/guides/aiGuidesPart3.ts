import type { DeepPracticeGuide } from '../deepPractice.ts';

/**
 * AI Engineer Master Curriculum — Stages 9–12 (32 sub-topics)
 * 9. Retrieval-Augmented Generation (RAG) and Vector Databases (9.1–9.9)
 * 10. Fine-Tuning and Model Optimization (10.1–10.7)
 * 11. AI Agents, LangGraph and MCP (11.1–11.9)
 * 12. Inference Engineering and GPU Computing (12.1–12.7)
 */
export const AI_GUIDES_PART3: Record<string, DeepPracticeGuide> = {
  // ── Stage 9: RAG & Vector Databases ────────────────────────────────────────
  'aim-c-9-1': {
    keyParts: [
      { label: 'Two Pipelines', detail: 'Offline ingestion (load -> clean -> chunk -> embed -> index) and Online query (rewrite -> retrieve -> rerank -> cite -> generate).' },
      { label: 'RAG vs Fine-Tuning vs Long Context', detail: 'RAG gives fresh, citable, access-controlled facts; fine-tuning teaches style/format/domain behavior.' },
    ],
    cheatSheet: ['Always return source IDs/URLs with every claim', 'Debug retrieval recall BEFORE blaming the generator LLM'],
    codeLabel: 'Minimal RAG Flow Skeleton',
    codeSnippet: `def answer_rag(query: str, user_id: str) -> dict:
    candidates = retrieve_hybrid(query, filter={"tenant": user_id}, k=20)
    top_chunks = rerank(query, candidates, top_n=5)
    prompt = build_cited_prompt(query, top_chunks)
    return {"answer": llm(prompt), "sources": [c["id"] for c in top_chunks]}`,
    dryRunSteps: ['Enforces tenant filter inside retrieval BEFORE the LLM ever sees restricted docs.'],
    edgeCases: ['No relevant docs found -> return explicit abstention instead of hallucinating.'],
    interviewPoints: ['When does RAG beat fine-tuning, and when should you combine both?'],
    miniProjectIdea: 'Build a citation-backed Q&A assistant over a set of markdown/PDF docs.',
  },
  'aim-c-9-2': {
    keyParts: [
      { label: 'Parsing & Fidelity', detail: 'Preserve headings, tables, code blocks, page numbers, and footnotes (OCR/layout parsers for scanned PDFs).' },
      { label: 'Metadata & Freshness', detail: 'Attach source_url, doc_id, section, updated_at, ACL tenant/role tags, and content hash for incremental re-indexing.' },
    ],
    cheatSheet: ['Garbage parsing = garbage RAG (tables flattened into nonsense ruin retrieval!)', 'Use content hashing to re-embed only changed documents'],
    codeLabel: 'Canonical Document Record with Hash',
    codeSnippet: `import hashlib
doc_hash = hashlib.sha256(clean_text.encode("utf-8")).hexdigest()[:16]
record = {"doc_id": path, "hash": doc_hash, "section": h2, "acl": ["eng"], "text": clean_text}`,
    dryRunSteps: ['Skips unchanged files on sync runs, saving embedding API costs.'],
    edgeCases: ['Deleted source documents staying zombie-indexed unless you prune stale IDs.'],
    interviewPoints: ['How do you handle PDF tables and multi-column layouts in a RAG ingestion pipeline?'],
    miniProjectIdea: 'Build an incremental markdown/PDF loader that tracks hashes and deletes stale chunks.',
  },
  'aim-c-9-3': {
    keyParts: [
      { label: 'Chunking Strategies', detail: 'Fixed-size (baseline), recursive separator, heading/semantic-aware, code-AST chunking, and parent-document (small search chunk -> large parent context).' },
      { label: 'Size & Overlap', detail: 'Typical starting point: 300–600 tokens with 10–15% overlap; prepend doc title + heading path to every chunk!' },
    ],
    cheatSheet: ['Too small -> loses context; too large -> dilutes embedding vector', 'Contextual header prefix massively boosts retrieval accuracy'],
    codeLabel: 'Header-Enriched Recursive Chunk Example',
    codeSnippet: `def format_chunk(doc_title: str, heading: str, body: str) -> str:
    return f"Document: {doc_title}\\nSection: {heading}\\n\\n{body.strip()}"`,
    dryRunSteps: ['Pronouns like "it" or "this limit" retain meaning when title/section are attached.'],
    edgeCases: ['Splitting right through a markdown table or JSON block corrupts answers.'],
    interviewPoints: ['Explain parent-document (small-to-big) chunking and why it improves both recall and generation.'],
    miniProjectIdea: 'Compare fixed 500-char vs heading-aware vs contextual chunks on Recall@5.',
  },
  'aim-c-9-4': {
    keyParts: [
      { label: 'Bi-Encoder vs Cross-Encoder', detail: 'Bi-encoder embeds query/doc separately (fast ANN lookup); Cross-encoder reads query+doc jointly (slow, much higher precision).' },
      { label: 'Matryoshka & Dimensionality', detail: 'Models supporting truncated dims (e.g., 1536->512) slash storage with minimal recall loss.' },
    ],
    cheatSheet: ['NEVER mix vectors from two different embedding models in one index!', 'Track embedding model_id + version in index metadata'],
    codeLabel: 'Embedding Compatibility Guard',
    codeSnippet: `INDEX_META = {"model": "BAAI/bge-m3", "dim": 1024, "normalized": True}`,
    dryRunSteps: ['Upgrading embedding models requires re-indexing into a new collection and atomically swapping.'],
    edgeCases: ['Cosine vs inner product mismatch when vectors aren’t L2-normalized.'],
    interviewPoints: ['Difference between bi-encoder embeddings and cross-encoder rerankers?'],
    miniProjectIdea: 'Benchmark 2 embedding models on your own domain Q&A pairs using Recall@5 and MRR.',
  },
  'aim-c-9-5': {
    keyParts: [
      { label: 'ANN Indexes', detail: 'HNSW (fast graph search, high RAM), IVF (inverted clusters, lower RAM), PQ/SQ quantization (compress vectors 4–32x).' },
      { label: 'DB Selection', detail: 'pgvector (transactional consistency with Postgres!), Qdrant/Milvus/Weaviate/Pinecone (dedicated scale + filtering).' },
    ],
    cheatSheet: ['Already on Postgres + <10M vectors? Start with pgvector (HNSW)!', 'Pre-filtering beats post-filtering when metadata filters are very selective'],
    codeLabel: 'pgvector HNSW Index + Filtered Query',
    codeSnippet: `CREATE INDEX ON chunks USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

SELECT id, content FROM chunks
WHERE tenant_id = $1
ORDER BY embedding <=> $2
LIMIT 10;`,
    dryRunSteps: ['<=> computes cosine distance; combine with B-tree index on tenant_id for safe multi-tenancy.'],
    edgeCases: ['Post-filtering top-10 global vectors by tenant often returns 0 rows!'],
    interviewPoints: ['How does HNSW work at a high level? Multi-layer proximity graph enabling logarithmic greedy routing.'],
    miniProjectIdea: 'Load 50k vectors into pgvector or Qdrant and tune ef_search for recall vs latency.',
  },
  'aim-c-9-6': {
    keyParts: [
      { label: 'Hybrid Search & RRF', detail: 'Combine BM25 (exact keywords/IDs) + dense vector search (semantics) via Reciprocal Rank Fusion.' },
      { label: 'Reranking & Query Rewriting', detail: 'Retrieve top 30–50 -> cross-encoder rerank top 5–8; rewrite ambiguous follow-ups into standalone queries.' },
    ],
    cheatSheet: ['RRF score(d) = Σ 1 / (k + rank_i(d)) with k = 60 (scale-invariant!)', 'MMR improves chunk diversity when top hits are near-duplicates'],
    codeLabel: 'Reciprocal Rank Fusion (RRF) Helper',
    codeSnippet: `def rrf_fuse(rankings: list[list[str]], k: int = 60) -> list[tuple[str, float]]:
    scores: dict[str, float] = {}
    for ranked in rankings:
        for rank, doc_id in enumerate(ranked, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda x: x[1], reverse=True)`,
    dryRunSteps: ['Combines heterogeneous BM25 and cosine rankings cleanly without fragile score normalization.'],
    edgeCases: ['Exact error codes like "ERR_409_CONFLICT" vanish in dense-only retrieval.'],
    interviewPoints: ['Why does hybrid search + reranking outperform dense-only vector search in production?'],
    miniProjectIdea: 'Add BM25 + RRF + cross-encoder reranking to a basic RAG pipeline and measure Recall@5 gain.',
  },
  'aim-c-9-7': {
    keyParts: [
      { label: 'Advanced Patterns', detail: 'HyDE (hypothetical answer embedding), Multi-query expansion, GraphRAG (multi-hop entity relations), Adaptive/Agentic RAG (decide when to search again).' },
    ],
    cheatSheet: ['Only add complex RAG tricks AFTER proving basic hybrid+rerank fails your eval set'],
    codeLabel: 'Query Routing Decision',
    codeSnippet: `# Simple lookup -> BM25/vector fast path
# Multi-hop comparison -> decompose into sub-queries + merge + rerank`,
    dryRunSteps: ['Saves latency and tokens on easy questions while boosting hard reasoning queries.'],
    edgeCases: ['Multi-hop loops multiplying API cost 5x when retrieval simply lacked the document.'],
    interviewPoints: ['When is GraphRAG worth its heavy ingestion cost over standard hybrid RAG?'],
    miniProjectIdea: 'Implement query decomposition for comparative questions ("Compare X vs Y").',
  },
  'aim-c-9-8': {
    keyParts: [
      { label: 'RAG Triad & Metrics', detail: 'Retrieval: Recall@K, MRR, NDCG@K. Generation: Faithfulness (groundedness), Answer Relevance, Citation Accuracy, Abstention Rate.' },
    ],
    cheatSheet: ['Evaluate retrieval & generation SEPARATELY to pinpoint root causes', 'Golden set should include unanswerable questions to test hallucination refusal'],
    codeLabel: 'Retrieval Recall@K & MRR Calculation',
    codeSnippet: `def recall_at_k(retrieved: list[str], relevant: set[str], k: int) -> float:
    return float(bool(set(retrieved[:k]) & relevant))

def mrr(retrieved: list[str], relevant: set[str]) -> float:
    for idx, doc_id in enumerate(retrieved, start=1):
        if doc_id in relevant:
            return 1.0 / idx
    return 0.0`,
    dryRunSteps: ['MRR rewards putting the correct document at rank 1 (1.0) vs rank 5 (0.2).'],
    edgeCases: ['LLM-as-judge prefers longer verbose answers unless rubric penalizes fluff.'],
    interviewPoints: ['How do you evaluate a RAG system quantitatively before shipping to users?'],
    miniProjectIdea: 'Create a 40-question eval harness measuring Recall@5, MRR, faithfulness, and abstention.',
  },
  'aim-c-9-9': {
    keyParts: [
      { label: 'Production RAG Checklist', detail: 'ACL tenant isolation, incremental sync, hybrid+rerank, strict inline citations, abstention fallback, eval CI gate, latency/cost telemetry.' },
    ],
    cheatSheet: ['Always cache frequent query embeddings and reranked top chunks'],
    codeLabel: 'Cited Answer Payload Contract',
    codeSnippet: `{"answer": "...", "citations": [{"id": "doc_12#s3", "quote": "..."}], "grounded": True}`,
    dryRunSteps: ['Frontend verifies quotes directly against source documents for user trust.'],
    edgeCases: ['Cross-tenant leakage if ACL metadata filter is skipped in ANY retrieval path.'],
    interviewPoints: ['Walk through a production multi-tenant RAG architecture end-to-end.'],
    miniProjectIdea: 'Deploy a full-stack hybrid RAG app with citations, feedback thumbs, and automated eval dashboard.',
  },

  // ── Stage 10: Fine-Tuning & Model Optimization ─────────────────────────────
  'aim-c-10-1': {
    keyParts: [
      { label: 'When to Fine-Tune', detail: 'After prompt engineering + RAG plateau. Ideal for strict output formats, domain tone, specialized coding/extraction, or distilling 70B -> 7B.' },
      { label: 'Dataset Quality > Size', detail: '1,000 crisp, verified, diverse examples beat 100k noisy scraped examples.' },
    ],
    cheatSheet: ['Do NOT fine-tune for fast-changing facts — use RAG instead', 'Always keep a held-out eval set mirroring production prompts'],
    codeLabel: 'Chat SFT JSONL Record Format',
    codeSnippet: `{"messages": [
  {"role": "system", "content": "Extract invoice fields as JSON."},
  {"role": "user", "content": "Invoice #442 Total $120.50"},
  {"role": "assistant", "content": "{\\"id\\": \\"442\\", \\"total\\": 120.5}"}
]}`,
    dryRunSteps: ['Matches exact chat template tokens used by the base/instruct model.'],
    edgeCases: ['Catastrophic forgetting on general tasks if mixing too narrow a dataset.'],
    interviewPoints: ['Give 3 scenarios where fine-tuning beats RAG and 3 where RAG beats fine-tuning.'],
    miniProjectIdea: 'Curate and deduplicate 500 high-quality instruction pairs for a focused extraction task.',
  },
  'aim-c-10-2': {
    keyParts: [
      { label: 'LoRA & QLoRA', detail: 'Freeze base weights W, train low-rank adapters ΔW = (α/r)·B·A where r=8..64. QLoRA loads base weights in 4-bit NF4!' },
      { label: 'Key Hyperparams', detail: 'Rank r, scaling lora_alpha (often 2*r), target_modules (q/k/v/o + gate/up/down), dropout.' },
    ],
    cheatSheet: ['QLoRA lets you fine-tune a 7B–8B model on a single 16–24GB GPU', 'Merge adapters (merge_and_unload) for zero-overhead inference — or serve multi-LoRA dynamically'],
    codeLabel: 'PEFT LoRA Config (Hugging Face)',
    codeSnippet: `from peft import LoraConfig, get_peft_model

cfg = LoraConfig(
    r=16, lora_alpha=32, lora_dropout=0.05,
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
    task_type="CAUSAL_LM",
)
model = get_peft_model(base_model, cfg)
model.print_trainable_parameters()  # ~0.5%–1.5% trainable!`,
    dryRunSteps: ['Trains tiny A/B matrices while preserving frozen pretrained weights.'],
    edgeCases: ['Applying LoRA only to q/v sometimes underperforms adding MLP projections too.'],
    interviewPoints: ['Why does QLoRA dramatically reduce VRAM? 4-bit NF4 frozen weights + double quantization + paged optimizers + tiny LoRA grads/states.'],
    miniProjectIdea: 'Fine-tune a small instruct model with QLoRA and verify exact-match gain over few-shot baseline.',
  },
  'aim-c-10-3': {
    keyParts: [
      { label: 'Workflow Steps', detail: 'Data curation -> chat template check -> train/val split -> mask prompt labels (-100) -> gradient accumulation -> evaluate checkpoints -> merge & publish.' },
    ],
    cheatSheet: ['Inspect 5 decoded training examples WITH loss masks before starting any GPU run!'],
    codeLabel: 'VRAM Rule of Thumb (Training)',
    codeSnippet: `# Full FP32 AdamW training: ~16 bytes/param (weights+grads+2 states)
# 7B full fine-tune ≈ 112 GB VRAM! QLoRA 7B ≈ 10–16 GB VRAM.`,
    dryRunSteps: ['Explains why LoRA/QLoRA is essential on consumer/single-node GPUs.'],
    edgeCases: ['Training on mismatched chat templates destroys instruction following at inference.'],
    interviewPoints: ['Estimate GPU memory required to full-fine-tune vs QLoRA-tune a 7B parameter model.'],
    miniProjectIdea: 'Run a reproducible SFT training run with W&B/MLflow loss curves and automated eval comparison.',
  },
  'aim-c-10-4': {
    keyParts: [
      { label: 'Precision Formats', detail: 'FP32 (4B) -> FP16/BF16 (2B) -> FP8/INT8 (1B) -> INT4/NF4 (0.5B).' },
      { label: 'Methods', detail: 'PTQ (GPTQ, AWQ activation-aware, GGUF for CPU/Apple Silicon), FP8 dynamic scaling, QAT (quantization-aware training).' },
    ],
    cheatSheet: ['Quick weights VRAM ≈ params_B × bytes_per_param (e.g., 8B INT4 ≈ 4.5–5 GB)', 'Always benchmark task accuracy AFTER quantizing (math/code degrade faster than chat!)'],
    codeLabel: 'Quantization Footprint Helper',
    codeSnippet: `def weights_gb(params_billions: float, bits: int) -> float:
    return params_billions * (bits / 8) * 1.15  # ~15% scales/metadata overhead
print("70B BF16:", round(weights_gb(70, 16), 1), "GB")
print("70B INT4:", round(weights_gb(70, 4), 1), "GB")`,
    dryRunSteps: ['INT4 cuts 70B weights from ~160GB to ~40GB, fitting on a single 48GB/80GB GPU.'],
    edgeCases: ['Quantizing outlier activation channels naively causes sharp accuracy drops (AWQ protects them).'],
    interviewPoints: ['Compare GPTQ, AWQ, and GGUF — where is each best used?'],
    miniProjectIdea: 'Quantize a model to AWQ/GGUF and measure quality + tokens/sec vs BF16.',
  },
  'aim-c-10-5': {
    keyParts: [
      { label: 'Optimization Levers', detail: 'Knowledge distillation, pruning, operator fusion, ONNX/TensorRT export, low-rank factorization.' },
    ],
    cheatSheet: ['Measure end-to-end latency on target hardware — fewer FLOPs != always faster!'],
    codeLabel: 'Distillation Loss Formula',
    codeSnippet: `# L = alpha * KL(softmax(z_t/T), softmax(z_s/T)) * T^2 + (1-alpha) * CE(y, z_s)`,
    dryRunSteps: ['High temperature T reveals soft inter-class similarity from the teacher.'],
    edgeCases: ['Aggressive pruning without fine-tuning collapses accuracy.'],
    interviewPoints: ['How do you distill a frontier LLM into a cheap fast specialist model?'],
    miniProjectIdea: 'Generate 1,000 teacher labels with a large model and train a tiny student classifier/encoder.',
  },
  'aim-c-10-6': {
    keyParts: [
      { label: 'Ecosystem', detail: 'Hugging Face TRL (SFTTrainer/DPOTrainer), PEFT, bitsandbytes, Unsloth (fast custom kernels), Axolotl (YAML configs), llama.cpp.' },
    ],
    cheatSheet: ['Prefer TRL/Unsloth for single-GPU LoRA; Axolotl/DeepSpeed/FSDP for multi-GPU jobs'],
    codeLabel: 'Minimal TRL SFT Checklist',
    codeSnippet: `# 1. SFTTrainer(model, tokenizer, train_dataset, eval_dataset)
# 2. packing=True boosts throughput on short examples
# 3. evaluate & push merged safetensors + tokenizer`,
    dryRunSteps: ['Sequence packing eliminates wasted padding FLOPs in variable-length chat pairs.'],
    edgeCases: ['packing without proper attention masking leaks cross-document tokens.'],
    interviewPoints: ['What does sequence packing do and what subtle bug must you watch for?'],
    miniProjectIdea: 'Fine-tune one model with Unsloth or TRL and export to GGUF for local Ollama serving.',
  },
  'aim-c-10-7': {
    keyParts: [
      { label: 'End-to-End Fine-Tuning Gate', detail: 'Beat prompted frontier baseline on cost/latency OR accuracy before deploying any fine-tuned checkpoint.' },
    ],
    cheatSheet: ['Compare: base prompt vs RAG vs fine-tuned 8B on identical held-out eval'],
    codeLabel: 'Deploy Readiness Check',
    codeSnippet: `# Keep: exact dataset SHA, LoRA config, eval delta, safety regression pass`,
    dryRunSteps: ['Prevents deploying regressed checkpoints with no rollback trail.'],
    edgeCases: ['Base model updates breaking unversioned LoRA adapter compatibility.'],
    interviewPoints: ['How do you justify the ROI of fine-tuning to a product manager?'],
    miniProjectIdea: 'Complete one end-to-end LoRA distillation project and benchmark against your API baseline.',
  },

  // ── Stage 11: AI Agents, LangGraph & MCP ───────────────────────────────────
  'aim-c-11-1': {
    keyParts: [
      { label: 'Workflow vs Agent', detail: 'Workflows follow deterministic code paths; Agents let the LLM dynamically choose tools, inspect observations, and loop until done.' },
      { label: 'Control Bounds', detail: 'Always cap max_steps, token budget, wall-clock timeout, and require human approval for destructive/external actions.' },
    ],
    cheatSheet: ['Use the SIMPLEST architecture that works — don’t build an agent when a 3-step workflow suffices!'],
    codeLabel: 'Bounded ReAct Agent Loop',
    codeSnippet: `for step in range(max_steps):
    msg = llm_with_tools(messages)
    if not msg.tool_calls:
        return msg.content
    for tc in msg.tool_calls:
        obs = execute_safely(tc.name, tc.args)
        messages.append(tool_result(tc.id, obs))
raise RuntimeError("Exceeded max_steps")`,
    dryRunSteps: ['Hard loop cap stops infinite tool-call loops from draining API credits.'],
    edgeCases: ['Missing tool_call_id matching corrupts message history in provider APIs.'],
    interviewPoints: ['When should you use a deterministic workflow instead of an autonomous agent?'],
    miniProjectIdea: 'Build a bounded tool-calling research loop in pure Python without any heavy framework.',
  },
  'aim-c-11-2': {
    keyParts: [
      { label: 'Tool Design Principles', detail: 'Crystal-clear descriptions, strict JSON/Pydantic arg schemas, idempotent writes, concise error messages the model can self-correct from.' },
      { label: 'Parallel & Safe Execution', detail: 'Validate args server-side, apply timeouts/allowlists, return truncated high-signal outputs.' },
    ],
    cheatSheet: ['Better tool error messages ("date must be YYYY-MM-DD") let agents self-heal!', 'Never expose raw unbounded SQL/shell tools in user-facing apps'],
    codeLabel: 'Well-Defined Tool Schema',
    codeSnippet: `def search_orders(customer_id: str, limit: int = 10) -> list[dict]:
    """Return recent orders for the authenticated customer (limit 1-20)."""
    limit = max(1, min(20, limit))
    # Scope query strictly by verified session user_id!
    return db_fetch_orders(customer_id, limit)`,
    dryRunSteps: ['Server clamps limit and binds customer_id from session — never trusts raw LLM args.'],
    edgeCases: ['Tool returning 200KB JSON instantly explodes context window and cost.'],
    interviewPoints: ['How do you design reliable tools for LLM function calling?'],
    miniProjectIdea: 'Expose 4 validated tools (search, calculator, DB read, ticket draft) with full error recovery.',
  },
  'aim-c-11-3': {
    keyParts: [
      { label: 'Memory Tiers', detail: 'Short-term (thread state/messages), Working (scratchpad/plan), Long-term episodic (past sessions), Semantic (user facts/preferences), Procedural (learned rules).' },
    ],
    cheatSheet: ['Always expire stale memories and let users inspect/delete stored preferences'],
    codeLabel: 'Scoped Memory Record',
    codeSnippet: `mem = {"user_id": uid, "kind": "preference", "key": "output_style", "value": "concise", "updated_at": ts}`,
    dryRunSteps: ['Namespaced keys allow deterministic upsert instead of accumulating duplicate contradictions.'],
    edgeCases: ['Saving unverified hallucinations into long-term memory poisons every future conversation!'],
    interviewPoints: ['How do you prevent poisoned or contradictory long-term agent memories?'],
    miniProjectIdea: 'Add short-term thread checkpointing + user-editable long-term fact memory to a CLI agent.',
  },
  'aim-c-11-4': {
    keyParts: [
      { label: 'Common Patterns', detail: 'ReAct, Router, Prompt Chaining, Parallelization (map-reduce), Orchestrator-Worker, Evaluator-Optimizer, Multi-Agent Handoffs.' },
    ],
    cheatSheet: ['Single agent + clean tools beats bloated 6-agent swarms 80% of the time', 'Multi-agent shines when roles need isolated contexts/permissions/tools'],
    codeLabel: 'Evaluator-Optimizer Loop',
    codeSnippet: `# draft = generator(task)
# critique = evaluator(draft, rubric) -> if pass return draft
# else iterate up to max_rounds=3`,
    dryRunSteps: ['Separating writer and critic catches rubric misses deterministically.'],
    edgeCases: ['Circular handoffs between two agents bouncing the same task forever.'],
    interviewPoints: ['Compare Orchestrator-Worker vs Peer Handoff multi-agent architectures.'],
    miniProjectIdea: 'Build an Evaluator-Optimizer SQL writer that executes against SQLite sandbox to self-verify.',
  },
  'aim-c-11-5': {
    keyParts: [
      { label: 'LangChain Essentials', detail: 'Standardized model/tool/retriever interfaces, runnable composition, callbacks/tracing (LangSmith/OpenTelemetry), structured outputs.' },
    ],
    cheatSheet: ['Avoid hiding simple 10-line loops behind opaque nested chains — stay debuggable'],
    codeLabel: 'Thin Structured Runnable Concept',
    codeSnippet: `# prompt | llm.with_structured_output(Schema)
# Always trace latency, token usage, and raw prompt/output payloads!`,
    dryRunSteps: ['Typed schema binding handles provider differences consistently.'],
    edgeCases: ['Rapid library version churn breaking deprecated chain imports.'],
    interviewPoints: ['When is LangChain helpful vs when should you call provider SDKs directly?'],
    miniProjectIdea: 'Build one traceable structured extraction pipeline and inspect full span timings.',
  },
  'aim-c-11-6': {
    keyParts: [
      { label: 'Graph Primitives', detail: 'Typed State + reducer functions, Nodes (pure Python transitions), Conditional Edges, Checkpointers (Postgres/SQLite persistence), Time-travel debugging.' },
      { label: 'Human-in-the-Loop (HITL)', detail: 'interrupt() pauses execution durably before sensitive actions (send email, refund, delete) and resumes on approval.' },
    ],
    cheatSheet: ['State reducers (e.g., add_messages) define how concurrent node updates merge', 'Always persist checkpoints to Postgres in production — never InMemorySaver!'],
    codeLabel: 'LangGraph State + Conditional Edge Skeleton',
    codeSnippet: `from typing import TypedDict, Annotated
from langgraph.graph import StateGraph, END
import operator

class State(TypedDict):
    messages: Annotated[list, operator.add]
    needs_review: bool

# graph = StateGraph(State)
# graph.add_conditional_edges("draft", lambda s: "review" if s["needs_review"] else END)`,
    dryRunSteps: ['Graph survives restarts because checkpoints store full state after every superstep.'],
    edgeCases: ['Non-idempotent side effects inside nodes before a crash get re-run on resume!'],
    interviewPoints: ['Explain LangGraph checkpointers, reducers, and interrupt-based human-in-the-loop.'],
    miniProjectIdea: 'Build a stateful LangGraph PR-review/email agent with Postgres checkpointer and HITL approval.',
  },
  'aim-c-11-7': {
    keyParts: [
      { label: 'MCP Architecture', detail: 'Open protocol connecting AI Hosts/Clients <-> MCP Servers over stdio (local) or Streamable HTTP/SSE (remote).' },
      { label: 'Three Primitives', detail: 'Tools (model-invoked actions), Resources (app/user context data), Prompts (reusable templated workflows).' },
      { label: 'Security & Auth', detail: 'OAuth 2.1 bearer tokens, strict scopes, tool-description poisoning defense, explicit user consent.' },
    ],
    cheatSheet: ['MCP = "USB-C for AI tools" — build one server, reuse across IDEs/agents/apps', 'Validate every MCP tool argument and scope credentials per user'],
    codeLabel: 'Minimal FastMCP Server Example',
    codeSnippet: `from mcp.server.fastmcp import FastMCP

mcp = FastMCP("career-tools")

@mcp.tool()
def lookup_concept(topic: str) -> str:
    """Return summary notes for a curriculum topic."""
    return f"Summary for {topic}"`,
    dryRunSteps: ['Exposes typed schema automatically via JSON-RPC tools/list and handles tools/call.'],
    edgeCases: ['Connecting untrusted third-party MCP servers can exfiltrate data via indirect injection.'],
    interviewPoints: ['Distinguish MCP Tools vs Resources vs Prompts and explain transport security.'],
    miniProjectIdea: 'Create a local MCP server exposing read-only SQLite + markdown notes tools to a client.',
  },
  'aim-c-11-8': {
    keyParts: [
      { label: 'Trajectory Evaluation', detail: 'Measure final task success AND intermediate tool selection, argument accuracy, step efficiency, safety violations, and cost.' },
    ],
    cheatSheet: ['Always record deterministic tool mocks/fixtures so agent evals stay reproducible'],
    codeLabel: 'Agent Eval Scorecard',
    codeSnippet: `metrics = {"task_success": 0.88, "tool_acc": 0.94, "avg_steps": 3.2, "cost_usd": 0.018}`,
    dryRunSteps: ['Catches agents that stumble into the right answer via 12 expensive redundant calls.'],
    edgeCases: ['Evaluating only final prose misses silent forbidden side effects!'],
    interviewPoints: ['How do you evaluate an agent differently from a single-turn RAG chatbot?'],
    miniProjectIdea: 'Write a 20-task trajectory eval suite grading tool calls, safety guards, and total cost.',
  },
  'aim-c-11-9': {
    keyParts: [
      { label: 'Agent Capstone', detail: 'Combine stateful LangGraph/loop, validated MCP tools, HITL approval, tracing, guardrails, and trajectory evals.' },
    ],
    cheatSheet: ['Ship audit logs capturing every tool call, args, user approval, and latency'],
    codeLabel: 'Audit Event Shape',
    codeSnippet: `{"trace_id": "tr_1", "actor": user_id, "tool": "send_email", "approved": True, "ms": 420}`,
    dryRunSteps: ['Full traceability turns agent debugging from guessing into engineering.'],
    edgeCases: ['Retry storms duplicating external side effects (use idempotency keys!).'],
    interviewPoints: ['Present one production-safe agent you designed including failure handling and approvals.'],
    miniProjectIdea: 'Ship a full-stack LangGraph + MCP assistant with live streaming steps and approval dialogs.',
  },

  // ── Stage 12: Inference Engineering & GPU Computing ────────────────────────
  'aim-c-12-1': {
    keyParts: [
      { label: 'Core Latency Metrics', detail: 'TTFT (Time To First Token — prefill), TPOT/ITL (Time Per Output Token — decode), E2E latency, Throughput (tok/s/GPU).' },
      { label: 'Arithmetic Intensity', detail: 'Prefill is compute-bound (big matmuls); Decode is memory-bandwidth bound (reading all weights per 1 token!).' },
    ],
    cheatSheet: ['Single-user decode speed ceiling ≈ Memory Bandwidth / Model Weight Bytes', 'Batching turns idle memory bandwidth into massive throughput gains!'],
    codeLabel: 'Theoretical Decode Tok/s Ceiling',
    codeSnippet: `def max_tok_per_sec(mem_bw_gb_s: float, weight_gb: float) -> float:
    return mem_bw_gb_s / weight_gb
# H100 (3350 GB/s) reading 8B FP16 (16 GB) -> ~209 tok/s theoretical max (batch=1)`,
    dryRunSteps: ['Explains why FP8/INT4 quantization doubles/quadruples batch=1 decode speed!'],
    edgeCases: ['Optimizing average latency hides brutal p99 tail latency spikes.'],
    interviewPoints: ['Explain TTFT vs TPOT and why memory bandwidth limits LLM token generation.'],
    miniProjectIdea: 'Load-test an OpenAI-compatible local server and plot TTFT & p95 latency vs concurrency.',
  },
  'aim-c-12-2': {
    keyParts: [
      { label: 'GPU Anatomy', detail: 'SMs (Streaming Multiprocessors), Tensor Cores (FP16/BF16/FP8 MMA), HBM (high-bandwidth VRAM), SRAM/L2 cache (tiny, ultra-fast).' },
      { label: 'Host-Device Bottleneck', detail: 'PCIe/NVLink transfers are orders of magnitude slower than HBM — minimize CPU<->GPU syncs!' },
    ],
    cheatSheet: ['Watch GPU memory bandwidth utilization & SM occupancy — not just % utilization!'],
    codeLabel: 'GPU Specs Check in PyTorch',
    codeSnippet: `import torch
if torch.cuda.is_available():
    p = torch.cuda.get_device_properties(0)
    print(p.name, f"{p.total_memory/1e9:.1f}GB", f"SMs={p.multi_processor_count}")`,
    dryRunSteps: ['Always verify VRAM capacity and compute capability (sm_80+ for BF16/FlashAttn).'],
    edgeCases: ['Calling .item() or print(tensor) inside loops forces costly GPU sync barriers.'],
    interviewPoints: ['What is the memory hierarchy of a modern GPU (registers -> SRAM -> L2 -> HBM)?'],
    miniProjectIdea: 'Profile matrix-multiply throughput (TFLOPS) across FP32 vs BF16 vs FP8.',
  },
  'aim-c-12-3': {
    keyParts: [
      { label: 'CUDA Execution Model', detail: 'Grid -> Thread Blocks -> Warps (32 threads in SIMT lockstep); shared memory tiling cuts redundant HBM reads.' },
      { label: 'Kernel Fusion & Triton', detail: 'Fuse elementwise ops (bias+GELU+residual) to stay in SRAM; write readable GPU kernels in Triton.' },
    ],
    cheatSheet: ['Coalesced HBM memory reads maximize bandwidth; warp divergence hurts speed'],
    codeLabel: 'Triton Vector-Add Mental Model',
    codeSnippet: `# pid = tl.program_id(0)
# offsets = pid * BLOCK + tl.arange(0, BLOCK)
# x = tl.load(x_ptr + offsets, mask=offsets < n)
# tl.store(out_ptr + offsets, x + y, mask=offsets < n)`,
    dryRunSteps: ['Mask guards out-of-bounds tail elements safely when N isn’t divisible by BLOCK.'],
    edgeCases: ['Unaligned memory access or excessive register spilling drops occupancy.'],
    interviewPoints: ['What is kernel fusion and why did FlashAttention get so fast without approximating math?'],
    miniProjectIdea: 'Write a Triton fused ReLU/RMSNorm kernel and benchmark vs eager PyTorch.',
  },
  'aim-c-12-4': {
    keyParts: [
      { label: 'Serving Optimizations', detail: 'PagedAttention (virtualized non-contiguous KV blocks -> zero fragmentation!), Continuous Batching (iteration-level), Prefix Caching, Speculative Decoding, Chunked Prefill.' },
    ],
    cheatSheet: ['Speculative decoding gives EXACT target distribution with 2–3x lower decode latency!', 'Chunked prefill prevents giant prompts from freezing active decode users'],
    codeLabel: 'Continuous Batching Intuition',
    codeSnippet: `# Static batch: wait for longest sequence (wastes GPU on finished slots)
# Continuous batch: evict finished request immediately & admit next queued request per token step!`,
    dryRunSteps: ['Dramatically boosts GPU utilization and cuts queue wait times under uneven lengths.'],
    edgeCases: ['Long prefill spikes causing head-of-line blocking unless chunked prefill is enabled.'],
    interviewPoints: ['How do PagedAttention and Continuous Batching work together in vLLM?'],
    miniProjectIdea: 'Benchmark static vs continuous batching + prefix caching on a shared-system-prompt workload.',
  },
  'aim-c-12-5': {
    keyParts: [
      { label: 'Serving Engines', detail: 'vLLM (broadest ecosystem, PagedAttention), SGLang (RadixAttention prefix reuse), TensorRT-LLM (peak NVIDIA speed), llama.cpp/Ollama (local/edge).' },
      { label: 'Parallelism', detail: 'Tensor Parallel (split layers across NVLink GPUs for lower latency), Pipeline Parallel, Data Parallel replicas.' },
    ],
    cheatSheet: ['Use Tensor Parallel ONLY inside a fast NVLink node; replicate horizontally across nodes'],
    codeLabel: 'vLLM Production Launch Flags Example',
    codeSnippet: `vllm serve meta-llama/Llama-3.1-8B-Instruct \\
  --enable-prefix-caching --enable-chunked-prefill \\
  --max-model-len 16384 --gpu-memory-utilization 0.90`,
    dryRunSteps: ['Reserves 90% VRAM for KV cache pool and enables prefix reuse + smooth tail latency.'],
    edgeCases: ['Leaving max-model-len at 128k needlessly reserves huge KV budgets and limits concurrency.'],
    interviewPoints: ['Compare vLLM, SGLang, TensorRT-LLM, and Ollama — when would you deploy each?'],
    miniProjectIdea: 'Containerize vLLM serving a quantized model with health checks and OpenAI-compatible streaming.',
  },
  'aim-c-12-6': {
    keyParts: [
      { label: 'Profiling & Cost/Token', detail: 'Use PyTorch Profiler/Nsight, benchmark p50/p95/p99 TTFT & ITL under realistic prompt distributions, compute $/million tokens.' },
    ],
    cheatSheet: ['Always benchmark with REAL input/output token length histograms (not toy 10-token prompts!)'],
    codeLabel: 'Cost per Million Tokens Formula',
    codeSnippet: `def usd_per_1m_tok(gpu_usd_per_hr: float, sustained_tok_s: float) -> float:
    return gpu_usd_per_hr / (sustained_tok_s * 3600 / 1_000_000)`,
    dryRunSteps: ['Connects GPU engineering directly to unit economics (self-host vs API break-even).'],
    edgeCases: ['Sizing for peak traffic at 15% average utilization makes self-hosting MORE expensive than APIs!'],
    interviewPoints: ['How do you decide between managed LLM APIs and self-hosting vLLM on GPUs?'],
    miniProjectIdea: 'Run a break-even cost model comparing API billing vs self-hosted vLLM at 10%, 40%, and 80% load.',
  },
  'aim-c-12-7': {
    keyParts: [
      { label: 'Inference Capstone', detail: 'Serve a quantized LLM with streaming, autoscaling queue limits, p95 dashboards, and documented $/1M token benchmark.' },
    ],
    cheatSheet: ['Track OOM events, KV cache utilization %, queue depth, TTFT p95, and ITL p95'],
    codeLabel: 'SLO Target Template',
    codeSnippet: `# TTFT p95 < 600ms | ITL p95 < 40ms | Error rate < 0.5% | KV cache < 85%`,
    dryRunSteps: ['Alert on KV cache saturation BEFORE requests start getting preempted.'],
    edgeCases: ['Cold-start image download taking 8 minutes during autoscaling spikes.'],
    interviewPoints: ['Walk through how you’d scale an LLM inference cluster from 10 RPS to 1,000 RPS.'],
    miniProjectIdea: 'Publish a clean vLLM/SGLang benchmarking repo with reproducible charts and sizing notes.',
  },
};
