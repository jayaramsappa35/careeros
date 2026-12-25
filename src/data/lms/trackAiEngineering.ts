import type { LmsTrack } from '../../types/lms.ts';

export const TRACK_AI_ENGINEERING: LmsTrack = {
  slug: 'ai-engineering',
  title: 'AI Engineering',
  shortTitle: 'AI Eng',
  description:
    'Mathematical foundations, Python ML systems, deep learning, NLP, LLM engineering, hybrid RAG, bounded AI agents, and production MLOps deployment.',
  levelLabel: 'Beginner to Production AI Engineer',
  sortOrder: 1,
  stages: [
    {
      slug: 'ai-stage-1-math',
      stageNumber: 1,
      levelLabel: 'Foundation',
      title: 'Mathematical & Probabilistic Foundations',
      summary: 'Build geometric intuition for vectors, gradients, likelihoods, and optimization used across neural networks and embeddings.',
      modules: [
        {
          slug: 'ai-mod-linalg',
          code: 'AI-1.1',
          title: 'Linear Algebra & Calculus for ML',
          summary: 'Vectors, cosine similarity, SVD, chain rule, and AdamW optimization.',
          topics: [
            {
              slug: 'ai-top-linalg-vectors',
              trackSlug: 'ai-engineering',
              stageSlug: 'ai-stage-1-math',
              moduleSlug: 'ai-mod-linalg',
              code: 'AI-1.1.1',
              title: 'Vectors, Matrices, Cosine Similarity & SVD',
              description: 'Understand embeddings geometrically, matrix multiplications in layers, and low-rank decompositions behind PCA and LoRA.',
              difficulty: 'Foundation',
              objectives: [
                'Compute dot products, L2 norms, and cosine similarity between embedding vectors.',
                'Explain eigenvalues, SVD, and low-rank matrix approximation A ≈ U_k Σ_k V_k^T.',
                'Connect matrix shape invariants directly to transformer projection layers.',
              ],
              prerequisites: [],
              subtopics: [
                { slug: 'ai-sub-dot-cos', code: '1.1.1a', title: 'Dot Products, Norms & Cosine Similarity', description: 'Directional similarity independent of magnitude.', estimatedMinutes: 40 },
                { slug: 'ai-sub-svd-lora', code: '1.1.1b', title: 'Eigenvalues, SVD & LoRA Rank Intuition', description: 'Parameter reduction via low-rank factorization.', estimatedMinutes: 50 },
              ],
              lessons: [
                { slug: 'ai-les-linalg-1', code: 'L1', title: 'Vector Spaces & Embedding Geometry', summary: 'Why semantic similarity maps to angles in high-dimensional space.', estimatedMinutes: 30 },
                { slug: 'ai-les-linalg-2', code: 'L2', title: 'SVD, PCA & Low-Rank Matrices', summary: 'Decompose any weight matrix to compress variance and fine-tuning cost.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'Every modern AI model operates on tensors. A dense embedding maps text or images into ℝ^d so similar concepts point in similar directions. Cosine similarity normalizes out length bias: cos(a,b) = (a·b) / (||a||·||b||). SVD factorizes any matrix M into orthogonal rotations and singular values Σ, revealing which directions carry energy. LoRA exploits low intrinsic rank by freezing W and training ΔW = B·A where r ≪ min(d_in, d_out).',
              syntaxExamples: [
                {
                  label: 'Vectorized Cosine Similarity (NumPy)',
                  language: 'python',
                  code: `import numpy as np

def cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    denom = np.linalg.norm(a) * np.linalg.norm(b)
    return float(np.dot(a, b) / denom) if denom > 0 else 0.0`,
                },
              ],
              algorithmPseudocode: `FUNCTION rank_k_approx(M, k):
  U, S, Vt = SVD(M)
  RETURN U[:, :k] @ diag(S[:k]) @ Vt[:k, :]`,
              practiceExercises: [
                { key: 'ai-ex-svd-img', title: 'SVD Error Curve', prompt: 'Reconstruct a grayscale matrix at ranks k=4,16,64 and plot Frobenius error.', difficulty: 'Easy', estimatedMinutes: 45, deliverable: 'Notebook + error chart' },
              ],
              codingAssignments: [
                { key: 'ai-asg-cos-batch', title: 'Batch Cosine Retrieval', prompt: 'Write a vectorized top-K cosine search over 10k normalized embeddings without Python loops.', language: 'python', expectedOutcome: 'Sub-20ms query latency with unit tests' },
              ],
              questions: [
                {
                  id: 'ai-q-la-1',
                  prompt: 'For a 4096×4096 linear weight matrix, how many parameters does a rank-16 LoRA adapter (A: 16×4096, B: 4096×16) add?',
                  options: ['131,072 (~0.8% of full)', '4,194,304', '8,388,608', '16,777,216'],
                  correctIndex: 0,
                  explanation: '2 × 4096 × 16 = 131,072 trainable parameters vs 16.7M in the frozen full matrix.',
                },
                {
                  id: 'ai-q-la-2',
                  prompt: 'What does cosine similarity ignore that Euclidean distance includes?',
                  options: ['Direction', 'Vector magnitudes / lengths', 'Dimensionality', 'Sign of entries'],
                  correctIndex: 1,
                  explanation: 'Dividing by ||a||·||b|| projects vectors onto the unit hypersphere before comparing.',
                },
              ],
              assessmentType: 'concept_quiz',
              miniProject: {
                title: 'Zero-Dependency Semantic Search Index',
                description: 'Build an exact normalized cosine retriever in NumPy returning top-K matching notes with benchmark timings.',
                deliverables: ['Python module', 'Benchmark log'],
                estimatedMinutes: 120,
              },
              completionCriteria: ['Complete both lessons', 'Submit batch cosine exercise'],
              masteryCriteria: ['Score >= 70% on assessment', 'Attach notebook/repo evidence'],
              resources: [
                { title: '3Blue1Brown: Linear Algebra', url: 'https://www.3blue1brown.com/topics/linear-algebra', kind: 'Video' },
                { title: 'Mathematics for Machine Learning', url: 'https://mml-book.github.io/', kind: 'Book' },
              ],
              commonMistakes: ['Dividing by zero norm on empty vectors', 'Using matrix elementwise * instead of @ in NumPy'],
              revisionQuestions: ['When does dot product equal cosine similarity?', 'Why are singular values always non-negative?'],
              estimatedMinutes: 150,
            },
            {
              slug: 'ai-top-calc-prob',
              trackSlug: 'ai-engineering',
              stageSlug: 'ai-stage-1-math',
              moduleSlug: 'ai-mod-linalg',
              code: 'AI-1.1.2',
              title: 'Gradients, Cross-Entropy, Bayes & AdamW',
              description: 'Master backpropagation via the chain rule, maximum likelihood loss derivation, and decoupled weight decay.',
              difficulty: 'Intermediate',
              objectives: [
                'Verify analytical gradients numerically using finite differences.',
                'Connect cross-entropy loss directly to Maximum Likelihood Estimation.',
                'Explain why AdamW outperforms Adam with L2 regularization.',
              ],
              prerequisites: ['ai-top-linalg-vectors'],
              subtopics: [
                { slug: 'ai-sub-backprop', code: '1.1.2a', title: 'Chain Rule & Numerical Gradient Check', description: 'Catch sign and shape bugs in custom derivatives.', estimatedMinutes: 45 },
                { slug: 'ai-sub-mle-adamw', code: '1.1.2b', title: 'Bayes Rule, MLE & AdamW Dynamics', description: 'Interpret log-likelihoods and adaptive steps.', estimatedMinutes: 45 },
              ],
              lessons: [
                { slug: 'ai-les-cp-1', code: 'L1', title: 'Partial Derivatives, Jacobians & Backprop', summary: 'Reverse-mode differentiation makes scalar loss cheap to differentiate.', estimatedMinutes: 35 },
                { slug: 'ai-les-cp-2', code: 'L2', title: 'Probability Distributions & Cross-Entropy', summary: 'Why softmax + NLL maximizes correct class probability.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'Training a neural net minimizes a scalar loss L(θ). Reverse-mode autograd multiplies local Jacobians backward from L to every parameter. Cross-entropy H(p,q) = -∑ p_i log q_i equals the negative log-likelihood of the true label under model probabilities. AdamW tracks first (momentum) and second (variance) gradient moments while applying weight decay directly to weights so decay strength is not distorted by adaptive step scaling.',
              syntaxExamples: [
                {
                  label: 'Numerical Gradient Verification',
                  language: 'python',
                  code: `def grad_check(f, x, eps=1e-5):
    return (f(x + eps) - f(x - eps)) / (2 * eps)`,
                },
              ],
              practiceExercises: [
                { key: 'ai-ex-grad-check', title: '2-Layer MLP Gradient Check', prompt: 'Compare hand-derived gradients with central finite differences (tol < 1e-6).', difficulty: 'Medium', estimatedMinutes: 55, deliverable: 'Notebook + max error printout' },
              ],
              codingAssignments: [
                { key: 'ai-asg-opt-plot', title: 'SGD vs AdamW Rosenbrock', prompt: 'Plot convergence trajectories on Rosenbrock valley across 3 optimizers.', language: 'python', expectedOutcome: 'Comparison plot + written observation' },
              ],
              questions: [
                {
                  id: 'ai-q-cp-1',
                  prompt: 'Why is AdamW preferred over classic Adam + L2 penalty?',
                  options: ['It removes learning rates', 'It decouples weight decay from adaptive gradient division', 'It drops momentum', 'It uses no VRAM'],
                  correctIndex: 1,
                  explanation: 'Classic L2 penalty gets divided by sqrt(v_t), shrinking decay unevenly on frequently updated weights.',
                },
              ],
              assessmentType: 'topic_assessment',
              miniProject: null,
              completionCriteria: ['Complete both lessons', 'Verify gradient check < 1e-6'],
              masteryCriteria: ['Score >= 70% on assessment', 'Attach gradient check evidence'],
              resources: [
                { title: 'AdamW Paper (arXiv)', url: 'https://arxiv.org/abs/1711.05101', kind: 'Paper' },
              ],
              commonMistakes: ['Computing log(0) without clipping epsilon', 'Using one-sided finite difference instead of central'],
              revisionQuestions: ['How does KL divergence relate to cross-entropy?', 'When should you clip gradients?'],
              estimatedMinutes: 160,
            },
          ],
        },
      ],
    },
    {
      slug: 'ai-stage-2-ml',
      stageNumber: 2,
      levelLabel: 'Core ML',
      title: 'Practical Machine Learning & Pipelines',
      summary: 'Ship leak-free classical ML baselines, gradient boosted ensembles, calibrated thresholds, and failure analysis.',
      modules: [
        {
          slug: 'ai-mod-ml-core',
          code: 'AI-2.1',
          title: 'Tabular ML, Validation & Calibration',
          summary: 'Master scikit-learn pipelines, LightGBM, PR-AUC, and time-aware cross-validation.',
          topics: [
            {
              slug: 'ai-top-ml-pipelines',
              trackSlug: 'ai-engineering',
              stageSlug: 'ai-stage-2-ml',
              moduleSlug: 'ai-mod-ml-core',
              code: 'AI-2.1.1',
              title: 'Leak-Free Pipelines, Ensembles & Calibration',
              description: 'Compare linear baselines against boosted trees using strict CV splits and business-cost thresholds.',
              difficulty: 'Intermediate',
              objectives: [
                'Build ColumnTransformer + Pipeline workflows preventing fold leakage.',
                'Evaluate skewed binary problems with PR-AUC and calibration curves.',
                'Select TimeSeriesSplit or GroupKFold matching deployment reality.',
              ],
              prerequisites: ['ai-top-calc-prob'],
              subtopics: [
                { slug: 'ai-sub-ml-cv', code: '2.1.1a', title: 'Time-Aware & Group CV Strategy', description: 'Avoid optimistic shuffled metrics.', estimatedMinutes: 40 },
                { slug: 'ai-sub-ml-gbdt', code: '2.1.1b', title: 'Bias-Variance & Gradient Boosted Trees', description: 'Understand residual fitting in LightGBM/XGBoost.', estimatedMinutes: 45 },
              ],
              lessons: [
                { slug: 'ai-les-ml-1', code: 'L1', title: 'Leakage Audit & Pipeline Discipline', summary: 'Fit scalers/imputers strictly inside training folds.', estimatedMinutes: 30 },
                { slug: 'ai-les-ml-2', code: 'L2', title: 'Threshold Tuning & Probability Calibration', summary: 'Match decision cutoffs to asymmetric false-positive costs.', estimatedMinutes: 30 },
              ],
              conceptExplanation:
                'On structured tabular data, regularized linear baselines + GBDTs remain the fastest, most interpretable benchmark before deep models. Always align CV splits with production generation: shuffling chronological data leaks future patterns into training. Calibrate probabilities (Platt/isotonic) before using thresholds for dollar-cost decisions.',
              syntaxExamples: [
                {
                  label: 'Leak-Free scikit-learn Pipeline',
                  language: 'python',
                  code: `from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression

pipe = Pipeline([
    ("imputer", SimpleImputer(strategy="median")),
    ("scaler", StandardScaler()),
    ("clf", LogisticRegression(class_weight="balanced")),
])`,
                },
              ],
              practiceExercises: [
                { key: 'ai-ex-ml-showdown', title: 'Baseline vs LightGBM', prompt: 'Compare Logistic Regression, Random Forest, and LightGBM on an imbalanced dataset using PR-AUC.', difficulty: 'Medium', estimatedMinutes: 75, deliverable: 'Notebook + metric table' },
              ],
              codingAssignments: [
                { key: 'ai-asg-ml-cli', title: 'Reproducible Training CLI', prompt: 'Package CV evaluation, threshold cost curve, and model card markdown.', language: 'python', expectedOutcome: 'CLI script + model card' },
              ],
              questions: [
                {
                  id: 'ai-q-ml-1',
                  prompt: 'Why is raw accuracy misleading on a 99% negative / 1% positive classification task?',
                  options: ['It fails to compile', 'Predicting all negatives scores 99% with 0% recall', 'It needs GPUs', 'It outputs negative values'],
                  correctIndex: 1,
                  explanation: 'PR-AUC and cost-weighted F1 reveal true minority-class performance.',
                },
              ],
              assessmentType: 'practical_assignment',
              miniProject: {
                title: 'Production Tabular Risk Classifier',
                description: 'Deliver a calibrated binary classifier with CV splits, feature slice error analysis, and model card.',
                deliverables: ['GitHub repo', 'Calibration chart', 'Model card'],
                estimatedMinutes: 180,
              },
              completionCriteria: ['Complete both lessons', 'Submit Baseline vs LightGBM table'],
              masteryCriteria: ['Score >= 70% on quiz', 'Upload pipeline repo evidence'],
              resources: [{ title: 'scikit-learn User Guide', url: 'https://scikit-learn.org/stable/user_guide.html', kind: 'Docs' }],
              commonMistakes: ['Calling fit_transform on the full dataset before train/test split', 'Reporting default 0.5 threshold accuracy on skewed classes'],
              revisionQuestions: ['When do you choose GroupKFold over StratifiedKFold?', 'Why does L1 regularization produce sparse weights?'],
              estimatedMinutes: 180,
            },
          ],
        },
      ],
    },
    {
      slug: 'ai-stage-3-dl-nlp',
      stageNumber: 3,
      levelLabel: 'Deep Learning & NLP',
      title: 'Deep Learning, Transformers & NLP',
      summary: 'Implement PyTorch training loops, scaled dot-product attention, BPE tokenization, and embedding evaluation.',
      modules: [
        {
          slug: 'ai-mod-dl',
          code: 'AI-3.1',
          title: 'PyTorch & Transformer Internals',
          summary: 'Autograd, mixed precision, causal self-attention, RoPE, and KV caching.',
          topics: [
            {
              slug: 'ai-top-pytorch-transformers',
              trackSlug: 'ai-engineering',
              stageSlug: 'ai-stage-3-dl-nlp',
              moduleSlug: 'ai-mod-dl',
              code: 'AI-3.1.1',
              title: 'PyTorch Training Loops & Causal Attention',
              description: 'Build reliable mixed-precision trainers and code multi-head causal attention with KV cache math from scratch.',
              difficulty: 'Advanced',
              objectives: [
                'Write canonical PyTorch loops with zero_grad, AMP, and gradient clipping.',
                'Implement scaled dot-product causal attention from first principles.',
                'Calculate BF16 weight + KV-cache GPU VRAM budgets accurately.',
              ],
              prerequisites: ['ai-top-ml-pipelines'],
              subtopics: [
                { slug: 'ai-sub-pt-amp', code: '3.1.1a', title: 'PyTorch Autograd, AMP & Checkpointing', description: 'Debug tensor shapes and stabilize loss spikes.', estimatedMinutes: 45 },
                { slug: 'ai-sub-kv-vram', code: '3.1.1b', title: 'KV Cache & VRAM Estimation', description: 'Plan deployment GPU sizing honestly.', estimatedMinutes: 40 },
              ],
              lessons: [
                { slug: 'ai-les-dl-1', code: 'L1', title: 'Scaled Dot-Product & Causal Masking', summary: 'Why dividing by sqrt(d_k) keeps softmax gradients healthy.', estimatedMinutes: 35 },
                { slug: 'ai-les-dl-2', code: 'L2', title: 'Tokenization (BPE) & Dense Bi-Encoder Embeddings', summary: 'Connect subword splitting to latency, cost, and Recall@K.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'Attention computes softmax((QK^T) / sqrt(d_k) + M) V where M masks future positions to -∞ during causal decoding. Scaling by sqrt(d_k) prevents large dot products from saturating softmax into vanishing gradients. Autoregressive inference caches K and V tensors per layer so each new token costs O(n) rather than recomputing the entire O(n^2) prefix.',
              syntaxExamples: [
                {
                  label: 'Scaled Dot-Product Attention (PyTorch)',
                  language: 'python',
                  code: `import math, torch, torch.nn.functional as F

def attention(q, k, v, causal=True):
    d_k = q.size(-1)
    scores = (q @ k.transpose(-2, -1)) / math.sqrt(d_k)
    if causal:
        mask = torch.triu(torch.ones_like(scores, dtype=torch.bool), diagonal=1)
        scores = scores.masked_fill(mask, float("-inf"))
    return F.softmax(scores, dim=-1) @ v`,
                },
              ],
              practiceExercises: [
                { key: 'ai-ex-mini-gpt', title: 'Character-Level Mini-GPT', prompt: 'Train a 4-layer causal Transformer block in PyTorch and log perplexity.', difficulty: 'Hard', estimatedMinutes: 90, deliverable: 'GitHub repo + loss curve' },
              ],
              codingAssignments: [
                { key: 'ai-asg-vram', title: 'GPU VRAM Estimator', prompt: 'Compute weights + KV cache memory across batch size, layers, heads, and sequence length.', language: 'python', expectedOutcome: 'CLI estimator + table' },
              ],
              questions: [
                {
                  id: 'ai-q-dl-1',
                  prompt: 'Why must optimizer.zero_grad() be called each iteration in standard PyTorch loops?',
                  options: ['To clear GPU cache', 'PyTorch accumulates gradients into .grad by default', 'To turn off dropout', 'To reset weights'],
                  correctIndex: 1,
                  explanation: 'Accumulation supports micro-batching; skipping zero_grad mixes gradients from prior batches.',
                },
                {
                  id: 'ai-q-dl-2',
                  prompt: 'Roughly how much VRAM holds weights alone for a 7B parameter model in BF16 (2 bytes/param)?',
                  options: ['~3.5 GB', '~14 GB', '~28 GB', '~56 GB'],
                  correctIndex: 1,
                  explanation: '7×10^9 × 2 bytes ≈ 14 GB before KV cache and activations.',
                },
              ],
              assessmentType: 'stage_assessment',
              miniProject: {
                title: 'Tiny Causal Transformer & KV Benchmark',
                description: 'Implement attention from scratch and benchmark decoding throughput with and without KV caching.',
                deliverables: ['PyTorch repo', 'Latency benchmark'],
                estimatedMinutes: 210,
              },
              completionCriteria: ['Complete both lessons', 'Submit Mini-GPT or VRAM calculator'],
              masteryCriteria: ['Score >= 70% on stage assessment', 'Attach repo + benchmark evidence'],
              resources: [
                { title: 'Attention Is All You Need', url: 'https://arxiv.org/abs/1706.03762', kind: 'Paper' },
                { title: 'Karpathy nanoGPT', url: 'https://github.com/karpathy/nanoGPT', kind: 'Repo' },
              ],
              commonMistakes: ['Forgetting causal mask during training (future leakage)', 'Not detaching validation tensors from autograd graph'],
              revisionQuestions: ['Why do Transformers prefer RMSNorm/LayerNorm over BatchNorm?', 'What causes attention VRAM to grow linearly with context during decoding?'],
              estimatedMinutes: 240,
            },
          ],
        },
      ],
    },
    {
      slug: 'ai-stage-4-llm-rag',
      stageNumber: 4,
      levelLabel: 'Applied GenAI',
      title: 'LLM Engineering, RAG & AI Agents',
      summary: 'Build reliable structured LLM pipelines, cited hybrid BM25+vector RAG engines, and bounded tool-using agents.',
      modules: [
        {
          slug: 'ai-mod-rag-agents',
          code: 'AI-4.1',
          title: 'Hybrid RAG & Bounded Agents',
          summary: 'Structured outputs, RRF fusion, cross-encoder reranking, RAG evaluation, and human-in-the-loop agent safety.',
          topics: [
            {
              slug: 'ai-top-hybrid-rag',
              trackSlug: 'ai-engineering',
              stageSlug: 'ai-stage-4-llm-rag',
              moduleSlug: 'ai-mod-rag-agents',
              code: 'AI-4.1.1',
              title: 'Hybrid RAG, Reranking & Grounded Evaluation',
              description: 'Move past naive vector search to structure-aware chunking, BM25+dense RRF fusion, rerankers, and Recall@5/faithfulness evals.',
              difficulty: 'Advanced',
              objectives: [
                'Combine dense vector search with BM25 via Reciprocal Rank Fusion (RRF).',
                'Separate retrieval misses from generation hallucinations using recall vs faithfulness metrics.',
                'Enforce tenant ACL metadata filters inside every retrieval query.',
              ],
              prerequisites: ['ai-top-pytorch-transformers'],
              subtopics: [
                { slug: 'ai-sub-rrf', code: '4.1.1a', title: 'BM25 + Dense Reciprocal Rank Fusion', description: 'Capture exact IDs and semantic intent simultaneously.', estimatedMinutes: 40 },
                { slug: 'ai-sub-rag-eval', code: '4.1.1b', title: 'Context Recall, Faithfulness & Reranking', description: 'Diagnose where answers break quantitatively.', estimatedMinutes: 45 },
              ],
              lessons: [
                { slug: 'ai-les-rag-1', code: 'L1', title: 'Structure-Aware Chunking & ACL Metadata', summary: 'Keep headings, tables, and user permissions attached to chunks.', estimatedMinutes: 30 },
                { slug: 'ai-les-rag-2', code: 'L2', title: 'Two-Stage Retrieval & RAGAS Failure Taxonomy', summary: 'Rerank top-50 candidates cleanly down to top-5 grounded chunks.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'Naive cosine search misses rare IDs, SKUs, and error codes. Hybrid search merges ranked lists from BM25 and dense vectors using RRF: score(d) = ∑ 1 / (k + rank_i(d)). A cross-encoder reranks the top 30–50 candidates jointly for higher Precision@5. Always measure context recall separately from answer faithfulness so you fix the true bottleneck.',
              syntaxExamples: [
                {
                  label: 'Reciprocal Rank Fusion (Python)',
                  language: 'python',
                  code: `def rrf_merge(lists: list[list[str]], k: int = 60) -> list[tuple[str, float]]:
    scores: dict[str, float] = {}
    for ranked in lists:
        for rank, doc_id in enumerate(ranked, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + 1.0 / (k + rank)
    return sorted(scores.items(), key=lambda x: x[1], reverse=True)`,
                },
              ],
              practiceExercises: [
                { key: 'ai-ex-rrf-bench', title: 'Dense vs BM25 vs RRF Benchmark', prompt: 'Evaluate Recall@5 and MRR across 30+ real queries.', difficulty: 'Medium', estimatedMinutes: 75, deliverable: 'Benchmark table + script' },
              ],
              codingAssignments: [
                { key: 'ai-asg-rag-cite', title: 'Cited Answer Verifier', prompt: 'Reject or flag any sentence lacking inline chunk citation IDs.', language: 'python', expectedOutcome: 'Verifier module + tests' },
              ],
              questions: [
                {
                  id: 'ai-q-rag-1',
                  prompt: 'If context recall is 0.94 but faithfulness is 0.38, what is the primary bug?',
                  options: ['Vector DB is too small', 'Generator is ignoring or contradicting retrieved context', 'Chunk overlap is zero', 'BM25 is disabled'],
                  correctIndex: 1,
                  explanation: 'High recall means relevant facts were retrieved; low faithfulness points directly to generation grounding.',
                },
              ],
              assessmentType: 'topic_assessment',
              miniProject: {
                title: 'Cited Hybrid RAG Engine',
                description: 'PostgreSQL pgvector + BM25 + cross-encoder reranker returning verifiable citations.',
                deliverables: ['GitHub repo', 'Recall@5/MRR table'],
                estimatedMinutes: 240,
              },
              completionCriteria: ['Complete lessons', 'Run hybrid benchmark'],
              masteryCriteria: ['Pass assessment >= 70%', 'Attach repo + benchmark evidence'],
              resources: [{ title: 'pgvector Docs', url: 'https://github.com/pgvector/pgvector', kind: 'Repo' }],
              commonMistakes: ['Chunking purely by character count mid-table', 'Skipping user permission filtering before retrieval'],
              revisionQuestions: ['When should you pick RAG over LoRA fine-tuning?', 'Why use k=60 in RRF?'],
              estimatedMinutes: 220,
            },
            {
              slug: 'ai-top-agents-prod',
              trackSlug: 'ai-engineering',
              stageSlug: 'ai-stage-4-llm-rag',
              moduleSlug: 'ai-mod-rag-agents',
              code: 'AI-4.1.2',
              title: 'AI Agents, Tool Safety & Production MLOps',
              description: 'Orchestrate bounded tool loops with approval gates, Dockerized serving, OpenTelemetry tracing, and cost SLOs.',
              difficulty: 'Production',
              objectives: [
                'Enforce explicit step/budget caps and deterministic auth on every tool call.',
                'Containerize AI APIs with multi-stage Dockerfiles, /healthz, and structured traces.',
                'Track p95/TTFT latency alongside cost per completed task.',
              ],
              prerequisites: ['ai-top-hybrid-rag'],
              subtopics: [
                { slug: 'ai-sub-agent-guards', code: '4.1.2a', title: 'Tool Contracts & Human Approval Gates', description: 'Stop prompt injections and runaway loops.', estimatedMinutes: 40 },
                { slug: 'ai-sub-mlops-docker', code: '4.1.2b', title: 'Docker Serving, OTel Tracing & Cost Control', description: 'Ship observable production AI services.', estimatedMinutes: 45 },
              ],
              lessons: [
                { slug: 'ai-les-ag-1', code: 'L1', title: 'Deterministic Workflows vs Autonomous Loops', summary: 'Use simple DAGs when steps are predictable.', estimatedMinutes: 30 },
                { slug: 'ai-les-ag-2', code: 'L2', title: 'Production Serving, Batching & Telemetry', summary: 'Log prompt version, latency, token spend, and PII-redacted traces.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'Production agents fail when trusted with unbounded loops or raw database permissions. Keep execution deterministic around high-impact side effects using server-side validation, idempotency keys, max-step circuit breakers, and human-in-the-loop interrupts. Pair every model endpoint with p50/p95/TTFT monitoring and redacted OpenTelemetry spans.',
              syntaxExamples: [
                {
                  label: 'Bounded Tool Loop Guard',
                  language: 'python',
                  code: `MAX_STEPS = 6
for step in range(MAX_STEPS):
    action = decide_next_action(state)
    if action.type == "final":
        break
    if action.mutates_data and not action.approved_by_user:
        return {"status": "awaiting_approval", "pending": action}
    state = execute_validated_tool(action)`,
                },
              ],
              practiceExercises: [
                { key: 'ai-ex-docker-api', title: 'Multi-Stage FastAPI Inference Service', prompt: 'Dockerize an endpoint with non-root user, health checks, and redacted trace logs.', difficulty: 'Medium', estimatedMinutes: 80, deliverable: 'Dockerfile + load test report' },
              ],
              codingAssignments: [
                { key: 'ai-asg-agent-cap', title: 'Circuit Breaker Test Suite', prompt: 'Write tests verifying step caps, timeout handling, and rejected write tool calls.', language: 'python', expectedOutcome: 'Passing pytest suite' },
              ],
              questions: [
                {
                  id: 'ai-q-ag-1',
                  prompt: 'Which layer must enforce authorization for an agent calling a database mutation tool?',
                  options: ['System prompt wording', 'Deterministic server-side code validating auth & schema', 'Higher temperature', 'Markdown formatting'],
                  correctIndex: 1,
                  explanation: 'Security boundaries must live in deterministic application code outside the probabilistic model.',
                },
              ],
              assessmentType: 'final_project',
              miniProject: {
                title: 'Observable Production Agent Service',
                description: 'Ship a bounded, checkpointed AI agent API in Docker with approval gates and cost/latency telemetry.',
                deliverables: ['Source repo', 'Dockerfile', 'Trace & load report'],
                estimatedMinutes: 270,
              },
              completionCriteria: ['Complete both lessons', 'Submit Docker load-test report'],
              masteryCriteria: ['Score >= 70% on assessment', 'Attach repo + redacted trace evidence'],
              resources: [
                { title: 'OWASP Top 10 for LLMs', url: 'https://owasp.org/www-project-top-10-for-large-language-model-applications/', kind: 'Docs' },
                { title: 'OpenTelemetry Docs', url: 'https://opentelemetry.io/docs/', kind: 'Docs' },
              ],
              commonMistakes: ['Logging raw user secrets or API keys inside prompt traces', 'Allowing unbounded retry loops on tool errors'],
              revisionQuestions: ['What is TTFT and why does it matter for streaming chat?', 'Why run containers as non-root?'],
              estimatedMinutes: 240,
            },
          ],
        },
      ],
    },
  ],
};
