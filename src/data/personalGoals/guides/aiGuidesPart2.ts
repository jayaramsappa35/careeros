import type { DeepPracticeGuide } from '../deepPractice.ts';

/**
 * AI Engineer Master Curriculum — Stages 5–8 (31 sub-topics)
 * 5. Deep Learning (5.1–5.8)
 * 6. Natural Language Processing (6.1–6.7)
 * 7. Transformers and LLM Internals (7.1–7.9)
 * 8. Prompt Engineering and Context Engineering (8.1–8.7)
 */
export const AI_GUIDES_PART2: Record<string, DeepPracticeGuide> = {
  // ── Stage 5: Deep Learning ─────────────────────────────────────────────────
  'aim-c-5-1': {
    keyParts: [
      { label: 'Neuron & Layer Math', detail: 'z = Wx + b, a = φ(z); stacking linear layers without non-linearity collapses to a single linear map.' },
      { label: 'Forward & Backward Pass', detail: 'Forward computes predictions & loss (caching intermediates); backward propagates ∂L/∂W via chain rule.' },
      { label: 'MLP & Universal Approximation', detail: 'Hidden layers learn hierarchical feature representations automatically from raw inputs.' },
      { label: 'Parameter Counting', detail: 'Dense layer (in, out) has in×out weights + out biases — dominates compute and memory.' },
    ],
    cheatSheet: [
      'No activation between layers = just matrix multiplication W2·W1·x',
      'Total params in Linear(d_in, d_out) = (d_in + 1) · d_out',
      'Check tensor shapes at every layer: # (B, d_in) -> (B, d_out)',
    ],
    codeLabel: 'Minimal 2-Layer MLP Forward Pass in NumPy',
    codeSnippet: `import numpy as np

def mlp_forward(X, W1, b1, W2, b2):
    h = np.maximum(0.0, X @ W1 + b1)   # (B, H) ReLU
    return h @ W2 + b2                 # (B, C) logits`,
    dryRunSteps: ['X:(B,D) @ W1:(D,H) -> (B,H); ReLU zeroes negatives; @ W2:(H,C) -> class logits.'],
    edgeCases: ['Zero-initializing all weights causes symmetry: every neuron computes the exact same gradient!'],
    interviewPoints: ['Why do we need non-linear activations between hidden layers? Without them, any depth collapses to one linear layer.'],
    miniProjectIdea: 'Train a 2-layer MLP on XOR in pure NumPy and verify gradients numerically.',
  },
  'aim-c-5-2': {
    keyParts: [
      { label: 'Sigmoid & Tanh', detail: 'Bounded (0,1) / (-1,1); saturate at extremes causing vanishing gradients in deep nets.' },
      { label: 'ReLU & LeakyReLU', detail: 'Fast, non-saturating for x>0; risk of dying ReLUs (always 0); LeakyReLU keeps tiny negative slope.' },
      { label: 'GELU & SwiGLU', detail: 'Smooth modern activations used in BERT/GPT (GELU) and Llama/Mistral FFNs (SwiGLU gated unit).' },
      { label: 'Softmax', detail: 'Converts logits vector into probability distribution summing to 1.' },
    ],
    cheatSheet: [
      'Binary output -> Sigmoid + BCEWithLogitsLoss',
      'Multi-class output -> raw logits + CrossEntropyLoss (do NOT apply softmax twice!)',
      'Modern LLM FFN standard -> SwiGLU(x) = (xW1 ⊙ SiLU(xW2)) W3',
    ],
    codeLabel: 'Common Activation Functions Comparison',
    codeSnippet: `import torch, torch.nn.functional as F

x = torch.tensor([-2.0, 0.0, 2.0])
print("relu:", F.relu(x))
print("gelu:", F.gelu(x))
print("silu:", F.silu(x))`,
    dryRunSteps: ['ReLU clips -2.0 to 0.0; GELU/SiLU allow small smooth negative values.'],
    edgeCases: ['Double-applying softmax before nn.CrossEntropyLoss severely flattens gradients.'],
    interviewPoints: ['Why do modern LLMs prefer SwiGLU/GELU over ReLU? Smooth non-zero gradients near zero and stronger gating expressivity.'],
    miniProjectIdea: 'Plot ReLU, GELU, SiLU, Sigmoid, and Tanh alongside their derivatives to compare saturation zones.',
  },
  'aim-c-5-3': {
    keyParts: [
      { label: 'Regression Losses', detail: 'MSE (L2, sensitive to outliers), MAE (L1, median-optimal), Huber (smooth combo).' },
      { label: 'Classification Losses', detail: 'BCEWithLogitsLoss (binary/multi-label), CrossEntropyLoss (single-label multi-class), Focal Loss (hard/rare examples).' },
      { label: 'Contrastive & Embedding Losses', detail: 'InfoNCE / CosineEmbeddingLoss / Triplet Loss pull positive pairs together and push negatives apart.' },
    ],
    cheatSheet: [
      'Always use logits versions (BCEWithLogitsLoss, CrossEntropyLoss) for log-sum-exp stability',
      'Label smoothing (0.05–0.1) improves calibration and reduces overconfidence',
      'Verify initial CE loss on random weights ≈ ln(num_classes) (sanity check!)',
    ],
    codeLabel: 'Stable Cross-Entropy & Label Smoothing Check',
    codeSnippet: `import torch, torch.nn as nn

loss_fn = nn.CrossEntropyLoss(label_smoothing=0.1, ignore_index=-100)
logits = torch.randn(4, 10)
targets = torch.tensor([2, 5, -100, 0])  # -100 masked padding
loss = loss_fn(logits, targets)`,
    dryRunSteps: ['Target -100 is excluded from both numerator and denominator normalization.'],
    edgeCases: ['Initial loss far above ln(C) signals bad weight scaling or unnormalized inputs.'],
    interviewPoints: ['Why use BCEWithLogitsLoss instead of Sigmoid + BCELoss? Fuses log-sigmoid mathematically to prevent overflow/underflow.'],
    miniProjectIdea: 'Compare MSE vs MAE vs Huber loss on a noisy regression dataset with 10% extreme outliers.',
  },
  'aim-c-5-4': {
    keyParts: [
      { label: 'Initialization & Normalization', detail: 'Xavier/He init keeps variance constant; BatchNorm (CV), LayerNorm/RMSNorm (Transformers) stabilize activations.' },
      { label: 'Regularization & Stability', detail: 'Dropout (disabled at eval!), AdamW weight decay, gradient clipping, residual skip connections.' },
      { label: 'LR Schedules & Mixed Precision', detail: 'Linear warmup + cosine decay; BF16/FP16 AMP halves VRAM and doubles Tensor Core throughput.' },
      { label: 'Debugging Recipe', detail: 'Overfit 1 tiny batch to near-0 loss first to verify forward/backward wiring.' },
    ],
    cheatSheet: [
      'Forgetting model.eval() leaves Dropout & BatchNorm in training mode!',
      'RMSNorm skips mean-centering — faster than LayerNorm (used in Llama)',
      'Prefer BF16 over FP16 on Ampere+ GPUs (same range as FP32, no GradScaler needed)',
    ],
    codeLabel: 'Production PyTorch AMP Training Step',
    codeSnippet: `optimizer.zero_grad(set_to_none=True)
with torch.autocast(device_type="cuda", dtype=torch.bfloat16):
    logits = model(x)
    loss = criterion(logits, y)
loss.backward()
torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
optimizer.step()
scheduler.step()`,
    dryRunSteps: ['set_to_none=True saves memory bandwidth; autocast runs matmuls in BF16; clipping prevents spikes.'],
    edgeCases: ['Stepping scheduler per epoch instead of per step when using warmup breaks LR curve.'],
    interviewPoints: ['LayerNorm vs BatchNorm? BatchNorm normalizes across batch (bad for small batches/variable seq len); LayerNorm normalizes per token across features.'],
    miniProjectIdea: 'Train a ResNet-style MLP on Fashion-MNIST comparing no norm vs LayerNorm + cosine warmup + BF16.',
  },
  'aim-c-5-5': {
    keyParts: [
      { label: 'CNNs & ResNets', detail: 'Translation-equivariant spatial filters, pooling, residual skips x + F(x) fixing degradation in deep nets.' },
      { label: 'RNNs, LSTMs & GRUs', detail: 'Sequential hidden-state recurrence; gated cells mitigate vanishing gradients; limited parallelism across time.' },
      { label: 'Transformers & Autoencoders', detail: 'Self-attention enables full parallel training & long-range dependencies; autoencoders/VAEs compress latent space.' },
    ],
    cheatSheet: [
      'Residual connection x + F(x) creates an unobstructed gradient highway',
      'CNNs excel at inductive spatial locality; Transformers scale better with massive data',
      'Diffusion models iteratively denoise Gaussian noise guided by text/class conditioning',
    ],
    codeLabel: 'Residual Skip Block Pattern (PyTorch)',
    codeSnippet: `import torch.nn as nn

class ResidualBlock(nn.Module):
    def __init__(self, dim: int):
        super().__init__()
        self.net = nn.Sequential(
            nn.LayerNorm(dim), nn.Linear(dim, dim * 4), nn.GELU(), nn.Linear(dim * 4, dim)
        )
    def forward(self, x):
        return x + self.net(x)`,
    dryRunSteps: ['Pre-norm stabilizes gradients; residual skip preserves identity path.'],
    edgeCases: ['Mismatched input/output shape in x + F(x) requires a projection shortcut.'],
    interviewPoints: ['Why did Transformers replace LSTMs for NLP? Parallel processing over sequences + O(1) path length between distant tokens.'],
    miniProjectIdea: 'Build a small CNN image classifier with residual skips and compare accuracy against a flat MLP.',
  },
  'aim-c-5-6': {
    keyParts: [
      { label: 'Tensors & Device Management', detail: 'Create, reshape (.view/.reshape), permute, broadcast; move explicitly via .to(device, non_blocking=True).' },
      { label: 'Autograd', detail: 'requires_grad=True records dynamic tape; wrap eval in torch.inference_mode() and detach tensors before logging.' },
      { label: 'nn.Module & DataLoader', detail: 'Custom Dataset (__len__, __getitem__), DataLoader(num_workers, pin_memory), clean train/eval loops.' },
      { label: 'Checkpointing', detail: 'Save model.state_dict() + optimizer + epoch (never pickle whole model classes blindly).' },
    ],
    cheatSheet: [
      'loss.item() extracts scalar Python float — never store `total += loss` (leaks graph RAM!)',
      'Always call optimizer.zero_grad() before loss.backward()',
      'Check tensor.is_contiguous() before .view(); use .reshape() when unsure',
    ],
    codeLabel: 'Clean Dataset + Checkpoint Save/Load',
    codeSnippet: `import torch
from torch.utils.data import Dataset, DataLoader

class PairDataset(Dataset):
    def __init__(self, x, y):
        self.x, self.y = x, y
    def __len__(self): return len(self.x)
    def __getitem__(self, i): return self.x[i], self.y[i]

torch.save({"model": model.state_dict(), "opt": opt.state_dict()}, "ckpt.pt")
ckpt = torch.load("ckpt.pt", map_location="cpu", weights_only=True)
model.load_state_dict(ckpt["model"])`,
    dryRunSteps: ['weights_only=True avoids arbitrary pickle execution vulnerabilities on load.'],
    edgeCases: ['VRAM creeping up every batch is almost always storing tensors with grad history in a Python list.'],
    interviewPoints: ['Difference between .detach(), torch.no_grad(), and torch.inference_mode()?'],
    miniProjectIdea: 'Write a reusable PyTorch trainer module with early stopping, best checkpointing, and AMP support.',
  },
  'aim-c-5-7': {
    keyParts: [
      { label: 'Transfer Learning & Distillation', detail: 'Adapt pretrained backbones; distill large teacher soft logits into tiny fast student models.' },
      { label: 'Multi-Modal & Self-Supervised', detail: 'CLIP aligns image+text embeddings; contrastive pretraining learns rich representations without labels.' },
      { label: 'torch.compile & Distributed', detail: 'DDP replicates model per GPU syncing gradients; FSDP/ZeRO shards weights, grads, and optimizer states.' },
    ],
    cheatSheet: [
      'DDP when model fits on 1 GPU; FSDP/ZeRO-3 when model exceeds 1 GPU VRAM',
      'Freezing backbone + training linear probe converges fast on tiny datasets',
    ],
    codeLabel: 'Freeze Backbone for Transfer Learning',
    codeSnippet: `for p in model.backbone.parameters():
    p.requires_grad = False
optimizer = torch.optim.AdamW(model.head.parameters(), lr=1e-3)`,
    dryRunSteps: ['Only head parameters receive gradients and optimizer states.'],
    edgeCases: ['Passing frozen params to optimizer wastes memory unless filtered with requires_grad.'],
    interviewPoints: ['Compare DDP vs FSDP for multi-GPU training.'],
    miniProjectIdea: 'Fine-tune a pretrained ViT or DistilBERT head on a small custom classification dataset.',
  },
  'aim-c-5-8': {
    keyParts: [
      { label: 'Practical DL Discipline', detail: 'Start from a simple working baseline, log train/val loss curves, overfit 1 batch, inspect worst errors, then scale.' },
    ],
    cheatSheet: [
      'Check gradient norms per layer when training stalls',
      'Log throughput (samples/sec) and peak VRAM alongside validation metrics',
    ],
    codeLabel: 'Single-Batch Overfit Sanity Check',
    codeSnippet: `bx, by = next(iter(train_loader))
for step in range(200):
    opt.zero_grad(); loss = criterion(model(bx), by); loss.backward(); opt.step()
# Loss MUST approach ~0.0; if not, stop and fix the bug first!`,
    dryRunSteps: ['Guarantees wiring, labels, loss, and optimizer are bug-free before spending GPU hours.'],
    edgeCases: ['Bad target alignment or frozen weights fail the 1-batch test immediately.'],
    interviewPoints: ['What is your checklist when a neural network loss stays flat at random chance?'],
    miniProjectIdea: 'Implement a character-level GPT-like language model in PyTorch from scratch.',
  },

  // ── Stage 6: Natural Language Processing (NLP) ─────────────────────────────
  'aim-c-6-1': {
    keyParts: [
      { label: 'Text Preprocessing', detail: 'Unicode normalization, lowercasing (task-dependent), tokenization, stopword/lemmatization awareness.' },
      { label: 'Linguistic Basics', detail: 'N-grams, vocabulary size, OOV handling, morphological structure, and ambiguity.' },
    ],
    cheatSheet: [
      'Modern LLMs avoid heavy stemming/stopword removal — raw subwords carry crucial meaning',
      'Always normalize Unicode (NFKC) and handle emojis/non-ASCII gracefully',
    ],
    codeLabel: 'Clean Unicode Normalization & Regex Tokenizer',
    codeSnippet: `import re, unicodedata

def normalize_text(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).lower()
    return re.sub(r"\\s+", " ", text).strip()`,
    dryRunSteps: ['Fixes full-width chars, ligatures, and erratic whitespace before indexing or chunking.'],
    edgeCases: ['Stripping negation words ("not", "never") breaks sentiment analysis!'],
    interviewPoints: ['Why did classic NLP pipelines remove stopwords while modern Transformers keep them?'],
    miniProjectIdea: 'Compare preprocessing strategies on a noisy support-ticket classification dataset.',
  },
  'aim-c-6-2': {
    keyParts: [
      { label: 'Sparse Representations', detail: 'Bag-of-Words, TF-IDF (downweights common words), BM25 (saturation + doc length normalization — gold standard lexical search).' },
      { label: 'Dense Representations', detail: 'Word2Vec (CBOW/Skip-gram), GloVe, FastText (subword OOV), and contextual Transformer embeddings.' },
    ],
    cheatSheet: [
      'TF-IDF = TF(t,d) × log(N / DF(t))',
      'BM25 beats plain cosine embeddings on exact part numbers, IDs, and rare acronyms!',
      'Hybrid search = BM25 + Dense Vector Search fused via RRF',
    ],
    codeLabel: 'Scikit-Learn TF-IDF + Logistic Regression Fast Baseline',
    codeSnippet: `from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

clf = make_pipeline(
    TfidfVectorizer(ngram_range=(1, 2), max_features=50_000, sublinear_tf=True),
    LogisticRegression(max_iter=1000),
)`,
    dryRunSteps: ['Always run this 5-second baseline before paying GPU costs for a Transformer!'],
    edgeCases: ['Fitting TfidfVectorizer before splitting leaks IDF weights and vocab.'],
    interviewPoints: ['Compare TF-IDF, BM25, and dense embeddings — when does each win?'],
    miniProjectIdea: 'Build a BM25 + TF-IDF search engine over 1,000 docs and inspect where lexical beats semantic.',
  },
  'aim-c-6-3': {
    keyParts: [
      { label: 'Classification & Sequence Labeling', detail: 'Sentiment/intent classification, NER (entity extraction), POS tagging, BIO tagging scheme.' },
      { label: 'Generation & QA', detail: 'Summarization, translation, extractive vs generative QA, semantic similarity.' },
    ],
    cheatSheet: [
      'Classification -> Macro-F1 (imbalanced) or Micro-F1',
      'NER -> entity-level span F1 (not token accuracy!)',
      'Summarization/QA -> ROUGE, BLEU, BERTScore, or rubric LLM-as-judge',
    ],
    codeLabel: 'Zero-Shot vs Fine-Tuned Classification Output Schema',
    codeSnippet: `LABELS = ["billing", "technical", "security", "feature_request"]
# Map logits -> probabilities -> enforce threshold + fallback "needs_triage"`,
    dryRunSteps: ['Confidence gating routes low-certainty tickets to humans safely.'],
    edgeCases: ['Multi-label inputs need Sigmoid + BCE, not mutually exclusive Softmax.'],
    interviewPoints: ['Why is token-level accuracy misleading for NER? Most tokens are "O" (outside any entity).'],
    miniProjectIdea: 'Build an invoice/resume NER extractor combining regex for IDs/dates with a pretrained NER model.',
  },
  'aim-c-6-4': {
    keyParts: [
      { label: 'Classical to Neural', detail: 'Naive Bayes & Linear/TF-IDF -> Word2Vec+BiLSTM -> BERT (encoder) -> T5 (enc-dec) -> GPT/Llama (decoder).' },
      { label: 'Architecture Match', detail: 'Encoder-only (BERT/DeBERTa) excels at classification/reranking/embeddings; Decoder-only excels at generation.' },
    ],
    cheatSheet: [
      'Need fast low-cost classification/embeddings? Use Encoder (DeBERTa/BGE/ModernBERT)',
      'Need open-ended reasoning/generation? Use Decoder-only LLM',
    ],
    codeLabel: 'Hugging Face Pipeline Inference Pattern',
    codeSnippet: `from transformers import pipeline
clf = pipeline("text-classification", model="distilbert-base-uncased-finetuned-sst-2-english")
print(clf("Retrieval accuracy jumped after adding reranking!"))`,
    dryRunSteps: ['Tokenizes, runs forward pass on CPU/GPU, and maps logits to label+score.'],
    edgeCases: ['Inputs longer than max_position_embeddings (e.g. 512) truncate silently unless handled.'],
    interviewPoints: ['Compare Encoder-only (BERT), Encoder-Decoder (T5), and Decoder-only (GPT) models.'],
    miniProjectIdea: 'Benchmark TF-IDF + LogReg vs DistilBERT on speed, cost, and F1 on the same dataset.',
  },
  'aim-c-6-5': {
    keyParts: [
      { label: 'Ecosystem', detail: 'Hugging Face transformers/datasets/tokenizers, spaCy (fast rule+ML pipelines), sentence-transformers, rank-bm25.' },
    ],
    cheatSheet: [
      'Use datasets.load_dataset(..., streaming=True) for huge corpora',
      'spaCy excels at fast deterministic sentence splitting and PII entity rules',
    ],
    codeLabel: 'Batch Embedding with Sentence-Transformers',
    codeSnippet: `from sentence_transformers import SentenceTransformer

model = SentenceTransformer("BAAI/bge-small-en-v1.5")
vecs = model.encode(["doc one", "doc two"], normalize_embeddings=True, batch_size=64)
sim = vecs[0] @ vecs[1]  # dot product == cosine similarity when normalized`,
    dryRunSteps: ['Normalizing unit vectors turns cosine similarity into a single fast dot product.'],
    edgeCases: ['Asymmetric query/passage models require query prefixes ("Represent this sentence...").'],
    interviewPoints: ['Why normalize embedding vectors before storing in vector indexes?'],
    miniProjectIdea: 'Build a semantic duplicate detector using sentence-transformers + cosine threshold.',
  },
  'aim-c-6-6': {
    keyParts: [
      { label: 'Modern NLP Topics', detail: 'Cross-lingual/multilingual models, domain adaptation, coreference, temporal extraction, structured information extraction, topic modeling (BERTopic).' },
    ],
    cheatSheet: [
      'Hybrid rule + ML pipelines often beat pure LLMs on strict compliance extraction',
      'Always evaluate on domain jargon, typos, and multilingual edge cases',
    ],
    codeLabel: 'Structured Extraction with Confidence & Provenance',
    codeSnippet: `extracted = {"entity": "Acme Corp", "source_span": [14, 23], "confidence": 0.94}`,
    dryRunSteps: ['Storing source character spans makes every extraction auditable.'],
    edgeCases: ['Multilingual byte/subword tokenization explodes token count for non-Latin scripts.'],
    interviewPoints: ['How would you handle Hindi/Telugu/mixed-code text in a production NLP classifier?'],
    miniProjectIdea: 'Cluster 500 customer reviews with embeddings + UMAP + HDBSCAN to discover emerging topics.',
  },
  'aim-c-6-7': {
    keyParts: [
      { label: 'Shipped NLP Discipline', detail: 'Always compare simple fast baseline (TF-IDF/BM25) -> encoder -> LLM on accuracy, latency, and cost per 1k docs.' },
    ],
    cheatSheet: ['Track F1, p95 latency, cost/1k requests, and failure examples'],
    codeLabel: 'Model Comparison Scorecard',
    codeSnippet: `# Model       | Macro-F1 | p95 ms | Cost / 1k docs
# TF-IDF+LR   |   0.86   |    2   | $0.00
# DeBERTa     |   0.92   |   28   | $0.02
# LLM Prompt  |   0.91   |  850   | $0.90`,
    dryRunSteps: ['Quantifying cost + latency often proves a small encoder beats a giant LLM in production.'],
    edgeCases: ['Silent distribution shift as product vocabulary evolves.'],
    interviewPoints: ['How do you decide between regex, classical ML, small encoder, and frontier LLM?'],
    miniProjectIdea: 'Deploy a hybrid ticket router (BM25/TF-IDF -> encoder -> LLM fallback for low confidence).',
  },

  // ── Stage 7: Transformers and LLM Internals ────────────────────────────────
  'aim-c-7-1': {
    keyParts: [
      { label: 'Subword Algorithms', detail: 'BPE (merge frequent byte pairs — GPT/Llama), WordPiece (likelihood — BERT), Unigram/SentencePiece (multilingual).' },
      { label: 'Special Tokens & Cost', detail: 'BOS/EOS, PAD, chat template role tags (<|im_start|>); API billing and context windows count TOKENS, not words.' },
    ],
    cheatSheet: [
      'Rough English rule: 1 token ≈ 0.75 words ≈ 4 characters',
      'Numbers, JSON indentation, and non-English scripts consume far more tokens',
      'Always reuse the exact tokenizer matching the model checkpoint!',
    ],
    codeLabel: 'Inspect Token IDs & Counts (tiktoken)',
    codeSnippet: `import tiktoken

enc = tiktoken.get_encoding("cl100k_base")
tokens = enc.encode("Hello, transformers 2026!")
print("count:", len(tokens), "pieces:", [enc.decode([t]) for t in tokens])`,
    dryRunSteps: ['Shows exact subword boundaries explaining why counting letters/arithmetic confuses LLMs.'],
    edgeCases: ['Trailing whitespace creates different token IDs ("cat" vs " cat").'],
    interviewPoints: ['Why BPE instead of character-level or word-level tokenization? Balances sequence length against vocabulary size and eliminates OOV.'],
    miniProjectIdea: 'Implement BPE merge training in ~40 lines of Python on a small text corpus.',
  },
  'aim-c-7-2': {
    keyParts: [
      { label: 'Token + Positional Embeddings', detail: 'Lookup table E(vocab × d_model) + position info (Sinusoidal, Learned, RoPE rotary relative angles, ALiBi).' },
      { label: 'RoPE Intuition', detail: 'Rotates Q and K vectors by position-dependent angles so dot product depends only on relative offset (m - n).' },
    ],
    cheatSheet: [
      'Without positional encoding, self-attention is permutation-invariant (bag of words!)',
      'RoPE enables clean context-length extension (YaRN / NTK scaling)',
    ],
    codeLabel: 'Embedding Lookup Shape Trace',
    codeSnippet: `import torch.nn as nn
emb = nn.Embedding(num_embeddings=32000, embedding_dim=4096)
# input_ids: (B, T) -> output: (B, T, 4096)`,
    dryRunSteps: ['Tied input/output embeddings cut parameter count significantly in smaller models.'],
    edgeCases: ['Passing token ID >= vocab_size crashes CUDA with device-side assert.'],
    interviewPoints: ['Why did modern LLMs switch from learned absolute positions to RoPE? Relative offset generalization and long-context stability.'],
    miniProjectIdea: 'Visualize cosine similarity between RoPE-rotated vectors across token distances 0..64.',
  },
  'aim-c-7-3': {
    keyParts: [
      { label: 'Scaled Dot-Product Attention', detail: 'Attention(Q,K,V) = softmax(QK^T / √d_k + mask) · V. Dividing by √d_k stops softmax saturation as d_k grows.' },
      { label: 'Causal Mask & Multi-Head', detail: 'Upper-triangular -∞ mask prevents seeing future tokens; multiple heads attend to syntax, coreference, and position in parallel.' },
      { label: 'GQA & FlashAttention', detail: 'Grouped-Query Attention (GQA) shares K/V heads across Q heads to shrink KV cache; FlashAttention tiles SRAM for O(N) memory exact attention.' },
    ],
    cheatSheet: [
      'Naive attention memory is O(T²); FlashAttention cuts HBM memory to O(T)',
      'GQA (e.g. 32 Q heads, 8 KV heads) reduces KV cache size by 4x!',
      'Attention mask uses -inf (not 0!) BEFORE softmax',
    ],
    codeLabel: 'Causal Multi-Head Attention Core (PyTorch)',
    codeSnippet: `import math, torch, torch.nn.functional as F

def scaled_dot_attention(q, k, v, causal=True):
    # q, k, v: (B, H, T, D)
    scores = (q @ k.transpose(-2, -1)) / math.sqrt(q.size(-1))
    if causal:
        T = q.size(-2)
        mask = torch.triu(torch.ones(T, T, device=q.device, dtype=torch.bool), diagonal=1)
        scores = scores.masked_fill(mask, float("-inf"))
    attn = F.softmax(scores, dim=-1)
    return attn @ v`,
    dryRunSteps: ['Upper triangle gets -inf -> softmax turns future weights into exact 0.0 -> output is causal blend of past V.'],
    edgeCases: ['Setting mask to 0 before softmax leaves exp(0)=1 — massive future token leakage!'],
    interviewPoints: ['Why divide QK^T by √d_k? Keeps dot-product variance ≈ 1 so softmax gradients stay healthy.'],
    miniProjectIdea: 'Implement GQA + causal mask + RoPE inside a single clean PyTorch attention block.',
  },
  'aim-c-7-4': {
    keyParts: [
      { label: 'Decoder Block Flow', detail: 'x -> RMSNorm -> Masked Self-Attention -> +x -> RMSNorm -> SwiGLU FFN -> +x (Pre-Norm modern layout).' },
      { label: 'FFN as Knowledge Memory', detail: 'Attention moves info between tokens; FFN (usually ~2/3 of params) transforms per-token features & stores factual associations.' },
    ],
    cheatSheet: [
      'Modern LLMs use Pre-Norm (RMSNorm before attn/FFN) for stable deep training',
      'Standard SwiGLU FFN hidden dim ≈ (8/3) · d_model rounded to multiple of 64/256',
    ],
    codeLabel: 'Pre-Norm Transformer Block',
    codeSnippet: `class TransformerBlock(nn.Module):
    def forward(self, x):
        x = x + self.attn(self.norm1(x))
        x = x + self.ffn(self.norm2(x))
        return x`,
    dryRunSteps: ['Residual stream stays clean from layer 0 all the way to the final lm_head.'],
    edgeCases: ['Post-Norm diverges easily at high learning rates without heavy warmup.'],
    interviewPoints: ['Where are factual associations primarily stored inside a Transformer? Research indicates mainly in MLP/FFN layers.'],
    miniProjectIdea: 'Assemble a full mini-Llama decoder (RMSNorm, RoPE, GQA, SwiGLU) and verify parameter count.',
  },
  'aim-c-7-5': {
    keyParts: [
      { label: 'Dense vs Sparse MoE', detail: 'Mixture of Experts (Mixtral, DeepSeek) routes each token to top-k experts — massive total capacity, low active FLOPs per token.' },
      { label: 'State-Space & Hybrid Models', detail: 'Mamba / RWKV / Jamba combine linear-time state recurrence with selective attention layers for ultra-long contexts.' },
    ],
    cheatSheet: [
      'MoE advantage: faster inference per param, same VRAM footprint for all weights!',
      'Load-balancing loss prevents router collapse where all tokens pick 1 expert',
    ],
    codeLabel: 'Top-2 MoE Routing Concept',
    codeSnippet: `# logits = router(x)  -> (tokens, num_experts)
# top_vals, top_idx = softmax(logits).topk(k=2)
# weighted sum of only the 2 selected expert FFNs`,
    dryRunSteps: ['Only 2 of 8 experts compute FLOPs per token, cutting active compute ~4x.'],
    edgeCases: ['All-expert weights must still reside in GPU VRAM even when only 2 activate.'],
    interviewPoints: ['Tradeoff between dense 70B vs MoE 8×7B (active ~13B)? Speed vs VRAM & load-balancing complexity.'],
    miniProjectIdea: 'Implement a toy top-2 MoE router with an auxiliary load-balancing loss term.',
  },
  'aim-c-7-6': {
    keyParts: [
      { label: 'Decoding & Sampling', detail: 'Greedy (temp=0), Temperature (reshapes logits), Top-k (keep k best), Top-p nucleus (smallest set summing to p), Repetition penalty.' },
      { label: 'Emergent Limits', detail: 'Hallucination (next-token plausibility != truth), context rot ("lost in the middle"), non-determinism, knowledge cutoff.' },
      { label: 'Reasoning & Thinking Models', detail: 'Test-time compute lets models draft hidden verification chains before emitting final answers.' },
    ],
    cheatSheet: [
      'temp = 0 -> deterministic JSON/extraction/code; temp 0.7–0.9 -> creative writing',
      'Always set max_tokens explicitly to prevent runaway cost/latency',
      'Logprobs expose model token confidence for classification/calibration',
    ],
    codeLabel: 'Temperature + Top-P Nucleus Sampling',
    codeSnippet: `def sample_top_p(logits, temperature=0.7, top_p=0.9):
    if temperature <= 0:
        return int(logits.argmax())
    probs = torch.softmax(logits / temperature, dim=-1)
    sorted_p, sorted_idx = torch.sort(probs, descending=True)
    cumsum = torch.cumsum(sorted_p, dim=-1)
    sorted_p[cumsum - sorted_p > top_p] = 0.0
    sorted_p /= sorted_p.sum()
    return int(sorted_idx[torch.multinomial(sorted_p, 1)])`,
    dryRunSteps: ['Keeps the minimal top probability nucleus whose mass reaches top_p, zeroing the noisy tail.'],
    edgeCases: ['Setting BOTH high temperature and top_p=1 samples rare garbage tokens.'],
    interviewPoints: ['Difference between top-k and top-p sampling? Fixed token count vs adaptive probability mass cutoff.'],
    miniProjectIdea: 'Build an interactive sampling playground showing next-token probabilities under varying temp/top-p.',
  },
  'aim-c-7-7': {
    keyParts: [
      { label: 'Three Training Stages', detail: '1) Pretraining (next-token NTP on trillions of tokens) -> 2) SFT (instruction/response pairs) -> 3) Alignment (RLHF/PPO, DPO, GRPO).' },
      { label: 'Scaling Laws', detail: 'Chinchilla compute-optimal ≈ ~20 tokens per parameter (inference-optimal models train far longer!).' },
    ],
    cheatSheet: [
      'Pretraining builds knowledge; SFT builds instruction format; DPO/RL aligns preference & reasoning',
      'SFT masks prompt tokens with label=-100 so loss only trains assistant responses',
    ],
    codeLabel: 'DPO Loss Objective Intuition',
    codeSnippet: `# Maximize log(pi(chosen)/ref(chosen)) - log(pi(rejected)/ref(rejected))
# No separate reward model or unstable PPO loop required!`,
    dryRunSteps: ['Compares chosen vs rejected log-probability shift relative to frozen reference model.'],
    edgeCases: ['Reward hacking: over-optimizing a proxy reward degrades real helpfulness/conciseness.'],
    interviewPoints: ['Compare RLHF (PPO) vs DPO vs GRPO for post-training LLMs.'],
    miniProjectIdea: 'Calculate Chinchilla compute FLOPs (C ≈ 6ND) and VRAM requirements for 1B, 7B, and 70B models.',
  },
  'aim-c-7-8': {
    keyParts: [
      { label: 'KV Cache Mechanics', detail: 'Caches past K and V tensors during autoregressive decode to avoid O(T²) recomputation per new token.' },
      { label: 'Prefill vs Decode', detail: 'Prefill processes prompt in parallel (compute-bound, TTFT); Decode generates 1 token/step (memory-bandwidth bound, TPOT).' },
      { label: 'KV Cache Size Formula', detail: '2 × layers × kv_heads × head_dim × seq_len × batch × bytes_per_elem.' },
    ],
    cheatSheet: [
      'VRAM = Weights + KV Cache + Activations + CUDA overhead',
      'KV cache grows LINEARLY with batch_size × context_length!',
      'Prompt caching reuses identical prefix KV states across API requests',
    ],
    codeLabel: 'Exact KV Cache VRAM Calculator',
    codeSnippet: `def kv_cache_gb(layers, kv_heads, head_dim, seq_len, batch=1, bytes_elem=2):
    elems = 2 * layers * kv_heads * head_dim * seq_len * batch
    return elems * bytes_elem / (1024 ** 3)
# Llama-3 8B (32L, 8KV, 128D) @ 32k ctx, FP16 -> ~4.0 GB per request!`,
    dryRunSteps: ['Multiply 2 (K+V) × 32 layers × 8 KV heads × 128 dim × 32,768 tokens × 2 bytes = 4 GiB.'],
    edgeCases: ['Ignoring KV cache causes unexpected OOM in production under concurrent long prompts.'],
    interviewPoints: ['Why is LLM prefill compute-bound while decode is memory-bandwidth bound?'],
    miniProjectIdea: 'Benchmark decode tokens/sec with KV cache enabled vs disabled in a tiny PyTorch GPT.',
  },
  'aim-c-7-9': {
    keyParts: [
      { label: 'Build-From-Scratch Milestone', detail: 'Combine tokenizer, RoPE, causal attention, SwiGLU, KV cache, and sampling to demystify every LLM black box.' },
    ],
    cheatSheet: ['Overfit one short Shakespeare/code file cleanly before measuring validation loss'],
    codeLabel: 'Autoregressive Generate Loop Sketch',
    codeSnippet: `for _ in range(max_new_tokens):
    logits = model(idx[:, -block_size:])[:, -1, :]
    next_id = sample_top_p(logits, temperature, top_p)
    idx = torch.cat([idx, torch.tensor([[next_id]])], dim=1)`,
    dryRunSteps: ['Slices to block_size context window and appends one sampled token per step.'],
    edgeCases: ['Forgetting to stop on EOS token wastes compute generating padding/gibberish.'],
    interviewPoints: ['Walk through what happens to a single prompt string from text -> token IDs -> logits -> next token.'],
    miniProjectIdea: 'Ship a clean mini-GPT repo with attention visualization and KV-cached generation benchmarks.',
  },

  // ── Stage 8: Prompt Engineering and Context Engineering ────────────────────
  'aim-c-8-1': {
    keyParts: [
      { label: 'Clear Instruction Anatomy', detail: 'Role/context + explicit task + constraints + delimiters (XML/triple quotes) + output schema + edge-case fallback.' },
      { label: 'Prompt Versioning', detail: 'Treat prompts like production code: template files, version IDs, eval regression tests.' },
    ],
    cheatSheet: [
      'Separate untrusted user data from instructions using XML tags: <document>...</document>',
      'Explicitly tell the model what to say when evidence is missing ("I don\'t know")',
      'Show 1–3 crisp examples when tone/format matters (few-shot beats paragraphs of rules)',
    ],
    codeLabel: 'Production Delimited Prompt Template',
    codeSnippet: `PROMPT = """You classify support tickets strictly from the message.
Allowed labels: billing, bug, account, unknown.
Return ONLY valid JSON matching: {"label": "...", "reason": "..."}.
If unclear, return label "unknown".

<ticket>
{user_message}
</ticket>"""`,
    dryRunSteps: ['Clear schema + XML boundary + explicit unknown escape hatch minimizes hallucinations.'],
    edgeCases: ['Ambiguous negative constraints ("don\'t do X") often work worse than positive examples.'],
    interviewPoints: ['What makes a prompt production-grade vs a quick chat message?'],
    miniProjectIdea: 'Version 3 prompt iterations against a 30-case golden test set and log accuracy + token cost.',
  },
  'aim-c-8-2': {
    keyParts: [
      { label: 'Reasoning & Decomposition', detail: 'Few-shot prompting, prompt chaining (multi-step focused calls), self-consistency voting, plan-then-execute.' },
      { label: 'When NOT to Over-Prompt', detail: 'Don’t cram 5 complex steps into 1 giant prompt — split into smaller deterministic calls with validation between them.' },
    ],
    cheatSheet: [
      'Prompt chaining reduces error rate and makes each step independently testable',
      'Use cheaper fast models for routing/extraction and stronger models for synthesis',
    ],
    codeLabel: 'Multi-Step Prompt Chain Pattern',
    codeSnippet: `# Step 1: extract structured facts (fast model, JSON schema)
# Step 2: deterministic Python check on extracted IDs/totals
# Step 3: draft user-facing response grounded in verified facts`,
    dryRunSteps: ['Deterministic validation between LLM steps blocks hallucinated numbers early.'],
    edgeCases: ['Unbounded self-reflection loops burn tokens without new grounding info.'],
    interviewPoints: ['When is prompt chaining better than a single mega-prompt?'],
    miniProjectIdea: 'Refactor a flaky mega-prompt into a 3-stage validated chain and measure pass-rate lift.',
  },
  'aim-c-8-3': {
    keyParts: [
      { label: 'Context Budget Management', detail: 'Curate the minimum high-signal context: system rules, relevant retrieved chunks, compact history, active tool outputs.' },
      { label: 'Memory & Compression', detail: 'Sliding window + rolling summary + semantic long-term facts; place critical instructions at start & end (avoid lost-in-the-middle).' },
      { label: 'Prefix Caching', detail: 'Put static instructions/schemas FIRST and dynamic user queries LAST to maximize KV prompt cache hits.' },
    ],
    cheatSheet: [
      'Static prefix first -> dynamic tail last (cuts API cost 50–90% with caching!)',
      'Dump less, retrieve better: noisy 50k context often scores worse than crisp 4k context',
    ],
    codeLabel: 'Token-Budgeted Context Packer',
    codeSnippet: `def pack_chunks(chunks: list[str], budget_tokens: int, count_fn) -> list[str]:
    selected, used = [], 0
    for c in chunks:
        n = count_fn(c)
        if used + n > budget_tokens:
            break
        selected.append(c); used += n
    return selected`,
    dryRunSteps: ['Enforces hard budget before calling the LLM API so context limits never crash requests.'],
    edgeCases: ['Dumping raw tool JSON arrays (thousands of irrelevant fields) dilutes attention.'],
    interviewPoints: ['What is Context Engineering and how does it differ from Prompt Engineering?'],
    miniProjectIdea: 'Implement a context builder that budgets system prompt + history summary + top-K RAG chunks.',
  },
  'aim-c-8-4': {
    keyParts: [
      { label: 'Structured Outputs', detail: 'Enforce strict JSON Schema / Pydantic parsing + automatic bounded retry with validation feedback.' },
      { label: 'Resilience & Fallbacks', detail: 'Timeouts, exponential backoff on 429/5xx, secondary model fallback, deterministic guardrails, idempotency.' },
    ],
    cheatSheet: [
      'Never parse LLM JSON with raw json.loads() without try/except + schema validation',
      'Always handle refusal, truncation (finish_reason=="length"), and empty content',
    ],
    codeLabel: 'Schema-Validated LLM Output with Retry',
    codeSnippet: `from pydantic import BaseModel, ValidationError

class Summary(BaseModel):
    headline: str
    bullets: list[str]

def parse_with_validation(raw_json: str) -> Summary:
    return Summary.model_validate_json(raw_json)  # catch ValidationError to retry`,
    dryRunSteps: ['Strict type validation guarantees downstream UI/DB never crashes on missing keys.'],
    edgeCases: ['Markdown fences ```json ... ``` wrapping output when JSON mode isn’t enabled.'],
    interviewPoints: ['How do you make an LLM feature achieve 99.9% valid JSON in production?'],
    miniProjectIdea: 'Wrap an LLM call with Pydantic validation, 1 repair retry, timeout, and fallback model routing.',
  },
  'aim-c-8-5': {
    keyParts: [
      { label: 'Prompt Injection Defense', detail: 'Direct injection (user overrides) & indirect injection (poisoned web pages/PDFs/emails). Treat ALL retrieved data as untrusted.' },
      { label: 'Least Privilege & Output Checks', detail: 'Restrict tool permissions, enforce allowlists, redact PII/secrets before sending, validate outputs before executing SQL/HTML.' },
    ],
    cheatSheet: [
      'Prompting alone CANNOT fully stop prompt injection — enforce permissions in code!',
      'Never pass raw LLM output to eval(), shell exec, or unparameterized SQL',
    ],
    codeLabel: 'Safe Data Delimiting + Tool Permission Guard',
    codeSnippet: `ALLOWED_TOOLS = {"search_docs", "get_order_status"}
def dispatch_tool(name: str, args: dict):
    if name not in ALLOWED_TOOLS:
        raise PermissionError(f"Blocked tool: {name}")
    # Also verify user ownership inside the tool handler!`,
    dryRunSteps: ['Server-side allowlist + user auth check neutralizes unauthorized actions even if model is tricked.'],
    edgeCases: ['System prompt exfiltration attempts asking to "repeat instructions verbatim".'],
    interviewPoints: ['Difference between direct and indirect prompt injection — give a real RAG/email example.'],
    miniProjectIdea: 'Red-team your own RAG/agent prompt with 10 injection payloads and harden tool guards.',
  },
  'aim-c-8-6': {
    keyParts: [
      { label: 'API Mastery', detail: 'Streaming (SSE), function/tool calling, structured JSON schemas, multimodal inputs, prompt caching, batch APIs (50% cheaper offline).' },
      { label: 'Cost & Latency Tracking', detail: 'Log input_tokens, output_tokens, cached_tokens, TTFT, total latency, and model ID per call.' },
    ],
    cheatSheet: [
      'Always abort stalled streams cleanly via AbortController / timeout',
      'Use Batch API for offline evals, backfills, and summarization jobs',
    ],
    codeLabel: 'Per-Call LLM Telemetry Struct',
    codeSnippet: `usage_log = {
    "model": model_id,
    "prompt_tokens": in_tok,
    "completion_tokens": out_tok,
    "cached_tokens": cache_tok,
    "latency_ms": elapsed_ms,
    "finish_reason": reason,
}`,
    dryRunSteps: ['Enables exact per-feature unit economics and latency regression alerts.'],
    edgeCases: ['Provider rate-limit headers (retry-after) ignored during traffic spikes.'],
    interviewPoints: ['How do you reduce LLM API cost by 60%+ without hurting user quality?'],
    miniProjectIdea: 'Build a thin multi-provider LLM client wrapper with streaming, retries, caching, and cost logging.',
  },
  'aim-c-8-7': {
    keyParts: [
      { label: 'Prompt/Context Capstone', detail: 'Combine versioned prompts, token budgeting, strict Pydantic output, safety guards, and automated golden-set eval.' },
    ],
    cheatSheet: ['Ship every prompt change behind a repeatable eval script'],
    codeLabel: 'Eval Regression Gate',
    codeSnippet: `# assert pass_rate >= 0.90 and avg_cost_usd <= 0.005`,
    dryRunSteps: ['Blocks prompt regressions before merging to main.'],
    edgeCases: ['Improving 1 edge case quietly breaking 5 others without regression tests.'],
    interviewPoints: ['How do you safely deploy prompt updates in production?'],
    miniProjectIdea: 'Build a structured email/document triage app with eval suite, cost report, and injection tests.',
  },
};
