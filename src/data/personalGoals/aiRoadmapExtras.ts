import type { ConceptTemplate } from '../../types/personalGoals.ts';
import { aiConcept } from './aiRoadmapHelper.ts';

/**
 * Additional concepts sourced from the roadmap.sh AI Engineer diagram
 * (ai-engineer.pdf) that complement the 17-stage AI Engineering roadmap
 * without duplicating existing concept keys.
 */
export const AI_ROADMAP_PDF_ADDITIONS: Record<string, ConceptTemplate[]> = {
  'ai-s04-llm-fundamentals': [
    aiConcept({
      key: 'ai-c-role-terminology',
      title: 'AI Engineer Role, Responsibilities & Core Terminology',
      explain:
        'An AI Engineer integrates foundation models into reliable products—differing from an ML Engineer who trains models from scratch—and uses shared vocabulary like AI vs AGI, inference vs training, embeddings, RAG, and agents.',
      why: 'Knowing the role boundaries and core terms prevents over-engineering (e.g., training a model when prompting or RAG solves the task).',
      prereqs: ['Software engineering fundamentals (frontend, backend, or full-stack)'],
      learn: [
        'AI Engineer impact on product development',
        'AI Engineer vs ML Engineer responsibilities',
        'AI vs AGI vs narrow task models',
        'Core glossary: LLMs, Inference, Training, Embeddings, Vector DBs, RAG, Agents, Prompt Engineering',
      ],
      examples: [
        'Product need: Q&A over internal HR docs -> AI Engineer builds chunking + RAG + evals instead of pre-training a custom model.',
      ],
      task: [
        'Write a 1-page architecture decision note mapping 3 product features to the right layer: prompt, RAG, fine-tuning, or custom ML training.',
      ],
      mistakes: [
        'Assuming AI engineering requires training billion-parameter models from scratch',
        'Conflating inference latency optimizations with training pipelines',
      ],
      outcome:
        'Articulate what an AI Engineer owns versus an ML Engineer and accurately use core LLM/AI system terminology.',
      checklist: [
        'Distinguish AI Engineer vs ML Engineer day-to-day scope',
        'Explain training vs inference and AI vs AGI accurately',
        'Map real product needs to prompts, RAG, fine-tuning, or agents',
      ],
      quiz: [
        'Which task is most typical of an AI Engineer rather than a pure ML research engineer?',
        [
          'Inventing a new floating-point hardware circuit',
          'Building, evaluating, and deploying product features powered by foundation models, RAG, and tools',
          'Training a frontier base model from random weights on 10,000 GPUs',
          'Manually labeling every pixel of an ImageNet dataset',
        ],
        1,
        'AI Engineers focus on integrating, grounding, evaluating, and operating foundation models reliably inside real user-facing products.',
      ],
      mins: 30,
    }),
    aiConcept({
      key: 'ai-c-pretrained-models',
      title: 'Pre-trained Models: Benefits, Limitations & Model Selection',
      explain:
        'Pre-trained models already encode broad language and reasoning capabilities so teams can ship quickly without massive datasets, while respecting limits like context window length, knowledge cut-off dates, hallucinations, and latency/cost.',
      why: 'Every production AI decision starts with choosing a model whose context limit, accuracy, cut-off date, and cost fit the problem.',
      prereqs: ['AI Engineer Role, Responsibilities & Core Terminology'],
      learn: [
        'Benefits of pre-trained models (speed, zero/few-shot capability, lower data cost)',
        'Limitations (hallucinations, non-determinism, privacy, cost at scale)',
        'Context length / token limits and effective recall degradation',
        'Knowledge cut-off dates and grounding stale facts',
      ],
      examples: [
        'Policy question from yesterday: cut-off date means the model cannot know it natively -> ground with web search or RAG.',
      ],
      task: [
        'Compare 3 pre-trained models (small fast, balanced, flagship reasoning) across context window, cut-off date, price per 1M tokens, and latency on the same 5 prompts.',
      ],
      mistakes: [
        'Trusting a model to know real-time or private company facts without retrieval',
        'Using the largest flagship model for simple classification or JSON extraction',
      ],
      outcome:
        'Evaluate pre-trained models systematically against context length, cut-off dates, accuracy, cost, and product limitations.',
      checklist: [
        'List 3 benefits and 3 limitations of pre-trained models',
        'Account for knowledge cut-off dates with retrieval or tools',
        'Select model tier based on task difficulty, context size, and budget',
      ],
      quiz: [
        'Why might a pre-trained LLM confidently give an outdated answer about a product release last week?',
        [
          'It ran out of RAM in the browser',
          'Its parameters were frozen at its training knowledge cut-off date without live retrieval',
          'JSON formatting disabled internet access',
          'Temperature was set too low',
        ],
        1,
        'Pre-trained weights only encode patterns seen before their cut-off date; fresh facts require RAG or live tool calls.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'ai-c-model-providers',
      title: 'Major AI Model Providers & Hosted Platforms',
      explain:
        'Beyond OpenAI, production teams deploy models via Anthropic (Claude), Google (Gemini), Mistral AI, Cohere, Replicate, Azure AI, AWS SageMaker/Bedrock, and Hugging Face—each offering different strengths in reasoning, multimodality, open weights, compliance, and regional hosting.',
      why: 'Avoiding single-vendor lock-in lets you optimize cost, uptime, data residency, and task quality with provider fallbacks.',
      prereqs: ['Pre-trained Models: Benefits, Limitations & Model Selection'],
      learn: [
        'Proprietary frontier APIs: OpenAI, Anthropic Claude, Google Gemini, Cohere',
        'Open-weight & serverless model hubs: Mistral AI, Hugging Face, Replicate',
        'Enterprise cloud hosting: Azure AI & AWS SageMaker/Bedrock',
        'Evaluation tradeoffs: SLA, regional compliance, rate limits, pricing & SDK portability',
      ],
      examples: [
        'Route complex coding tasks to a flagship reasoning model and high-volume summarization to a fast low-cost provider behind one adapter interface.',
      ],
      task: [
        'Write a tiny provider-agnostic adapter function `generateText(provider, prompt)` supporting at least 2 providers with normalized token usage output.',
      ],
      mistakes: [
        'Scattering vendor-specific SDK payloads across every UI/service file',
        'Ignoring enterprise data-retention and regional residency rules before sending user data',
      ],
      outcome:
        'Compare major AI providers objectively and structure application code behind a thin, swappable model adapter.',
      checklist: [
        'Summarize strengths of OpenAI, Anthropic, Google Gemini, Mistral, Cohere, Replicate, Azure AI, and AWS SageMaker',
        'Identify when cloud-hosted VPC endpoints beat public APIs',
        'Wrap model calls behind a clean adapter interface',
      ],
      quiz: [
        'What is the main architectural advantage of putting LLM calls behind a thin provider adapter?',
        [
          'It doubles GPU memory automatically',
          'You can swap models, add fallbacks, and compare cost/quality without rewriting business logic',
          'It removes the need for prompt engineering',
          'It guarantees zero hallucinations',
        ],
        1,
        'An adapter isolates vendor-specific SDK differences so routing, fallbacks, and benchmarking stay trivial.',
      ],
      mins: 35,
    }),
  ],

  'ai-s06-prompt-context': [
    aiConcept({
      key: 'ai-c-openai-platform',
      title: 'OpenAI Platform, Chat Completions API & Playground',
      explain:
        'The OpenAI Platform provides the Playground for rapid prompt prototyping and the Chat Completions API for structured multi-turn conversations using system, user, and assistant roles plus parameters like temperature and max tokens.',
      why: 'Iterating in a structured API playground before writing app code dramatically speeds up prompt debugging and baseline testing.',
      prereqs: ['Prompt Engineering', 'LLM Fundamentals'],
      learn: [
        'Chat Completions API message roles (system, user, assistant, tool)',
        'Testing prompts, roles, and decoding params in Playground',
        'Structured outputs & JSON mode patterns',
        'Platform lifecycle: Playground -> API integration -> evals -> fine-tuning',
      ],
      examples: [
        'messages: [{ role: "system", content: "Return valid JSON only." }, { role: "user", content: ticketText }]',
      ],
      task: [
        'Prototype a support-ticket classifier in a prompt playground, lock the system instructions + JSON schema, and reproduce the exact call via SDK/fetch.',
      ],
      mistakes: [
        'Putting untrusted user text inside the system prompt',
        'Hardcoding API keys in frontend bundles instead of calling a backend proxy route',
      ],
      outcome:
        'Prototype prompts cleanly in a playground and ship reliable server-side Chat Completions calls with clear role separation.',
      checklist: [
        'Separate system, user, assistant, and tool roles properly',
        'Keep API keys strictly server-side',
        'Enforce structured output schemas when downstream code parses responses',
      ],
      quiz: [
        'Where should LLM provider API keys live in a web application?',
        [
          'Inside a React component constant',
          'In server-side environment variables accessed only via backend API routes',
          'In URL query parameters',
          'Inside localStorage for easy debugging',
        ],
        1,
        'Client-side keys can be extracted by anyone visiting the app; proxy model calls through a secured backend route.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'ai-c-token-management',
      title: 'Managing Tokens, Context Limits & API Pricing',
      explain:
        'LLM APIs bill and enforce limits by tokens (subword units), not characters or words. Controlling input history, setting max_tokens, counting tokens beforehand, and monitoring input/output token ratios prevent outages and surprise bills.',
      why: 'Output tokens often cost several times more than input tokens, and unbounded conversation histories quickly exceed context windows.',
      prereqs: ['Tokenization', 'OpenAI Platform, Chat Completions API & Playground'],
      learn: [
        'Token counting with tiktoken or provider tokenizer APIs',
        'Setting maximum tokens (max_tokens / max_output_tokens)',
        'Sliding-window & summary trimming for long conversations',
        'Input vs output pricing considerations and cost-per-request estimation',
      ],
      examples: [
        'Est. cost = (inputTokens / 1e6) * inputRate + (outputTokens / 1e6) * outputRate; reject or chunk inputs above budget.',
      ],
      task: [
        'Build a small token-budget estimator that counts tokens in a prompt + chat history, drops oldest turns to stay under 2,000 tokens, and prints estimated USD cost.',
      ],
      mistakes: [
        'Estimating token budget purely from string length on code or non-English text',
        'Forgetting that setting high max_tokens allows runaway output costs on malformed prompts',
      ],
      outcome:
        'Count tokens accurately, enforce safe context & output budgets, and calculate real API cost per feature request.',
      checklist: [
        'Count input/output tokens before or after every model call',
        'Cap output length with explicit max tokens',
        'Trim or summarize long histories before hitting context limits',
      ],
      quiz: [
        'Why should you manage input and output tokens separately when estimating LLM API cost?',
        [
          'Input tokens are always free across all providers',
          'Output tokens are typically priced several times higher than input tokens',
          'Only output tokens count toward context windows',
          'Input tokens cannot be measured accurately',
        ],
        1,
        'Generating tokens autoregressively is more expensive per token, so verbose outputs dominate cost if uncapped.',
      ],
      mins: 35,
    }),
  ],

  'ai-s07-rag-vectordb': [
    aiConcept({
      key: 'ai-c-embedding-apis-oss',
      title: 'Embedding APIs, Open-Source Embeddings & Sentence Transformers',
      explain:
        'You can generate vector embeddings via hosted APIs (like OpenAI Embeddings API) for zero-ops convenience or via open-source Sentence Transformers and Hugging Face embedding models for privacy, zero per-token cost, and local/edge execution.',
      why: 'Embedding quality, dimension size, and pricing determine both retrieval recall and vector storage cost.',
      prereqs: ['Embeddings', 'RAG'],
      learn: [
        'OpenAI Embedding models & pricing tradeoffs (small vs large dims)',
        'Open-source embeddings via Sentence Transformers & Hugging Face',
        'Embedding dimension size, normalization & distance metrics (cosine vs dot)',
        'Critical rule: indexing and querying MUST use the exact same embedding model',
      ],
      examples: [
        'from sentence_transformers import SentenceTransformer; vec = SentenceTransformer("all-MiniLM-L6-v2").encode("How does KV cache work?")',
      ],
      task: [
        'Embed 10 short notes with a local Sentence Transformer (or hosted API), compute cosine similarity against 3 user questions, and verify top-1 matches.',
      ],
      mistakes: [
        'Mixing vectors created by two different embedding models in the same index',
        'Re-embedding static documents on every user query instead of caching them',
      ],
      outcome:
        'Choose between hosted embedding APIs and open-source Sentence Transformers and implement consistent vector generation.',
      checklist: [
        'Compare hosted API embeddings vs open-source Hugging Face models',
        'Keep one consistent embedding model/version per vector index',
        'Estimate embedding + storage costs for target corpus size',
      ],
      quiz: [
        'What happens if you upgrade your query embedding model without re-embedding stored documents?',
        [
          'Similarity scores become automatically more accurate',
          'Queries and documents lie in incompatible vector spaces, breaking retrieval quality',
          'Cosine similarity silently falls back to keyword search',
          'Nothing changes if vector dimensions match',
        ],
        1,
        'Different embedding models map text to completely different coordinate spaces, even when they share the same dimensionality.',
      ],
      mins: 40,
    }),
    aiConcept({
      key: 'ai-c-embedding-usecases',
      title: 'Embedding Use Cases',
      explain:
        'Beyond RAG, dense embeddings power semantic search, zero-shot/few-shot data classification, personalized recommendation systems, clustering, duplicate detection, and anomaly detection by measuring distance in meaning space.',
      why: 'Recognizing non-RAG embedding applications lets you solve search, ranking, and routing tasks cheaply without invoking an LLM.',
      prereqs: ['Embeddings'],
      learn: [
        'Semantic search vs keyword (BM25) matching',
        'Data classification using class-centroid similarity or linear probes',
        'Recommendation systems via nearest-neighbor item/user vectors',
        'Anomaly detection using distance thresholds from normal clusters',
      ],
      examples: [
        'Flag support tickets whose embedding cosine distance from all known category centroids exceeds 0.65 as novel anomalies.',
      ],
      task: [
        'Implement a simple semantic classifier that routes 10 incoming messages to 3 buckets (billing, bug, feature) using cosine similarity alone—no chat LLM call.',
      ],
      mistakes: [
        'Calling an expensive chat LLM for tasks solved faster and deterministically by embedding similarity',
        'Skipping hybrid keyword + semantic search for exact IDs, SKUs, or error codes',
      ],
      outcome:
        'Design semantic search, classification, recommendation, and anomaly detection pipelines using embeddings.',
      checklist: [
        'Explain all 4 core use cases: semantic search, classification, recommendations, anomaly detection',
        'Know when hybrid BM25 + embeddings beats pure dense vectors',
      ],
      quiz: [
        'Which problem is best handled by combining keyword (BM25) search with dense embeddings?',
        [
          'Exact invoice numbers like INV-98412 alongside natural-language questions',
          'Generating images from text',
          'Sorting integers in ascending order',
          'Compressing PNG files',
        ],
        0,
        'Dense embeddings excel at semantic paraphrases while BM25 catches exact codes, names, and rare identifiers.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'ai-c-vectordb-landscape',
      title: 'Popular Vector Databases Comparison & Vector Search Setup',
      explain:
        'Vector stores index high-dimensional embeddings for fast Approximate Nearest Neighbor (ANN) search plus metadata filtering. Options span embedded libraries (FAISS, LanceDB, Chroma), managed services (Pinecone, Qdrant, Weaviate), and existing DB extensions (Supabase pgvector, MongoDB Atlas Vector Search).',
      why: 'Picking the right vector store avoids operating an unnecessary extra database when pgvector or Atlas already meets your scale.',
      prereqs: ['Vector Databases', 'Embedding APIs, Open-Source Embeddings & Sentence Transformers'],
      learn: [
        'Embedded vs dedicated vs integrated: Chroma, FAISS, LanceDB, Pinecone, Weaviate, Qdrant, Supabase (pgvector), MongoDB Atlas',
        'Indexing embeddings with HNSW / IVF tradeoffs (recall vs latency vs RAM)',
        'Metadata filtering & tenant isolation (namespace/userId filters)',
        'Performing similarity search and inspecting top-k scores',
      ],
      examples: [
        'PostgreSQL pgvector query: SELECT title FROM docs WHERE tenant_id = $1 ORDER BY embedding <=> $2 LIMIT 5;',
      ],
      task: [
        'Index a small sample corpus with metadata (source, category, date) into a vector store or pgvector table and run filtered top-k similarity queries.',
      ],
      mistakes: [
        'Standing up a separate distributed vector cluster for fewer than 100k vectors when pgvector suffices',
        'Forgetting tenant/user metadata filters and leaking another user’s documents',
      ],
      outcome:
        'Compare major vector databases objectively, index embeddings with metadata, and run tenant-safe similarity searches.',
      checklist: [
        'Differentiate FAISS/LanceDB/Chroma vs Pinecone/Qdrant/Weaviate vs pgvector/MongoDB Atlas',
        'Apply metadata filters for tenant isolation',
        'Explain HNSW recall vs memory tradeoffs',
      ],
      quiz: [
        'When is Supabase/PostgreSQL with pgvector usually preferable to adding a separate dedicated vector database?',
        [
          'When you want transactional joins, row-level security, and simpler ops at small-to-medium vector scale',
          'Only when storing video files',
          'When you refuse to use SQL anywhere',
          'Never—pgvector cannot index embeddings',
        ],
        0,
        'pgvector keeps embeddings transactional with relational metadata and avoids operating and syncing a second database.',
      ],
      mins: 45,
    }),
    aiConcept({
      key: 'ai-c-rag-vs-finetuning',
      title: 'RAG vs Fine-Tuning & End-to-End Implementation Pipeline',
      explain:
        'RAG injects external, fresh, citable knowledge at query time (Chunking -> Embedding -> Vector DB -> Retrieval -> Generation), while fine-tuning updates model weights to internalize style, format, or specialized task behavior. Many teams implement RAG first using direct SDKs before adding frameworks like LangChain or LlamaIndex.',
      why: 'Choosing RAG vs fine-tuning wrongly wastes weeks fine-tuning stale facts or stuffing bloated style rules into every prompt.',
      prereqs: ['RAG', 'Popular Vector Databases Comparison & Vector Search Setup'],
      learn: [
        'RAG use cases vs Fine-tuning use cases (knowledge freshness, citations, style, cost)',
        '5-step RAG pipeline: Chunking, Embedding, Vector DB indexing, Retrieval, Grounded Generation',
        'Direct SDK RAG vs framework abstractions (LangChain / LlamaIndex)',
        'Handling retrieval failures gracefully ("I do not have enough context")',
      ],
      examples: [
        'Need inline citations to changing PDFs -> RAG. Need concise domain-specific JSON tone from a smaller model -> Fine-tuning (or both).',
      ],
      task: [
        'Write a minimal 60-line direct-SDK RAG script with chunking (with overlap), embedding, cosine retrieval, citation prompt, and grounded answer output.',
      ],
      mistakes: [
        'Fine-tuning a model to memorize private documents that change weekly',
        'Reaching for heavy framework abstractions before understanding the raw 5-step RAG loop',
      ],
      outcome:
        'Decide accurately between RAG, fine-tuning, or hybrid approaches and build the complete 5-step RAG loop with direct SDKs.',
      checklist: [
        'Justify RAG vs fine-tuning for any concrete requirement',
        'Implement chunking, embedding, indexing, retrieval, and grounded generation directly',
        'Require citations and safe fallback when context is missing',
      ],
      quiz: [
        'Which problem is the strongest fit for RAG rather than fine-tuning?',
        [
          'Answering questions from legal contracts updated daily with mandatory paragraph citations',
          'Making a model respond exclusively in haiku format',
          'Distilling a 70B model into a 3B model for lower latency',
          'Reducing token length of a fixed system prompt',
        ],
        0,
        'RAG provides live, auditable, tenant-scoped facts with source citations without retraining weights on every edit.',
      ],
      mins: 45,
    }),
  ],

  'ai-s10-agents': [
    aiConcept({
      key: 'ai-c-agent-manual-functions',
      title: 'Manual Agent Loops & Function/Tool Calling Implementation',
      explain:
        'Understanding agents under the hood means writing the explicit while-loop yourself: send messages + JSON tool schemas to the model, execute any requested function safely on your server, append the tool result, and repeat until final answer or step limit.',
      why: 'Framework abstractions hide failure modes; building the loop manually makes debugging retries, timeouts, and approvals effortless.',
      prereqs: ['AI Agent', 'Tool use in Agents'],
      learn: [
        'OpenAI/provider function & tool calling JSON schema definitions',
        'Manual agent loop: call -> inspect tool_calls -> validate args -> execute -> append tool message',
        'Hard guardrails: max steps, per-tool timeout, schema validation & error recovery',
        'When to prefer manual SDK loops vs OpenAI Assistants API / LangGraph',
      ],
      examples: [
        'for (let step = 0; step < MAX_STEPS; step++) { const res = await callLLM(msgs, tools); if (!res.toolCalls) return res.text; ... }',
      ],
      task: [
        'Implement a manual 2-tool agent loop (e.g., calculator + weather/lookup stub) with strict argument validation, max 5 iterations, and readable step logs.',
      ],
      mistakes: [
        'Running an unbounded while(true) loop with no max-iteration cap or cost budget',
        'Executing model-supplied tool arguments without schema validation or permission checks',
      ],
      outcome:
        'Implement a safe, bounded function-calling agent loop from scratch using plain SDK calls.',
      checklist: [
        'Define strict JSON schemas for tools',
        'Validate tool arguments before execution',
        'Enforce max steps, error handling, and clean termination',
      ],
      quiz: [
        'Who actually executes a function requested by an LLM during tool calling?',
        [
          'The LLM server runs your local database code automatically',
          'Your application code validates the arguments, runs the function, and returns the result message',
          'The user’s browser executes it inside CSS',
          'The tokenizer evaluates it during prefill',
        ],
        1,
        'The LLM only emits structured tool-call intents; your backend validates permissions, executes the tool, and feeds output back.',
      ],
      mins: 45,
    }),
  ],

  'ai-s11-agent-frameworks': [
    aiConcept({
      key: 'ai-c-llamaindex',
      title: 'LlamaIndex (RAG, Data Connectors & Agents)',
      explain:
        'LlamaIndex is a data-focused AI framework specializing in ingesting heterogeneous documents (PDFs, SQL, Notion, APIs), building structured/hierarchical indexes, query routing, and agentic RAG workflows.',
      why: 'It speeds up complex multi-document retrieval pipelines, hybrid indexes, and LlamaIndex multimodal/agent apps.',
      prereqs: ['RAG', 'Popular Vector Databases Comparison & Vector Search Setup'],
      learn: [
        'Data connectors (Readers) & Node parsing/chunking',
        'VectorStoreIndex, query engines & response synthesizers',
        'Rerankers, metadata filters & router query engines',
        'Comparison: when to choose LlamaIndex vs LangChain vs direct SDKs',
      ],
      examples: [
        'index = VectorStoreIndex.from_documents(docs); engine = index.as_query_engine(similarity_top_k=5)',
      ],
      task: [
        'Compare how you index and query a folder of markdown docs using LlamaIndex versus a plain direct SDK script and note where the abstraction helps or hides control.',
      ],
      mistakes: [
        'Accepting default chunk sizes without testing retrieval recall on real queries',
        'Mixing LangChain and LlamaIndex abstractions unnecessarily in one small project',
      ],
      outcome:
        'Build data-indexed RAG workflows with LlamaIndex and judge cleanly when to use it versus raw SDKs or LangGraph.',
      checklist: [
        'Ingest documents into nodes and build a query engine',
        'Inspect retrieved source nodes and scores before tuning prompts',
        'Articulate LlamaIndex vs LangChain vs direct SDK tradeoffs',
      ],
      quiz: [
        'What is LlamaIndex best known for compared to general orchestration libraries?',
        [
          'Replacing CSS stylesheets',
          'Connecting, indexing, chunking, and retrieving private data sources for RAG and data agents',
          'Compiling CUDA kernels',
          'Hosting mobile app stores',
        ],
        1,
        'LlamaIndex focuses heavily on data ingestion, indexing, hybrid retrieval, and query routing over private documents.',
      ],
      mins: 45,
    }),
    aiConcept({
      key: 'ai-c-openai-assistants',
      title: 'OpenAI Assistants API & Managed Agents',
      explain:
        'Managed agent APIs (such as OpenAI Assistants API / Responses API) handle conversation threads, hosted file search (managed RAG), code interpreter sandboxes, and tool-run orchestration on the provider side.',
      why: 'Understanding managed RAG/agent APIs lets you ship fast prototypes while weighing vendor lock-in and observability tradeoffs against custom pipelines.',
      prereqs: ['RAG', 'Tool use in Agents'],
      learn: [
        'Core objects: Assistant/Agent, Threads, Messages, Runs & Tool Outputs',
        'Built-in File Search as a managed RAG alternative',
        'Code Interpreter & custom function calling inside runs',
        'Tradeoffs vs custom RAG/agents: speed vs control, pricing, latency & lock-in',
      ],
      examples: [
        'Quick internal doc assistant: upload PDFs to managed vector store -> enable file search -> run threaded Q&A without provisioning a vector DB.',
      ],
      task: [
        'Design a decision matrix comparing Managed Assistants/File Search vs Custom pgvector RAG across build time, transparency, cost, data residency, and portability.',
      ],
      mistakes: [
        'Assuming managed RAG eliminates the need to evaluate retrieval citations and accuracy',
        'Building mission-critical multi-provider workflows tightly coupled to proprietary thread state',
      ],
      outcome:
        'Use managed agent/file-search APIs appropriately and clearly weigh their convenience against custom-built RAG pipelines.',
      checklist: [
        'Explain threads, runs, and hosted file search as a RAG alternative',
        'Identify when custom RAG is worth the extra engineering effort',
      ],
      quiz: [
        'When is a managed Assistants/File Search API a stronger starting choice than building a custom RAG stack?',
        [
          'When you need zero-ops fast prototyping and accept provider-managed retrieval/state tradeoffs',
          'When you require strict air-gapped on-prem execution',
          'When you need custom HNSW kernel tuning across 500M vectors',
          'When you need zero vendor lock-in from day one',
        ],
        0,
        'Managed APIs trade fine-grained retrieval control and portability for rapid setup without operating your own vector DB.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'ai-c-transformers-js',
      title: 'Transformers.js (In-Browser & Edge Open Models)',
      explain:
        'Transformers.js runs quantized Hugging Face models (embeddings, speech recognition, classification, small LLMs) directly in the browser or Node.js via ONNX Runtime and WebGPU/WASM—with zero backend GPU cost and full local privacy.',
      why: 'Client-side AI unlocks instant offline features, zero API bills, and sensitive-data processing that never leaves the user’s device.',
      prereqs: ['Hugging Face', 'JavaScript/TypeScript basics'],
      learn: [
        'ONNX export, WebAssembly (WASM) & WebGPU acceleration',
        'pipeline() API for embeddings, sentiment, Whisper STT, and summarization',
        'Model download size, browser caching & Web Worker execution (non-blocking UI)',
        'When edge/browser inference beats cloud APIs',
      ],
      examples: [
        'const embedder = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");',
      ],
      task: [
        'Plan a Web Worker flow that loads a quantized browser model with download progress state so the main UI thread stays completely responsive.',
      ],
      mistakes: [
        'Running heavy WASM inference on the main UI thread and freezing scrolling/clicks',
        'Shipping a 2 GB model to mobile users without warning or caching strategy',
      ],
      outcome:
        'Decide when to run open models client-side with Transformers.js and structure non-blocking Web Worker loading with caching.',
      checklist: [
        'Explain how ONNX + WASM/WebGPU enables browser inference',
        'Run model loading and inference inside a Web Worker',
        'Account for download sizes and mobile memory caps',
      ],
      quiz: [
        'Why should Transformers.js inference typically run inside a Web Worker in web apps?',
        [
          'Web Workers increase internet download speeds',
          'To prevent heavy tensor computation from blocking the main UI thread and freezing interactions',
          'Browsers block JavaScript outside workers',
          'It eliminates model download size',
        ],
        1,
        'Offloading model initialization and compute to a Web Worker keeps animations, inputs, and scrolling smooth.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'ai-c-ai-code-editors',
      title: 'AI Code Editors & Code Completion Tools',
      explain:
        'AI code editors and inline completion tools accelerate daily engineering through repo-aware autocomplete, targeted refactors, test generation, and diff-based reviews—when paired with disciplined context curation and code review.',
      why: 'Using AI coding tools deliberately doubles shipping speed while preventing subtle bugs, security holes, and messy abstractions.',
      prereqs: ['Git & standard code review habits'],
      learn: [
        'Inline code completion vs multi-file agentic editing workflows',
        'Supplying minimal high-signal context (types, failing tests, specs)',
        'Reviewing diffs, checking types/linters & running tests after every AI edit',
        'Security hygiene: secrets, auth checks & avoiding hallucinated dependencies',
      ],
      examples: [
        'Provide exact interface + failing test case -> accept minimal diff -> run tsc + tests before committing.',
      ],
      task: [
        'Establish a personal 5-point PR checklist you run after every AI-assisted coding session (types, edge cases, security, unused code, tests).',
      ],
      mistakes: [
        'Accepting large multi-file diffs blindly without running type checks or reading security-sensitive lines',
        'Installing unverified packages suggested by autocomplete (dependency confusion/hallucination)',
      ],
      outcome:
        'Use AI code editors and completion tools effectively with tight context hygiene and strict verification habits.',
      checklist: [
        'Scope prompts to minimal context and explicit acceptance criteria',
        'Verify every AI-generated change with types, lint, and tests',
        'Inspect new dependencies and auth/security changes manually',
      ],
      quiz: [
        'What is the highest-leverage habit when working with AI code editors on production repos?',
        [
          'Disabling TypeScript strict mode so edits compile faster',
          'Giving concise context + concrete checks and verifying every diff with types, tests, and review',
          'Letting the tool overwrite entire files for 1-line bugs',
          'Committing directly to main without reading the diff',
        ],
        1,
        'Small, well-scoped edits backed by automated verification catch hallucinations and keep architecture clean.',
      ],
      mins: 25,
    }),
  ],

  'ai-s12-multimodal-genai': [
    aiConcept({
      key: 'ai-c-vision-api',
      title: 'Image Understanding & Vision APIs',
      explain:
        'Vision-capable LLMs (e.g., OpenAI Vision API, Gemini, Claude) accept interleaved images and text to extract OCR text, analyze charts/diagrams, inspect UI screenshots, and output structured JSON observations.',
      why: 'Many real-world workflows—receipts, dashboards, medical/field photos, design QA—start as images rather than clean text.',
      prereqs: ['Multimodal AI', 'OpenAI Platform, Chat Completions API & Playground'],
      learn: [
        'Sending images via HTTPS URL vs base64 encoding',
        'Image detail/resolution vs token cost tradeoffs',
        'Practical tasks: OCR, receipt parsing, chart Q&A, screenshot debugging',
        'Structured JSON extraction & confidence/uncertainty checks',
      ],
      examples: [
        'Extract { vendor, date, total, lineItems } from a receipt photo with explicit fallback null for blurry fields.',
      ],
      task: [
        'Design a screenshot-to-JSON extraction prompt with image-resolution settings, schema validation, and explicit handling for unreadable text.',
      ],
      mistakes: [
        'Uploading uncompressed 10 MB photos when resized 1024px images give identical OCR accuracy at lower latency/cost',
        'Skipping validation on numeric totals extracted from receipts/charts',
      ],
      outcome:
        'Integrate Vision APIs cleanly for OCR, chart/UI analysis, and structured data extraction while controlling image token cost.',
      checklist: [
        'Pass images cleanly with appropriate resolution/detail settings',
        'Validate extracted structured outputs against schema and checksums',
        'Handle unreadable or ambiguous regions explicitly',
      ],
      quiz: [
        'Why should you resize oversized images before sending them to a Vision API for simple UI/document inspection?',
        [
          'Vision APIs only accept 16x16 thumbnails',
          'Smaller readable images reduce upload latency, memory, and image-token billing without hurting accuracy',
          'Large images automatically disable JSON mode',
          'Resizing increases hallucination rates',
        ],
        1,
        'Vision token cost and latency scale with image tiles/resolution; match resolution to the smallest detail you actually need to read.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'ai-c-image-gen-dalle',
      title: 'Image Generation APIs (DALL-E & Generative Visual Pipelines)',
      explain:
        'Image generation APIs (DALL-E, Imagen, FLUX, Stable Diffusion) synthesize visuals, edits, and variations from structured text prompts—supporting aspect ratios, style consistency, content moderation, and safe asset storage.',
      why: 'Product features like marketing previews, avatars, diagrams, and design mockups increasingly rely on programmatic image generation.',
      prereqs: ['Diffusion Models', 'Multimodal AI'],
      learn: [
        'Text-to-image, inpainting/editing & variation workflows',
        'Prompt engineering for subject, composition, lighting, style & negative constraints',
        'Latency, pricing per image, aspect ratios & expiring URLs -> persistent object storage',
        'Content safety policies, watermarking & brand consistency',
      ],
      examples: [
        'Generate product banner via API -> download immediately -> store in S3/CDN -> serve permanent signed or public asset URL.',
      ],
      task: [
        'Create a reusable visual prompt template that keeps 3 generated app illustrations consistent in palette, framing, and lighting.',
      ],
      mistakes: [
        'Storing temporary signed provider image URLs in your database (they expire and break)',
        'Expecting pixel-exact legible typography without testing or compositing real text overlays',
      ],
      outcome:
        'Ship reliable image-generation features with structured prompts, permanent asset storage, and safety checks.',
      checklist: [
        'Persist generated images to your own storage/CDN instead of temporary API URLs',
        'Enforce aspect ratio and brand style parameters consistently',
        'Moderation-check user prompts before calling image generation APIs',
      ],
      quiz: [
        'Why should you copy images returned by hosted generation APIs into your own object storage?',
        [
          'Provider URLs are typically temporary and expire after a short window',
          'Browsers cannot render HTTPS images from AI providers',
          'It lowers the model’s training loss',
          'Images only work after conversion to CSV',
        ],
        0,
        'Most image-gen APIs return short-lived signed URLs; persist the bytes to your own storage bucket or CDN.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'ai-c-audio-whisper-tts',
      title: 'Audio Processing: Speech-to-Text (Whisper) & Text-to-Speech (TTS)',
      explain:
        'Modern voice pipelines pair Speech-to-Text models like Whisper (transcription, timestamps, translation) with neural Text-to-Speech (streaming low-latency audio synthesis) and Voice Activity Detection (VAD) for natural turn-taking.',
      why: 'Voice notes, meeting summarizers, accessibility readers, and real-time voice tutors are core multimodal AI applications.',
      prereqs: ['Multimodal AI'],
      learn: [
        'Whisper API / open Whisper: chunking long audio, language hints, prompt glossaries & timestamps',
        'Text-to-Speech (TTS): voice selection, speed, streaming audio chunks & caching',
        'Audio formats (mp3/wav/webm/opus) & file-size limits',
        'Latency budget for interactive voice loops (STT + LLM + TTS)',
      ],
      examples: [
        'Meeting recorder: split >25 MB audio on silence -> transcribe via Whisper with domain glossary -> summarize action items with LLM.',
      ],
      task: [
        'Sketch a voice-note pipeline specifying audio capture format, max chunk size, transcription glossary prompt, and cached TTS playback.',
      ],
      mistakes: [
        'Waiting for the entire LLM response before starting TTS synthesis in live voice apps (kills responsiveness)',
        'Ignoring domain vocabulary hints so acronyms and proper nouns transcribe inaccurately',
      ],
      outcome:
        'Design end-to-end Whisper transcription and streaming TTS audio pipelines with realistic latency and chunking limits.',
      checklist: [
        'Chunk long recordings cleanly before STT upload',
        'Supply domain vocabulary hints to boost transcription accuracy',
        'Stream TTS audio sentence-by-sentence in interactive voice UX',
      ],
      quiz: [
        'What cuts perceived response latency most in a conversational STT -> LLM -> TTS voice app?',
        [
          'Using a slower bitrate video codec',
          'Streaming LLM tokens sentence-by-sentence directly into streaming TTS playback',
          'Waiting for the full transcript of a 1-hour meeting first',
          'Converting audio to uncompressed BMP',
        ],
        1,
        'Pipelining sentence chunks from streaming LLM output into streaming TTS lets the user hear the answer immediately.',
      ],
      mins: 40,
    }),
    aiConcept({
      key: 'ai-c-video-multimodal-frameworks',
      title: 'Video Understanding & Multimodal Apps (LangChain / LlamaIndex)',
      explain:
        'Video understanding combines sampled keyframes (vision), audio transcription (Whisper), and temporal timestamps so LLMs can answer questions across videos—often orchestrated with multimodal LangChain or LlamaIndex pipelines.',
      why: 'Videos carry information across both visual frames and spoken audio that text-only indexing completely misses.',
      prereqs: ['Image Understanding & Vision APIs', 'Audio Processing: Speech-to-Text (Whisper) & Text-to-Speech (TTS)'],
      learn: [
        'Keyframe/scene-change extraction + aligned audio transcript chunks',
        'Multimodal indexing: storing text captions + frame embeddings with timestamps',
        'Building multimodal chains/agents in LangChain & LlamaIndex',
        'Cost control: fps sampling rates & frame deduplication',
      ],
      examples: [
        'Tutorial video Q&A: sample 1 frame every 5s or on scene change + pair with Whisper transcript -> jump user directly to timestamp 04:12.',
      ],
      task: [
        'Outline a video-RAG pipeline detailing frame sampling rate, audio transcript alignment, metadata timestamps, and grounded citation output.',
      ],
      mistakes: [
        'Sending every 30fps frame directly to a Vision API and blowing up token cost 150x',
        'Indexing frames without timestamps so users cannot verify the cited moment in the video',
      ],
      outcome:
        'Architect cost-effective video understanding and multimodal retrieval workflows using keyframes, transcripts, and framework connectors.',
      checklist: [
        'Align sampled keyframes and transcript segments by timestamp',
        'Use low adaptive frame rates to control vision token cost',
        'Cite exact timestamps in final multimodal answers',
      ],
      quiz: [
        'Why is adaptive keyframe sampling critical for video understanding pipelines?',
        [
          'Video players only support 1 fps',
          'Most consecutive frames at 30 fps are nearly identical, so sampling saves huge token cost and latency',
          'Whisper fails if video is longer than 10 seconds',
          'Embeddings cannot store numbers',
        ],
        1,
        'Scene-change or interval sampling captures visual changes at a tiny fraction of raw 30fps vision token cost.',
      ],
      mins: 40,
    }),
  ],

  'ai-s13-eval-security': [
    aiConcept({
      key: 'ai-c-bias-fairness',
      title: 'Bias, Fairness & Privacy in AI Systems',
      explain:
        'AI systems inherit social, sampling, and representation biases from training and retrieval data, and can leak private PII if sensitive inputs are logged, memorized, or shared blindly with external APIs.',
      why: 'Responsible AI engineering protects users from unfair outcomes, regulatory risk, and accidental data exposure.',
      prereqs: ['AI Security', 'Evaluation of LLMs and Agents'],
      learn: [
        'Sources of bias: training data skew, prompt framing, retrieval imbalance',
        'Fairness slice evaluation across user demographics, languages & edge groups',
        'Privacy hygiene: PII redaction, data minimization, opt-out of training logs & retention limits',
        'Transparent labeling & human appeal/override UX for high-stakes decisions',
      ],
      examples: [
        'Before shipping a resume helper or scoring tool, run identical mock profiles swapping names/regions and check score parity.',
      ],
      task: [
        'Create a 10-case privacy & fairness audit checklist for one of your AI features covering PII redaction, retention policy, and counterfactual fairness checks.',
      ],
      mistakes: [
        'Checking only overall average accuracy while ignoring severe failure rates on minority slices',
        'Sending raw customer emails, SSNs, or API tokens into third-party prompt logs',
      ],
      outcome:
        'Audit AI features for representation bias, slice disparities, and PII exposure before deployment.',
      checklist: [
        'Redact or minimize sensitive PII before model calls',
        'Evaluate metrics across relevant edge slices, not just global averages',
        'Provide clear human-in-the-loop review for sensitive outcomes',
      ],
      quiz: [
        'Why is global average accuracy insufficient for checking fairness in an AI feature?',
        [
          'Averages cannot be calculated on text',
          'High accuracy on the majority group can mask severe errors or bias on smaller user subgroups',
          'Subgroup metrics always equal the average',
          'Fairness only matters during model pre-training',
        ],
        1,
        'Evaluating performance per subgroup (slice testing) surfaces disparities that a single aggregate score hides.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'ai-c-moderation-guardrails',
      title: 'Moderation API, End-User IDs & Input/Output Guardrails',
      explain:
        'Defense-in-depth combines pre-flight Moderation API screening, passing hashed end-user IDs for abuse tracing, robust system prompts, and strict input/output constraints (schemas, allowlists, regex/PII filters).',
      why: 'Prompting alone cannot reliably block abusive inputs or unsafe outputs in public-facing products.',
      prereqs: ['Prompt Injection', 'AI Security'],
      learn: [
        'Moderation APIs (e.g., OpenAI Moderation) on both user input & model output',
        'Passing opaque/hashed end-user IDs for rate-limiting & abuse investigation',
        'Constraining inputs (length caps, file types, sanitized metadata) and outputs (enums, JSON schemas)',
        'Fail-closed handling & graceful user-facing refusal copy',
      ],
      examples: [
        'Hash userId with SHA-256 -> pass as safety_identifier/user field -> run Moderation API -> enforce strict Zod schema on response.',
      ],
      task: [
        'Add a conceptual 3-layer guardrail middleware diagram for a chat endpoint: input validation/moderation -> scoped prompt -> output schema/PII check.',
      ],
      mistakes: [
        'Passing raw email addresses or PII as end-user tracking IDs instead of opaque hashes',
        'Relying only on "please behave" text in the system prompt with zero programmatic validation',
      ],
      outcome:
        'Implement layered Moderation API checks, privacy-safe end-user ID tracking, and strict input/output guardrails.',
      checklist: [
        'Screen untrusted inputs/outputs with a moderation check when user-facing',
        'Pass opaque hashed end-user IDs for abuse prevention',
        'Validate outputs programmatically before rendering or triggering actions',
      ],
      quiz: [
        'Why should you send a hashed/opaque ID instead of a user’s raw email in the API user-tracking field?',
        [
          'Providers forbid alphanumeric characters',
          'It enables abuse tracing and rate-limiting without unnecessarily exposing personal email data',
          'Hashes speed up token generation',
          'Raw emails disable moderation checks',
        ],
        1,
        'Opaque identifiers let providers detect abusive accounts while respecting data-minimization and privacy best practices.',
      ],
      mins: 35,
    }),
    aiConcept({
      key: 'ai-c-adversarial-redteam',
      title: 'Adversarial Testing (Red-Teaming) & Safety Best Practices',
      explain:
        'Adversarial testing systematically tries to break your AI app—via jailbreaks, indirect prompt injection, role-play bypasses, and out-of-scope inputs—combined with knowing your customers/use cases and tightening permissions.',
      why: 'Discovering exploit paths before launch is vastly cheaper and safer than reacting after a public incident.',
      prereqs: ['Prompt Injection', 'Moderation API, End-User IDs & Input/Output Guardrails'],
      learn: [
        'Red-teaming categories: jailbreaks, system-prompt leaks, indirect injection, hallucinated actions',
        'Knowing your customers & constraining scope to approved use cases',
        'Building a repeatable adversarial regression suite inside CI/evals',
        'Principle of least privilege on agent tools + human approval for irreversible actions',
      ],
      examples: [
        'Add 20 malicious prompts (base64 encoded commands, fake HTML instructions, "ignore previous rules") into your automated eval suite.',
      ],
      task: [
        'Write 10 adversarial test prompts tailored to one AI feature, run them manually, record pass/fail, and harden the prompt/guardrail layer for every failure.',
      ],
      mistakes: [
        'Testing only happy-path prompts written by the developer',
        'Giving an autonomous LLM unrestricted write/delete/email tools before red-teaming',
      ],
      outcome:
        'Conduct structured red-teaming against your AI apps and turn discovered failures into permanent safety regression tests.',
      checklist: [
        'Test direct jailbreaks, indirect injection, and off-topic abuse',
        'Restrict tool permissions strictly to the intended use case',
        'Track adversarial tests in an automated regression suite',
      ],
      quiz: [
        'What should you do whenever a red-team test successfully bypasses a guardrail?',
        [
          'Delete the prompt so nobody sees it',
          'Fix the underlying permission/guardrail layer and add the failing prompt to your regression suite',
          'Increase temperature to 1.8',
          'Hide the error message in CSS',
        ],
        1,
        'Every discovered attack becomes a permanent eval case to ensure future prompt or model updates do not reopen the vulnerability.',
      ],
      mins: 40,
    }),
  ],

  'ai-s15-tools-libraries': [
    aiConcept({
      key: 'ai-c-hf-hub-inference',
      title: 'Hugging Face Hub, Tasks & Inference SDK',
      explain:
        'Hugging Face Hub organizes open-weight models, datasets, and demos by task (text-generation, embeddings, ASR, vision, classification), while the Inference SDK lets you call hosted open models over HTTPS before self-hosting.',
      why: 'Knowing how to browse Hub licenses/benchmarks and test models via the Inference SDK speeds up open-source model selection dramatically.',
      prereqs: ['Hugging Face'],
      learn: [
        'Finding open models by Hugging Face Tasks, downloads, benchmarks & model cards',
        'Checking licenses (Apache 2.0, MIT, gated commercial restrictions)',
        'Testing models instantly via Inference SDK / Serverless endpoints',
        'Reading quantization tags (GGUF, AWQ, GPTQ, FP8) and VRAM requirements',
      ],
      examples: [
        'Filter Hub by task=feature-extraction + license=apache-2.0 -> inspect MTEB score -> test via InferenceClient before deploying.',
      ],
      task: [
        'Shortlist 2 open-weight models for a real task on Hugging Face Hub, documenting license, parameter count, quantization format, and estimated GPU VRAM.',
      ],
      mistakes: [
        'Deploying an open-weight model commercially without checking its license terms',
        'Ignoring model card context length, chat template, or intended-use limitations',
      ],
      outcome:
        'Navigate Hugging Face Hub tasks, evaluate model cards and licenses, and call open models cleanly via the Inference SDK.',
      checklist: [
        'Filter Hub accurately by task, license, and size',
        'Read model cards for VRAM, chat templates, and eval caveats',
        'Test candidate models rapidly with the Inference SDK',
      ],
      quiz: [
        'What should you always check on a Hugging Face model card before shipping it in a commercial app?',
        [
          'Only the author’s avatar color',
          'License restrictions, memory requirements, intended use, and prompt/chat template',
          'Whether the README uses emojis',
          'Download count alone with no testing',
        ],
        1,
        'Commercial usability, hardware needs, safety notes, and required chat formatting are all documented on the model card.',
      ],
      mins: 30,
    }),
  ],
};
