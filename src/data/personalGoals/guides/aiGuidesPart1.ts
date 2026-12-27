import type { DeepPracticeGuide } from '../deepPractice.ts';

/**
 * AI Engineer Master Curriculum — Stages 1–4 (31 sub-topics)
 * 1. Python Programming (1.1–1.8)
 * 2. Mathematics and Statistics for AI (2.1–2.7)
 * 3. Data Analysis and Data Engineering (3.1–3.8)
 * 4. Machine Learning (4.1–4.8)
 */
export const AI_GUIDES_PART1: Record<string, DeepPracticeGuide> = {
  // ── Stage 1: Python Programming ────────────────────────────────────────────
  'aim-c-1-1': {
    keyParts: [
      { label: 'Variables & Naming', detail: 'Dynamic binding to objects (names point to values); use snake_case for variables and UPPER_CASE for constants by convention.' },
      { label: 'Core Data Types', detail: 'int (arbitrary precision), float (IEEE-754 double), str (immutable UTF-8), bool (subclass of int), None (singleton null).' },
      { label: 'Type Conversion', detail: 'Explicit casts int(), float(), str(), bool(); note bool(0), bool(""), bool([]), bool(None) are False (falsy).' },
      { label: 'Operators', detail: 'Arithmetic (+, -, *, /, //, %, **), comparison (==, !=, <, >), logical (and, or, not with short-circuiting), identity (is), membership (in).' },
      { label: 'Conditionals & Loops', detail: 'if / elif / else branching; for iterates over iterables; while repeats while condition holds; break exits, continue skips, pass is a no-op.' },
      { label: 'Nested Loops', detail: 'Outer × inner iteration gives O(n·m) work; use enumerate() and zip() instead of manual index counters.' },
    ],
    cheatSheet: [
      'is checks object identity (use x is None); == checks value equality',
      '/ always returns float; // performs floor division (-3 // 2 == -2)',
      'input() always returns str — wrap in int()/float() inside try/except',
      'for ... else runs else only if the loop finished without hitting break',
    ],
    codeLabel: 'Python Control Flow & Input Validation Pattern',
    codeSnippet: `def grade_loop() -> None:
    while True:
        raw = input("Score (0-100) or 'q': ").strip()
        if raw.lower() == "q":
            break
        try:
            score = float(raw)
        except ValueError:
            print("Enter a valid number.")
            continue
        if not 0 <= score <= 100:
            print("Out of range.")
            continue
        grade = "A" if score >= 90 else "B" if score >= 80 else "C" if score >= 70 else "F"
        print(f"{score:.1f} -> {grade}")`,
    dryRunSteps: [
      'User types "abc" -> float("abc") raises ValueError -> prints message -> continue restarts loop.',
      'User types "84.5" -> passes range check -> evaluates ternary chain -> prints "84.5 -> B".',
      'User types "q" -> raw.lower() == "q" -> break exits cleanly.',
    ],
    edgeCases: [
      'Floating-point precision: 0.1 + 0.2 != 0.3 (use math.isclose() or Decimal).',
      'Chained comparison 0 <= score <= 100 is safe and idiomatic.',
      'Shadowing built-ins like list, dict, sum, or str breaks later calls.',
    ],
    interviewPoints: [
      'Difference between == and is? Value equality vs same memory object identity.',
      'Why does Python have arbitrary-precision ints while floats can overflow? ints auto-grow; floats follow IEEE-754 64-bit.',
    ],
    miniProjectIdea: 'Build an interactive CLI Expense Tracker supporting add, summary, category filter, and quit.',
  },
  'aim-c-1-2': {
    keyParts: [
      { label: 'Strings', detail: 'Immutable sequences supporting slicing s[start:stop:step], .strip(), .split(), .join(), .replace(), and f-strings.' },
      { label: 'Lists vs Tuples', detail: 'Lists are mutable dynamic arrays (O(1) amortized append); tuples are immutable, lighter, and hashable if elements are hashable.' },
      { label: 'Sets & Dicts', detail: 'Hash-table backed for average O(1) lookup, insert, delete; dicts preserve insertion order (Python 3.7+).' },
      { label: 'Comprehensions', detail: 'Concise transforms: [f(x) for x in xs if cond], {k: v for ...}, {x for x in xs}. Avoid nesting beyond 2 levels.' },
      { label: 'Mutability & Copying', detail: 'Assignment aliases the same object. copy.copy() copies only the outer container; copy.deepcopy() clones nested mutable objects.' },
    ],
    cheatSheet: [
      'list.append(x) O(1), list.insert(0, x) O(n), x in set/dict O(1) avg',
      'd.get(key, default) prevents KeyError; collections.Counter counts frequencies',
      'Only immutable/hashable objects can be dict keys or set elements',
      'a = b[:] or a.copy() is shallow — nested lists remain shared!',
    ],
    codeLabel: 'Grouping, Deduplication & Safe Copy',
    codeSnippet: `import copy
from collections import defaultdict

records = [
    {"role": "user", "tags": ["rag", "llm"]},
    {"role": "assistant", "tags": ["llm", "eval"]},
]
by_role: dict[str, list[dict]] = defaultdict(list)
for r in records:
    by_role[r["role"]].append(r)

unique_tags = {tag for r in records for tag in r["tags"]}
shallow = records.copy()
deep = copy.deepcopy(records)
shallow[0]["tags"].append("mutated")  # affects records[0]
# deep[0]["tags"] stays ["rag", "llm"]`,
    dryRunSteps: [
      'defaultdict(list) auto-creates [] on first access to "user" and "assistant".',
      'Set comprehension flattens all tags into {"rag", "llm", "eval"}.',
      'Mutating shallow[0]["tags"] mutates records[0]["tags"], proving inner list is shared.',
    ],
    edgeCases: [
      'Modifying a list while iterating skips elements — iterate over a copy or build a new list.',
      'True == 1 and hash(True) == hash(1), so {1: "a", True: "b"} has only 1 key!',
      'Using unhashable list/dict as a dict key raises TypeError.',
    ],
    interviewPoints: [
      'Why is list membership O(n) while set/dict is O(1)? Linear scan vs hash bucket lookup.',
      'Explain shallow vs deep copy with a nested dict example.',
    ],
    miniProjectIdea: 'Write a JSONL log analyzer that counts errors by service, deduplicates users, and exports a clean summary dict.',
  },
  'aim-c-1-3': {
    keyParts: [
      { label: 'Parameters & Arguments', detail: 'Positional, keyword, default values, *args (tuple of extra positionals), **kwargs (dict of extra keywords), and keyword-only args after *.' },
      { label: 'Scope (LEGB)', detail: 'Python resolves names Local -> Enclosing -> Global -> Built-in; use nonlocal / global sparingly.' },
      { label: 'Lambdas & Recursion', detail: 'Single-expression anonymous functions (great for sort keys); recursion needs a clear base case (default stack limit ~1000).' },
      { label: 'Iterators & Generators', detail: 'Functions using yield produce items lazily one at a time in O(1) memory — ideal for streaming large datasets.' },
      { label: 'Decorators', detail: 'Higher-order functions wrapping behavior (logging, timing, retry); always apply @functools.wraps(fn) to keep metadata.' },
      { label: 'Context Managers', detail: 'with protocol (__enter__/__exit__ or @contextlib.contextmanager) guarantees deterministic cleanup even on exceptions.' },
    ],
    cheatSheet: [
      'Never use mutable defaults: use def f(items=None): items = [] if items is None else items',
      '(x*x for x in xs) is a generator expression (lazy); [x*x for x in xs] allocates full list',
      '@functools.wraps(fn) preserves __name__, __doc__, and type signatures',
      '__name__ == "__main__" guards script execution on module import',
    ],
    codeLabel: 'Retry Decorator, Batch Generator & Timer Context Manager',
    codeSnippet: `import time
from functools import wraps
from contextlib import contextmanager
from typing import Iterator, TypeVar

T = TypeVar("T")

def retry(attempts: int = 3, delay: float = 0.5):
    def deco(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            for i in range(1, attempts + 1):
                try:
                    return fn(*args, **kwargs)
                except Exception:
                    if i == attempts:
                        raise
                    time.sleep(delay * i)
        return wrapper
    return deco

def batched(items: Iterator[T], size: int) -> Iterator[list[T]]:
    batch: list[T] = []
    for item in items:
        batch.append(item)
        if len(batch) == size:
            yield batch
            batch = []
    if batch:
        yield batch

@contextmanager
def timer(label: str):
    start = time.perf_counter()
    try:
        yield
    finally:
        print(f"{label}: {(time.perf_counter() - start)*1000:.1f}ms")`,
    dryRunSteps: [
      'batched(iter([1,2,3,4,5]), 2) yields [1,2], then [3,4], then remainder [5].',
      'If fn() fails twice and succeeds on attempt 3, retry sleeps 0.5s then 1.0s and returns result.',
      'timer() prints elapsed ms in finally even if the wrapped block raises.',
    ],
    edgeCases: [
      'A generator is exhausted after one full pass — call the factory again to re-iterate.',
      'Late-binding closure trap in loops: use lambda x, i=i: x + i to capture current i.',
      'Forgetting yield inside a generator returns None instead of an iterator.',
    ],
    interviewPoints: [
      'Difference between iterator and generator? Generators are a concise way to build iterators with yield and automatic state suspension.',
      'Why do mutable default arguments persist across calls? Default values are evaluated once at def time.',
    ],
    miniProjectIdea: 'Create a reusable utils package with @retry, @cache_result, streaming JSONL reader, and timer context manager.',
  },
  'aim-c-1-4': {
    keyParts: [
      { label: 'Classes & Methods', detail: 'Instance methods take self, @classmethod takes cls (alternate constructors), @staticmethod takes neither.' },
      { label: 'Four OOP Pillars', detail: 'Encapsulation (properties/private _attrs), Inheritance (is-a), Polymorphism (duck typing/protocols), Abstraction (ABC).' },
      { label: 'Composition vs Inheritance', detail: 'Prefer composition (has-a) for flexible pipelines/models; keep inheritance shallow (e.g. PyTorch nn.Module).' },
      { label: 'Dunder Protocols', detail: '__init__, __repr__, __str__, __eq__, __hash__, __len__, __getitem__, __call__, __enter__/__exit__.' },
      { label: 'Properties', detail: '@property + setter adds validation without breaking attribute-access syntax.' },
    ],
    cheatSheet: [
      'super().__init__(...) ensures cooperative multiple inheritance via MRO',
      '__repr__ is unambiguous (for devs); __str__ is user-friendly',
      'Defining __eq__ sets __hash__ = None unless you implement __hash__',
      'Class attributes are shared across all instances — mutable class attrs leak state!',
    ],
    codeLabel: 'Clean Model Class with ABC, Property & Dunder Methods',
    codeSnippet: `from abc import ABC, abstractmethod

class Embedder(ABC):
    @abstractmethod
    def embed(self, text: str) -> list[float]: ...

class MockEmbedder(Embedder):
    def __init__(self, dim: int = 4) -> None:
        self.dim = dim

    @property
    def dim(self) -> int:
        return self._dim

    @dim.setter
    def dim(self, value: int) -> None:
        if value <= 0:
            raise ValueError("dim must be positive")
        self._dim = value

    def embed(self, text: str) -> list[float]:
        return [float(len(text) % (i + 2)) for i in range(self._dim)]

    def __call__(self, text: str) -> list[float]:
        return self.embed(text)

    def __repr__(self) -> str:
        return f"MockEmbedder(dim={self._dim})"`,
    dryRunSteps: [
      'MockEmbedder(dim=0) invokes setter and raises ValueError immediately.',
      'e = MockEmbedder(4); e("hello") invokes __call__ -> embed("hello").',
      'Any class implementing embed() satisfies the Embedder interface cleanly.',
    ],
    edgeCases: [
      'Using class var `items = []` shares the same list across every instance.',
      'Deep inheritance diamonds cause confusing MRO bugs — compose components instead.',
      'Forgetting super().__init__() in PyTorch nn.Module breaks parameter registration.',
    ],
    interviewPoints: [
      'Composition vs inheritance? Composition decouples parts and avoids brittle hierarchies.',
      'How do @classmethod and @staticmethod differ? Access to cls vs plain namespaced function.',
    ],
    miniProjectIdea: 'Design a pluggable Retriever/Embedder/Chunker pipeline using ABCs and composition.',
  },
  'aim-c-1-5': {
    keyParts: [
      { label: 'pathlib & File I/O', detail: 'Use pathlib.Path for cross-platform paths and always pass encoding="utf-8" with open().' },
      { label: 'Structured Formats', detail: 'csv.DictReader/DictWriter for tabular data, json.load/dump for nested configs, JSONL for streaming records.' },
      { label: 'Exception Flow', detail: 'try (risky) -> except SpecificError (handle) -> else (runs only on success) -> finally (always cleanup).' },
      { label: 'Custom Exceptions & Logging', detail: 'Subclass Exception for domain errors; use logging module (INFO/WARNING/ERROR) instead of print() in production.' },
      { label: 'Regex (re)', detail: 'Pre-compile hot patterns with re.compile(); prefer raw strings r"..."; watch for catastrophic backtracking.' },
    ],
    cheatSheet: [
      'Catch specific exceptions — never bare `except:` (hides KeyboardInterrupt)',
      'raise NewError("ctx") from err preserves the original traceback chain',
      'Path(__file__).resolve().parent finds paths relative to the script reliably',
      'Use logging.exception(...) inside except blocks to capture full stack trace',
    ],
    codeLabel: 'Safe Path, JSON/CSV Parsing, Custom Exception & Logging',
    codeSnippet: `import json, logging
from pathlib import Path

log = logging.getLogger(__name__)

class ConfigError(RuntimeError):
    pass

def load_json_config(path: str | Path) -> dict:
    p = Path(path)
    try:
        text = p.read_text(encoding="utf-8")
        return json.loads(text)
    except FileNotFoundError as exc:
        raise ConfigError(f"Missing config: {p}") from exc
    except json.JSONDecodeError as exc:
        log.error("Invalid JSON in %s at line %d", p, exc.lineno)
        raise ConfigError(f"Corrupt JSON: {p}") from exc`,
    dryRunSteps: [
      'Missing file -> raises ConfigError chained to FileNotFoundError.',
      'Malformed JSON -> logs line number and raises ConfigError with root cause.',
      'Valid UTF-8 JSON -> returns parsed dictionary cleanly.',
    ],
    edgeCases: [
      'Windows default encoding is cp1252 — always specify encoding="utf-8".',
      'CSV newline="" is required with csv.writer to avoid blank lines on Windows.',
      'Swallowing exceptions silently hides corrupted pipeline outputs.',
    ],
    interviewPoints: [
      'Purpose of else in try/except/else/finally? Runs code that must execute only when try succeeded without widening the try block.',
      'Why prefer pathlib over os.path? Object-oriented, cleaner joins with /, and cross-platform consistency.',
    ],
    miniProjectIdea: 'Build a CSV-to-JSONL validator that logs malformed rows, applies regex scrubbing, and writes a clean audit report.',
  },
  'aim-c-1-6': {
    keyParts: [
      { label: 'Type Hints, Dataclasses & Enums', detail: 'Static clarity via typing + mypy/pyright; @dataclass removes boilerplate; Enum replaces magic strings.' },
      { label: 'Concurrency Models', detail: 'asyncio for high-concurrency I/O (API calls); threading for blocking I/O (GIL-limited); multiprocessing for CPU-bound work.' },
      { label: 'Memory & GC', detail: 'Reference counting frees objects immediately; cyclic GC collects reference cycles; __slots__ reduces per-instance RAM.' },
      { label: 'Performance Optimization', detail: 'Profile first (cProfile, line_profiler); vectorize loops in NumPy; use generators and dict/set lookups.' },
      { label: 'Environments & Structure', detail: 'Isolate deps with venv/uv/poetry; pin versions; organize code under src/ with pyproject.toml and tests/.' },
    ],
    cheatSheet: [
      'I/O-bound (HTTP, DB, LLM APIs) -> asyncio or ThreadPoolExecutor',
      'CPU-bound (parsing, math) -> ProcessPoolExecutor or NumPy/C extensions',
      'Always bound async concurrency with asyncio.Semaphore(max_parallel)',
      'Profile before optimizing — algorithmic fixes beat micro-tweaks 100x',
    ],
    codeLabel: 'Rate-Limited Async Batch Execution + Dataclass',
    codeSnippet: `import asyncio
from dataclasses import dataclass
from enum import Enum

class Status(Enum):
    OK = "ok"
    FAILED = "failed"

@dataclass(frozen=True, slots=True)
class Result:
    item: str
    status: Status

async def process_all(items: list[str], limit: int = 5) -> list[Result]:
    sem = asyncio.Semaphore(limit)
    async def worker(item: str) -> Result:
        async with sem:
            await asyncio.sleep(0.05)  # simulated async API call
            return Result(item=item, status=Status.OK)
    return await asyncio.gather(*(worker(i) for i in items))`,
    dryRunSteps: [
      'Creates coroutines for all items, bounded by Semaphore(5).',
      'At most 5 network requests are in flight simultaneously.',
      'asyncio.gather returns immutable, memory-compact Result dataclasses.',
    ],
    edgeCases: [
      'Calling blocking time.sleep() or requests.get() inside async def stalls the entire event loop.',
      'Mutable default field in @dataclass raises ValueError — use field(default_factory=list).',
      'Unbounded gather(10_000 tasks) triggers HTTP 429 rate limits and socket exhaustion.',
    ],
    interviewPoints: [
      'What is the GIL and how do you bypass it? Global Interpreter Lock limits one Python bytecode thread at a time; use multiprocessing or C-releasing libs (NumPy/PyTorch).',
      'When would you pick asyncio over threads? Thousands of lightweight concurrent network sockets with minimal memory overhead.',
    ],
    miniProjectIdea: 'Write an async URL/API health checker using httpx + asyncio.Semaphore and compare latency vs sequential execution.',
  },
  'aim-c-1-7': {
    keyParts: [
      { label: 'Numerical & Tabular Stack', detail: 'NumPy (ndarrays, vectorization), Pandas (DataFrames, groupby/joins), SciPy (stats, optimization, sparse).' },
      { label: 'Visualization Stack', detail: 'Matplotlib (low-level control), Seaborn (statistical plots built on Matplotlib).' },
      { label: 'ML & DL Core', detail: 'Scikit-learn (unified fit/transform/predict API), PyTorch (tensors, autograd, GPU training).' },
      { label: 'API & Validation', detail: 'requests/httpx (HTTP clients with timeouts/retries) and Pydantic v2 (runtime schema validation).' },
    ],
    cheatSheet: [
      'requests.get(url, timeout=10) — ALWAYS set timeouts to avoid hanging jobs',
      'Use Pydantic BaseModel to validate LLM JSON outputs and API configs',
      'Prefer Scikit-learn Pipeline to prevent train/test data leakage',
      'Use torch.inference_mode() during PyTorch evaluation for speed & RAM',
    ],
    codeLabel: 'Typed API Response Validation with Pydantic + Requests',
    codeSnippet: `import requests
from pydantic import BaseModel, Field

class PredictionResponse(BaseModel):
    label: str
    confidence: float = Field(ge=0.0, le=1.0)

def fetch_prediction(url: str, text: str) -> PredictionResponse:
    resp = requests.post(url, json={"text": text}, timeout=(5, 15))
    resp.raise_for_status()
    return PredictionResponse.model_validate(resp.json())`,
    dryRunSteps: [
      'Sends POST with 5s connect / 15s read timeout.',
      'raise_for_status() turns HTTP 4xx/5xx into an explicit HTTPError.',
      'model_validate() checks types and enforces 0 <= confidence <= 1.',
    ],
    edgeCases: [
      'Calling requests without timeout can hang worker processes indefinitely.',
      'Pydantic v1 (.parse_obj/.dict) vs v2 (.model_validate/.model_dump) API mismatch.',
      'Mixing NumPy float64 arrays directly into PyTorch models expecting float32.',
    ],
    interviewPoints: [
      'Why combine Pydantic with AI/LLM apps? Enforces strict structured outputs before downstream code runs.',
      'Why does NumPy beat pure Python loops? Contiguous C memory buffers + SIMD vectorization without per-item interpreter overhead.',
    ],
    miniProjectIdea: 'Fetch public JSON data, validate with Pydantic, summarize with Pandas, plot with Seaborn, and train a baseline sklearn model.',
  },
  'aim-c-1-8': {
    keyParts: [
      { label: 'CLI Apps', detail: 'Use argparse/typer for flags, subcommands, exit codes, and --help docs.' },
      { label: 'File & Data Automation', detail: 'Batch process CSV/JSON/text directories cleanly with pathlib, progress logs, and idempotent output paths.' },
      { label: 'API Integration', detail: 'Handle env-var secrets, timeouts, exponential backoff retries, pagination, and rate limits.' },
      { label: 'Project Hygiene', detail: 'Include README, requirements/pyproject.toml, .env.example, structured src/ layout, and pytest smoke tests.' },
    ],
    cheatSheet: [
      'Never commit API keys — load from os.environ / python-dotenv',
      'Make scripts idempotent so re-running does not corrupt or duplicate output',
      'Return non-zero exit codes on failure so CI/cron detects errors',
      'Separate pure business logic from CLI/IO wrappers for easy testing',
    ],
    codeLabel: 'Clean Argparse CLI Entrypoint Pattern',
    codeSnippet: `import argparse, sys
from pathlib import Path

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Clean dataset files")
    parser.add_argument("input", type=Path, help="Input CSV/JSONL path")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if not args.input.exists():
        print(f"Not found: {args.input}", file=sys.stderr)
        return 1
    print(f"Ready to process {args.input} (dry_run={args.dry_run})")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())`,
    dryRunSteps: [
      'Running with missing file prints to stderr and returns exit code 1.',
      'Running with --dry-run previews operations safely without modifying files.',
    ],
    edgeCases: [
      'Hardcoding relative paths breaks when invoked from a different working directory.',
      'Leaving partial corrupted files when a batch script fails mid-write (write temp then rename).',
    ],
    interviewPoints: [
      'How do you make a data automation script production-safe? Idempotency, atomic writes, structured logs, exit codes, and automated tests.',
    ],
    miniProjectIdea: 'Ship a CLI tool that fetches an API dataset, validates schema, cleans duplicates, and saves partitioned JSONL + summary stats.',
  },

  // ── Stage 2: Mathematics and Statistics for AI ─────────────────────────────
  'aim-c-2-1': {
    keyParts: [
      { label: 'Vectors, Matrices & Ops', detail: 'Matrix multiplication A(m×k) @ B(k×n) -> (m×n); transpose (AB)^T = B^T A^T; identity I; inverse A⁻¹ exists iff det(A) != 0.' },
      { label: 'Dot vs Cross Product', detail: 'Dot product measures alignment/projection (cosine similarity = a·b / ||a||||b||); cross product gives perpendicular 3D vector.' },
      { label: 'Vector Spaces & Linear Maps', detail: 'Span, linear independence, basis, rank, nullspace; every matrix represents a linear transformation.' },
      { label: 'Eigenvalues & SVD', detail: 'Av = λv finds invariant directions (PCA covariance); SVD A = UΣV^T works on ANY rectangular matrix (LoRA, compression, LSI).' },
      { label: 'Norms & Distances', detail: 'L1 (Manhattan, sparse), L2 (Euclidean, MSE/ridge), L∞ (max abs), cosine distance for high-dim embeddings.' },
    ],
    cheatSheet: [
      'Cosine similarity = (a · b) / (||a||₂ · ||b||₂) in [-1, 1]',
      'Matrix multiply complexity: (m×k)(k×n) takes O(m·k·n) FLOPs',
      'Rank-r LoRA approximation: ΔW ≈ B(d×r) @ A(r×d) saves parameters when r << d',
      'Orthogonal matrix Q satisfies Q^T Q = I (preserves norms and angles)',
    ],
    codeLabel: 'NumPy Dot Product, Cosine Similarity & SVD',
    codeSnippet: `import numpy as np

A = np.array([[3.0, 1.0], [1.0, 3.0]])
eigvals, eigvecs = np.linalg.eigh(A)  # symmetric -> real eigenvalues

U, S, Vt = np.linalg.svd(A, full_matrices=False)
rank1 = np.outer(U[:, 0] * S[0], Vt[0, :])

def cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    denom = np.linalg.norm(a) * np.linalg.norm(b)
    return float(np.dot(a, b) / (denom + 1e-12))`,
    dryRunSteps: [
      'Symmetric A=[[3,1],[1,3]] yields eigenvalues [2, 4] and orthogonal eigenvectors.',
      'SVD reconstructs A = U @ diag(S) @ Vt; keeping top-1 singular value gives best rank-1 approximation.',
    ],
    edgeCases: [
      'Zero vector in cosine similarity causes division by zero without epsilon.',
      'Singular/near-singular matrices make np.linalg.inv unstable — use np.linalg.solve.',
    ],
    interviewPoints: [
      'Why does PCA rely on eigenvalues/SVD? Top singular vectors capture directions of maximum variance.',
      'How does SVD relate to LoRA fine-tuning? Low-rank matrices decompose large weight updates into two small factors.',
    ],
    miniProjectIdea: 'Compress a grayscale image using truncated SVD and plot reconstruction error vs rank k.',
  },
  'aim-c-2-2': {
    keyParts: [
      { label: 'Limits, Continuity & Derivatives', detail: 'Derivative f′(x) measures instantaneous slope/sensitivity; required for smooth optimization.' },
      { label: 'Partial Derivatives & Gradient', detail: '∇f holds partial derivatives wrt every parameter and points in the steepest ascent direction.' },
      { label: 'Chain Rule & Comp. Graphs', detail: 'Backpropagation applies reverse-mode chain rule across a directed acyclic graph of ops.' },
      { label: 'Jacobian & Hessian', detail: 'Jacobian = matrix of first derivatives for vector outputs; Hessian = matrix of second derivatives measuring curvature.' },
      { label: 'Integration', detail: 'Area under PDFs (expectations, marginal probabilities) and AUC curves.' },
    ],
    cheatSheet: [
      'd/dx(x^n) = n·x^(n-1); d/dx(e^x) = e^x; d/dx(ln x) = 1/x',
      'Chain rule: dL/dx = (dL/dy) · (dy/dx)',
      'Sigmoid derivative: σ′(x) = σ(x)(1 - σ(x)) (max 0.25 -> vanishing gradients!)',
      'Gradient step to minimize L: θ ← θ - η · ∇_θ L',
    ],
    codeLabel: 'Numerical Gradient Check vs Analytical Derivative',
    codeSnippet: `import numpy as np

def f(x: float) -> float:
    return (x ** 3) - 3 * x + 1

def grad_exact(x: float) -> float:
    return 3 * (x ** 2) - 3

def grad_numeric(x: float, eps: float = 1e-6) -> float:
    return (f(x + eps) - f(x - eps)) / (2 * eps)

x = 2.0
print("exact:", grad_exact(x), "numeric:", round(grad_numeric(x), 8))`,
    dryRunSteps: [
      'At x=2.0, exact slope is 3*(4)-3 = 9.0.',
      'Central difference cancels O(eps²) error term, matching 9.0 tightly.',
    ],
    edgeCases: [
      'ReLU has non-differentiable kink at 0 (autograd uses subgradient 0).',
      'One-sided finite difference has larger error than central difference.',
    ],
    interviewPoints: [
      'Why reverse-mode autodiff (backprop) instead of forward-mode in DL? Scalar loss + millions of params makes reverse-mode vastly cheaper.',
      'What does the Hessian tell you? Positive-definite -> local minimum; negative -> maximum; mixed signs -> saddle point.',
    ],
    miniProjectIdea: 'Build a tiny scalar Value autograd class (micrograd-style) supporting +, *, tanh, and .backward().',
  },
  'aim-c-2-3': {
    keyParts: [
      { label: 'Core Rules & Conditional Prob', detail: 'P(A|B) = P(A∩B)/P(B); independent iff P(A∩B) = P(A)P(B); law of total probability.' },
      { label: 'Bayes Theorem', detail: 'P(H|D) = P(D|H)P(H) / P(D) updates prior belief using likelihood of observed data.' },
      { label: 'Distributions & Random Variables', detail: 'Discrete PMF vs continuous PDF; Bernoulli, Binomial, Normal, Categorical (softmax outputs).' },
      { label: 'Moments & Relationships', detail: 'E[X], Var(X) = E[X²] - E[X]², Std = √Var, Cov(X,Y), Pearson Corr ∈ [-1, 1].' },
    ],
    cheatSheet: [
      'Bayes: Posterior ∝ Likelihood × Prior',
      'Var(aX + b) = a² · Var(X); E[aX + b] = a·E[X] + b',
      'Sum of independent random variables: variances ADD, stds add in quadrature',
      'Correlation = 0 does NOT imply independence (only zero linear relation)',
    ],
    codeLabel: 'Bayes Theorem Medical Test / Classifier Example',
    codeSnippet: `def bayes_posterior(prior: float, sensitivity: float, false_pos_rate: float) -> float:
    evidence = sensitivity * prior + false_pos_rate * (1 - prior)
    return (sensitivity * prior) / evidence

# Rare condition (1%), 99% TPR, 5% FPR
p = bayes_posterior(0.01, 0.99, 0.05)
print(f"P(true positive | test+) = {p:.3f}")  # ~0.167!`,
    dryRunSteps: [
      'True positives: 0.99 * 0.01 = 0.0099.',
      'False positives: 0.05 * 0.99 = 0.0495.',
      'Posterior = 0.0099 / (0.0099 + 0.0495) ≈ 16.7% (base-rate fallacy!).',
    ],
    edgeCases: [
      'Ignoring class imbalance/base rate causes huge overestimation of precision.',
      'Multiplying tiny probabilities underflows — always sum log-probabilities!',
    ],
    interviewPoints: [
      'Explain the base-rate fallacy using a 1% prevalence spam/fraud detector.',
      'Why does correlation not equal causation or even independence?',
    ],
    miniProjectIdea: 'Implement a Naive Bayes text classifier in log-probability space from scratch.',
  },
  'aim-c-2-4': {
    keyParts: [
      { label: 'Descriptive Stats', detail: 'Mean (sensitive to outliers), median (robust), mode, variance (ddof=1 sample vs 0 population), IQR.' },
      { label: 'Key Distributions', detail: 'Normal (bell curve), Binomial (k successes in n trials), Bernoulli (single flip), Poisson (rare counts per interval).' },
      { label: 'CLT & Confidence Intervals', detail: 'Sample mean approaches Normal(μ, σ/√n) as n grows regardless of underlying skew; 95% CI ≈ x̄ ± 1.96·(s/√n).' },
      { label: 'Hypothesis Testing', detail: 'Null H0 vs Alt H1, test statistic, p-value (prob of data assuming H0 true), Type I (α false positive) vs Type II (β false negative) errors.' },
      { label: 'Regression & Correlation', detail: 'R² measures variance explained; check residuals and statistical significance vs practical effect size.' },
    ],
    cheatSheet: [
      'p-value is P(data this extreme | H0 true) — NOT P(H0 is true)!',
      'Standard error = s / √n (halving error requires 4x sample size)',
      'Always report effect size + CI alongside p-values',
      'Multiple testing inflates false positives — apply Bonferroni/FDR correction',
    ],
    codeLabel: 'Two-Sample A/B Test with SciPy',
    codeSnippet: `import numpy as np
from scipy import stats

rng = np.random.default_rng(42)
control = rng.normal(0.10, 0.03, size=200)
variant = rng.normal(0.115, 0.03, size=200)
t_stat, p_val = stats.ttest_ind(variant, control, equal_var=False)  # Welch
print(f"diff={variant.mean()-control.mean():.4f}, t={t_stat:.2f}, p={p_val:.4g}")`,
    dryRunSteps: [
      'Welch t-test relaxes equal-variance assumption between groups.',
      'Computes t-statistic and two-sided p-value for difference in means.',
    ],
    edgeCases: [
      'Peeking at A/B test results daily and stopping early inflates Type I error.',
      'With huge n, tiny meaningless effects yield p < 0.001 — check practical lift.',
    ],
    interviewPoints: [
      'What is a p-value in plain English? Probability of observing a result at least as extreme if there were truly no effect.',
      'How do you size an A/B test? Power (1-β), significance α, baseline rate, and minimum detectable effect (MDE).',
    ],
    miniProjectIdea: 'Simulate the Central Limit Theorem from a skewed exponential distribution and verify 95% CI coverage over 1,000 trials.',
  },
  'aim-c-2-5': {
    keyParts: [
      { label: 'Objective & Loss Landscapes', detail: 'Convex losses (linear/log reg) have unique global min; neural nets are non-convex with saddle points.' },
      { label: 'GD Variants', detail: 'Batch GD (exact, slow), SGD (noisy, escapes saddles), Mini-batch GD (GPU-optimal compromise).' },
      { label: 'Momentum, RMSprop & Adam', detail: 'Momentum smooths velocity; RMSprop adapts step per coord via squared grads; Adam combines both + bias correction.' },
      { label: 'Learning Rate & Regularization', detail: 'LR controls step size (warmup + cosine decay); L1 induces sparsity, L2/weight decay shrinks weights.' },
    ],
    cheatSheet: [
      'Adam update: m = β1·m+(1-β1)g, v = β2·v+(1-β2)g², θ -= lr · m̂ / (√v̂ + ε)',
      'AdamW decouples weight decay from adaptive scaling (standard for LLMs)',
      'Too high LR -> loss diverges/NaN; too low LR -> crawls or stalls',
      'L2 penalty = (λ/2)||w||²; L1 penalty = λ||w||₁',
    ],
    codeLabel: 'Mini-Batch Adam Optimizer from Scratch (NumPy)',
    codeSnippet: `import numpy as np

def adam_step(w, g, m, v, t, lr=1e-2, b1=0.9, b2=0.999, eps=1e-8):
    m = b1 * m + (1 - b1) * g
    v = b2 * v + (1 - b2) * (g ** 2)
    m_hat = m / (1 - b1 ** t)
    v_hat = v / (1 - b2 ** t)
    w = w - lr * m_hat / (np.sqrt(v_hat) + eps)
    return w, m, v`,
    dryRunSteps: [
      'Step t=1 boosts m and v via bias correction (1 - b^t) to avoid tiny initial steps.',
      'Parameters with large oscillating gradients get scaled down by √v_hat.',
    ],
    edgeCases: [
      'Forgetting zero_grad() accumulates gradients across batches unintentionally.',
      'Exploding gradients in deep nets need gradient clipping (clip_grad_norm_).',
    ],
    interviewPoints: [
      'Why AdamW over Adam? Decoupled weight decay properly regularizes weights independently of adaptive variance scaling.',
      'Compare L1 vs L2 regularization geometrically and in feature selection.',
    ],
    miniProjectIdea: 'Visualize GD, Momentum, RMSprop, and Adam trajectories on the Rosenbrock banana function.',
  },
  'aim-c-2-6': {
    keyParts: [
      { label: 'Entropy H(P)', detail: 'Average surprise/uncertainty in bits (log2) or nats (ln): H(P) = -Σ p log p.' },
      { label: 'Cross-Entropy H(P, Q)', detail: 'Cost of encoding true distribution P with predicted distribution Q: -Σ p log q = H(P) + D_KL(P||Q).' },
      { label: 'KL Divergence', detail: 'Asymmetric divergence D_KL(P||Q) >= 0; forward KL is mode-covering, reverse KL is mode-seeking.' },
      { label: 'Mutual Info & Perplexity', detail: 'MI measures shared info between variables; Perplexity = exp(cross-entropy) is effective branching factor in LLMs.' },
    ],
    cheatSheet: [
      'Cross-entropy = Entropy + KL divergence (minimizing CE minimizes KL)',
      'KL(P||Q) != KL(Q||P) — never assume symmetry!',
      'Uniform over V vocab tokens -> H = ln(V), Perplexity = V',
      'Clamp q >= 1e-12 before taking log(q) to avoid NaN/Inf',
    ],
    codeLabel: 'Entropy, Cross-Entropy, KL & Perplexity in NumPy',
    codeSnippet: `import numpy as np

def entropy(p: np.ndarray) -> float:
    p = np.clip(p, 1e-12, 1.0)
    return float(-np.sum(p * np.log(p)))

def cross_entropy(p: np.ndarray, q: np.ndarray) -> float:
    q = np.clip(q, 1e-12, 1.0)
    return float(-np.sum(p * np.log(q)))

p = np.array([1.0, 0.0, 0.0])
q = np.array([0.7, 0.2, 0.1])
ce = cross_entropy(p, q)
print(f"CE={ce:.4f}, Perplexity={np.exp(ce):.2f}")`,
    dryRunSteps: [
      'One-hot true label p=[1,0,0] picks -ln(0.7) ≈ 0.357 nats.',
      'Perplexity = exp(0.357) ≈ 1.43 effective choices.',
    ],
    edgeCases: [
      'Passing raw logits instead of probabilities (or vice versa) breaks CE loss.',
      'D_KL explodes to +∞ if q=0 where p>0.',
    ],
    interviewPoints: [
      'What does a perplexity of 10 mean for an LLM? As uncertain as rolling a fair 10-sided die per token on average.',
      'Why is cross-entropy used over MSE for classification? Better gradient signal when softmax saturates.',
    ],
    miniProjectIdea: 'Build a tiny bigram character LM and compare perplexity on in-domain vs out-of-domain text.',
  },
  'aim-c-2-7': {
    keyParts: [
      { label: 'Matrix Workbench', detail: 'Translate dot products, projections, covariance matrices, and SVD cleanly into vectorized NumPy code.' },
      { label: 'Visual Verification', detail: 'Plot tangent lines, contour maps, and optimizer paths to build intuition beyond algebra.' },
      { label: 'Statistical Validation', detail: 'Verify empirical histograms against theoretical PDFs and compute bootstrap confidence intervals.' },
    ],
    cheatSheet: [
      'Always verify matrix shapes with assertions/comments: # (B, T, D)',
      'Fix random seeds (np.random.default_rng(42)) for reproducible plots',
      'Compare numerical derivatives against analytical formulas to catch bugs',
    ],
    codeLabel: 'OLS Linear Regression via Normal Equation vs Gradient Descent',
    codeSnippet: `import numpy as np

rng = np.random.default_rng(0)
X = np.c_[np.ones(100), rng.normal(size=100)]
y = 3.0 + 2.5 * X[:, 1] + rng.normal(scale=0.3, size=100)

w_closed = np.linalg.lstsq(X, y, rcond=None)[0]
w_gd = np.zeros(2)
for _ in range(500):
    grad = (2 / len(y)) * X.T @ (X @ w_gd - y)
    w_gd -= 0.05 * grad
print("closed:", w_closed.round(3), "gd:", w_gd.round(3))`,
    dryRunSteps: [
      'True weights are [3.0, 2.5] plus Gaussian noise.',
      'Both lstsq and 500 GD steps converge to the same parameter vector.',
    ],
    edgeCases: [
      'Collinear columns make X^T X singular — prefer lstsq / SVD over explicit inv.',
    ],
    interviewPoints: [
      'When to use closed-form normal equation vs SGD? Closed-form works for small d (<10k); SGD scales to millions of features and streaming data.',
    ],
    miniProjectIdea: 'Create a single Jupyter notebook demonstrating SVD image compression, gradient descent contour plots, and Bayes updates.',
  },

  // ── Stage 3: Data Analysis and Data Engineering ────────────────────────────
  'aim-c-3-1': {
    keyParts: [
      { label: 'Data Structures', detail: 'Structured (SQL tables), semi-structured (JSON, XML, logs), unstructured (text, images, audio, video).' },
      { label: 'Feature Types', detail: 'Numerical (discrete counts vs continuous measures) and categorical (nominal vs ordinal).' },
      { label: 'Storage Formats', detail: 'CSV (human-readable, slow, no types), JSON/JSONL (nested/streaming), Parquet (columnar, compressed, typed, fast scans).' },
      { label: 'Collection Ethics', detail: 'Track provenance, PII sensitivity, licensing, and schema contracts at ingestion.' },
    ],
    cheatSheet: [
      'Analytical scans -> Parquet (10x smaller & faster than CSV)',
      'Streaming LLM datasets / logs -> JSONL (one JSON object per line)',
      'Never encode nominal categories as integers without noting non-order',
    ],
    codeLabel: 'Compare CSV vs Parquet Size & Load Schema',
    codeSnippet: `import pandas as pd

df = pd.DataFrame({
    "id": range(10_000),
    "category": ["rag", "eval", "agent", "ops"] * 2500,
    "latency_ms": [12.5, 48.2, 105.0, 19.3] * 2500,
})
df["category"] = df["category"].astype("category")
df.to_parquet("metrics.parquet", index=False)
loaded = pd.read_parquet("metrics.parquet", columns=["category", "latency_ms"])`,
    dryRunSteps: [
      'Parquet stores column types and supports projection pushdown (reads only needed columns).',
    ],
    edgeCases: [
      'CSV strips leading zeros (ZIP codes) and loses timezone/dtype info.',
    ],
    interviewPoints: [
      'Why is Parquet faster than CSV for analytics? Columnar layout compresses repeated values and skips irrelevant columns.',
    ],
    miniProjectIdea: 'Benchmark file size and query latency for CSV vs JSONL vs Parquet on a 100k-row dataset.',
  },
  'aim-c-3-2': {
    keyParts: [
      { label: 'Arrays & Memory', detail: 'Homogeneous contiguous typed buffers (ndarray) with shape, dtype, strides.' },
      { label: 'Indexing & Slicing', detail: 'Basic slices return zero-copy views; fancy/boolean indexing returns copies.' },
      { label: 'Broadcasting', detail: 'Align trailing dims; dims match if equal or 1 (e.g. (B, D) + (D,)).' },
      { label: 'Vectorization & Axis Ops', detail: 'Replace Python loops with ufuncs and reductions (axis=0 collapses rows, axis=1 collapses cols).' },
    ],
    cheatSheet: [
      'a.reshape(-1, 1) infers row count automatically',
      'a.sum(axis=1, keepdims=True) preserves shape for clean division/softmax',
      'Use @ for matrix multiply; * is element-wise multiply!',
    ],
    codeLabel: 'Vectorized Row-Wise Softmax & Pairwise L2 Distance',
    codeSnippet: `import numpy as np

def softmax(x: np.ndarray) -> np.ndarray:
    shifted = x - x.max(axis=-1, keepdims=True)
    exp = np.exp(shifted)
    return exp / exp.sum(axis=-1, keepdims=True)

# Pairwise distances via broadcasting: (N, D) vs (M, D) -> (N, M)
def pairwise_l2(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    a2 = np.sum(a ** 2, axis=1, keepdims=True)
    b2 = np.sum(b ** 2, axis=1, keepdims=True).T
    return np.sqrt(np.maximum(a2 + b2 - 2 * a @ b.T, 0.0))`,
    dryRunSteps: [
      'Subtracting max per row keeps exp() numerically safe (no overflow for large logits).',
      'Expansion ||a-b||² = ||a||² + ||b||² - 2a·b computes all pairs with one GEMM.',
    ],
    edgeCases: [
      'Floating error can make a2+b2-2ab = -1e-15 — clamp at 0 before sqrt.',
      'Mutating a basic slice mutates the parent array silently.',
    ],
    interviewPoints: [
      'Explain NumPy broadcasting rules with an example.',
      'Difference between a view and a copy in NumPy?',
    ],
    miniProjectIdea: 'Implement vectorized k-NN classification on synthetic 2D clusters using zero Python loops.',
  },
  'aim-c-3-3': {
    keyParts: [
      { label: 'Series & DataFrames', detail: 'Labeled 1D/2D tabular structures; use .loc (label-based) and .iloc (position-based).' },
      { label: 'Cleaning & Transforms', detail: 'isna/fillna/dropna, drop_duplicates, assign, vectorized str/dt accessors.' },
      { label: 'GroupBy & Aggregations', detail: 'Split-Apply-Combine using .groupby(...).agg(...), named aggregations, and .transform() to broadcast back.' },
      { label: 'Merges & Joins', detail: 'pd.merge(how="left"|"inner"|"outer", validate="one_to_many") catches silent join blowups.' },
      { label: 'Time Series', detail: 'DatetimeIndex, .resample("1D"), .rolling(7).mean(), .shift() for lag features.' },
    ],
    cheatSheet: [
      'Always use .loc[mask, col] = val to avoid SettingWithCopyWarning',
      'validate="many_to_one" in pd.merge catches accidental duplicate keys',
      'Use df.memory_usage(deep=True) before loading multi-GB CSVs',
      'Never use .iterrows() for large tables — vectorize or use Polars/DuckDB',
    ],
    codeLabel: 'GroupBy Named Agg, Safe Merge & Rolling Metrics',
    codeSnippet: `import pandas as pd

orders = pd.DataFrame({
    "date": pd.to_datetime(["2025-01-01", "2025-01-01", "2025-01-02"]),
    "user_id": [1, 2, 1],
    "amount": [40.0, 25.0, 60.0],
})
summary = (
    orders.groupby("user_id", as_index=False)
    .agg(total=("amount", "sum"), orders=("amount", "count"))
)
daily = orders.set_index("date")["amount"].resample("D").sum()
rolling_7d = daily.rolling(7, min_periods=1).mean()`,
    dryRunSteps: [
      'user 1 -> total=100, orders=2; user 2 -> total=25, orders=1.',
      'resample("D").sum() fills continuous daily index.',
    ],
    edgeCases: [
      'Merging on non-unique keys creates Cartesian row multiplication.',
      'NaN values silently disappear in groupby keys unless dropna=False.',
    ],
    interviewPoints: [
      'Difference between .loc and .iloc? Label-based (inclusive slice stop) vs integer position-based (exclusive stop).',
      'How do you handle a 20GB CSV when RAM is 8GB? Chunked reading, Parquet conversion, DuckDB, or Polars lazy scan.',
    ],
    miniProjectIdea: 'Analyze an e-commerce CSV to compute monthly revenue, cohort retention, and top-performing categories.',
  },
  'aim-c-3-4': {
    keyParts: [
      { label: 'Missing Data', detail: 'Diagnose MCAR/MAR/MNAR; impute with median/mode/indicator column or drop only when safe.' },
      { label: 'Outliers & Duplicates', detail: 'Detect via IQR (Q1-1.5·IQR, Q3+1.5·IQR), z-score, or domain bounds; deduplicate using canonical keys.' },
      { label: 'Encoding & Scaling', detail: 'One-hot for nominal, ordinal for ordered; StandardScaler (z-score) vs MinMaxScaler vs RobustScaler (outlier-safe).' },
      { label: 'Leakage-Free Pipelines', detail: 'Fit all imputers/scalers/encoders strictly on training folds inside sklearn ColumnTransformer/Pipeline.' },
    ],
    cheatSheet: [
      'Tree models (RF/XGBoost) do NOT require feature scaling',
      'Linear, SVM, k-NN, and Neural Nets DO require feature scaling',
      'Always keep a missingness indicator flag when missingness is informative',
      'Drop high-leakage columns created after the prediction timestamp',
    ],
    codeLabel: 'Leakage-Free ColumnTransformer Preprocessing Pipeline',
    codeSnippet: `from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

num_cols = ["age", "income"]
cat_cols = ["country", "plan"]

preprocessor = ColumnTransformer([
    ("num", Pipeline([("imp", SimpleImputer(strategy="median")), ("sc", StandardScaler())]), num_cols),
    ("cat", Pipeline([("imp", SimpleImputer(strategy="most_frequent")), ("ohe", OneHotEncoder(handle_unknown="ignore"))]), cat_cols),
])`,
    dryRunSteps: [
      'preprocessor.fit(X_train) learns medians, means, stds, and categories only from train.',
      'handle_unknown="ignore" prevents crashes when unseen categories appear in prod.',
    ],
    edgeCases: [
      'Computing global mean/scaler before train-test split leaks test distribution.',
    ],
    interviewPoints: [
      'When to prefer RobustScaler over StandardScaler? Skewed distributions with heavy outliers.',
      'What happens if unseen categories appear in production? handle_unknown="ignore" or frequency bucketing.',
    ],
    miniProjectIdea: 'Build an automated data-cleaning pipeline with schema validation, IQR capping, and preprocessing serialization.',
  },
  'aim-c-3-5': {
    keyParts: [
      { label: 'Chart Selection', detail: 'Histogram/KDE (distribution), Box/Violin (spread & outliers), Scatter (relationship), Line (time trend), Bar (categories), Heatmap (correlation).' },
      { label: 'EDA Discipline', detail: 'Inspect shape, missingness, target balance, correlations, skewness, and data anomalies before modeling.' },
      { label: 'Clarity & Design', detail: 'Label axes with units, start bar charts at zero, avoid misleading dual axes, highlight the key insight in the title.' },
    ],
    cheatSheet: [
      'Never judge correlation solely by r — plot scatter to detect nonlinear patterns',
      'Check class balance visually first on every classification task',
      'Use log-scaled axes for heavy-tailed metrics (revenue, latency, word counts)',
    ],
    codeLabel: 'Clean Correlation Heatmap & Distribution Check',
    codeSnippet: `import matplotlib.pyplot as plt
import seaborn as sns

def plot_eda(df, target_col: str):
    fig, axes = plt.subplots(1, 2, figsize=(11, 4))
    sns.histplot(df[target_col], kde=True, ax=axes[0])
    axes[0].set_title(f"Distribution of {target_col}")
    corr = df.select_dtypes("number").corr()
    sns.heatmap(corr, annot=True, fmt=".2f", cmap="coolwarm", center=0, ax=axes[1])
    axes[1].set_title("Numeric Correlation Matrix")
    plt.tight_layout()
    return fig`,
    dryRunSteps: [
      'Plots target distribution alongside centered correlation heatmap (-1 blue to +1 red).',
    ],
    edgeCases: [
      'Overplotting 100k scatter points hides density — use alpha transparency or hexbin.',
    ],
    interviewPoints: [
      'What are the first 5 charts/checks you run on a new tabular dataset? Missingness, target distribution, numeric histograms, outlier boxplots, correlation + time drift.',
    ],
    miniProjectIdea: 'Produce a crisp 5-chart EDA report uncovering real insights from a messy public dataset.',
  },
  'aim-c-3-6': {
    keyParts: [
      { label: 'Relational Design', detail: 'Tables, PK/FK constraints, normalization (1NF–3NF), and one-to-many vs many-to-many join tables.' },
      { label: 'Core Query Flow', detail: 'Logical order: FROM/JOIN -> WHERE -> GROUP BY -> HAVING -> SELECT -> DISTINCT -> ORDER BY -> LIMIT.' },
      { label: 'CTEs & Window Functions', detail: 'WITH cte AS (...) breaks complex SQL into readable steps; ROW_NUMBER, RANK, LAG, LEAD compute per-partition analytics without collapsing rows.' },
      { label: 'Indexing & Optimization', detail: 'B-Tree indexes speed WHERE/JOIN/ORDER BY; composite index leftmost prefix rule; verify plans with EXPLAIN ANALYZE.' },
    ],
    cheatSheet: [
      'WHERE filters rows BEFORE grouping; HAVING filters groups AFTER aggregation',
      'LEFT JOIN + WHERE right.col IS NULL finds unmatched rows (anti-join)',
      'Never wrap an indexed column in a function in WHERE (breaks index use)',
      'Use COUNT(*) vs COUNT(col) — COUNT(col) skips NULLs!',
    ],
    codeLabel: 'CTE + Window Function Top-N per Group Query',
    codeSnippet: `WITH ranked_sales AS (
  SELECT
    customer_id,
    order_id,
    amount,
    SUM(amount) OVER (PARTITION BY customer_id) AS customer_total,
    ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY amount DESC) AS rn
  FROM orders
  WHERE status = 'paid'
)
SELECT customer_id, order_id, amount, customer_total
FROM ranked_sales
WHERE rn = 1
ORDER BY customer_total DESC
LIMIT 20;`,
    dryRunSteps: [
      'Window functions compute customer_total and rank per customer while keeping every order row.',
      'Outer filter rn = 1 selects each customer’s single largest paid order.',
    ],
    edgeCases: [
      'NOT IN (subquery) returns 0 rows if the subquery contains any NULL — use NOT EXISTS.',
      'Missing index on FK columns causes slow joins and table locks.',
    ],
    interviewPoints: [
      'RANK vs DENSE_RANK vs ROW_NUMBER? Ties get skipped ranks (1,1,3), contiguous ranks (1,1,2), or unique numbers (1,2,3).',
      'How do you debug a slow SQL query? Run EXPLAIN ANALYZE and look for seq scans, bad row estimates, and sorts spilling to disk.',
    ],
    miniProjectIdea: 'Write 10 PostgreSQL analytical queries (retention, rolling 7-day revenue, top-3 per category, gap-and-island streaks).',
  },
  'aim-c-3-7': {
    keyParts: [
      { label: 'ETL vs ELT', detail: 'ETL transforms before loading (legacy/PII scrub); ELT loads raw into warehouse (Snowflake/BigQuery) and transforms with SQL/dbt.' },
      { label: 'Batch vs Stream', detail: 'Batch processes scheduled slices (hourly/daily); streaming handles events continuously (Kafka/Flink).' },
      { label: 'Storage Layers', detail: 'Data lake (raw object storage S3/Parquet), warehouse (curated SQL analytics), lakehouse (Iceberg/Delta ACID on lake).' },
      { label: 'Orchestration & Quality', detail: 'Airflow DAGs coordinate dependencies/retries/SLAs; validate freshness, nulls, uniqueness, and drift.' },
      { label: 'Distributed Compute', detail: 'Apache Spark partitions work across nodes; avoid wide shuffles and data skew.' },
    ],
    cheatSheet: [
      'Medallion pattern: Bronze (raw) -> Silver (cleaned) -> Gold (analytics/features)',
      'Backfills require idempotent partition overwrites (never append blindly)',
      'Add dead-letter queues (DLQ) for poison-pill streaming events',
    ],
    codeLabel: 'Idempotent Airflow-Style DAG Task Flow (Conceptual)',
    codeSnippet: `# bronze -> validate -> silver -> gold_features
def run_daily_partition(ds: str) -> None:
    raw = extract_events(date=ds)
    assert len(raw) > 0, f"Empty extract for {ds}"
    clean = deduplicate_and_validate(raw)
    write_parquet_overwrite(clean, f"s3://lake/silver/events/ds={ds}/")
    update_feature_table(partition=ds)`,
    dryRunSteps: [
      'Re-running ds="2025-02-01" cleanly overwrites only that day’s partition.',
      'Assertion stops bad empty data from wiping downstream Gold tables.',
    ],
    edgeCases: [
      'Late-arriving events need lookback windows or watermarks.',
      'Schema drift (renamed/dropped upstream column) breaks silent pipelines.',
    ],
    interviewPoints: [
      'How do you guarantee idempotency in a data pipeline? Partitioned overwrites, upserts/MERGE, and deterministic event IDs.',
      'What causes Spark jobs to run slowly? Data skew on join keys, excessive shuffles, and small-file problem.',
    ],
    miniProjectIdea: 'Build a daily Bronze -> Silver -> Gold local Parquet pipeline with automated quality checks.',
  },
  'aim-c-3-8': {
    keyParts: [
      { label: 'End-to-End Integration', detail: 'Connect extraction, validation, transformation, SQL storage, EDA charts, and reproducible logging in one workflow.' },
      { label: 'Observability & Trust', detail: 'Log row counts in/out, null rates, runtime, and rejected records on every run.' },
    ],
    cheatSheet: [
      'Verify row conservation: input_rows == clean_rows + rejected_rows',
      'Automate tests on sample fixtures so refactors never break transformations',
    ],
    codeLabel: 'Pipeline Audit Summary Structure',
    codeSnippet: `audit = {
    "run_date": "2025-02-01",
    "rows_in": 12450,
    "rows_clean": 12398,
    "rows_rejected": 52,
    "duration_sec": 3.4,
}`,
    dryRunSteps: ['12398 + 52 == 12450 confirms zero silently dropped rows.'],
    edgeCases: ['Partial failure leaving inconsistent SQL + Parquet snapshots.'],
    interviewPoints: ['Walk through an end-to-end data pipeline you built and how you caught bad data early.'],
    miniProjectIdea: 'Combine Python ingestion + PostgreSQL/DuckDB + Parquet export + automated EDA report into one runnable repo.',
  },

  // ── Stage 4: Machine Learning ──────────────────────────────────────────────
  'aim-c-4-1': {
    keyParts: [
      { label: 'Learning Paradigms', detail: 'Supervised (labeled X->y), Unsupervised (structure in X), Semi/Self-supervised (masked/next-token), RL (reward maximization).' },
      { label: 'Data Splits', detail: 'Train (fit weights), Validation (tune hyperparameters & pick model), Test (touched ONCE for unbiased final estimate).' },
      { label: 'Parameters vs Hyperparameters', detail: 'Parameters (weights w, tree splits) learned from data; hyperparameters (depth, lr, C, k) set before training.' },
    ],
    cheatSheet: [
      'Always establish a dumb baseline first (majority class / mean / heuristic)',
      'Time-series data MUST split chronologically — never random shuffle!',
      'Metric must align with business cost (e.g., recall for cancer, precision for blocking users)',
    ],
    codeLabel: 'Clean Train / Validation / Test Split (Stratified)',
    codeSnippet: `from sklearn.model_selection import train_test_split

X_temp, X_test, y_temp, y_test = train_test_split(
    X, y, test_size=0.15, stratify=y, random_state=42
)
X_train, X_val, y_train, y_val = train_test_split(
    X_temp, y_temp, test_size=0.176, stratify=y_temp, random_state=42
)  # ~70% train / 15% val / 15% test`,
    dryRunSteps: ['stratify=y preserves exact class ratio in all three splits.'],
    edgeCases: ['Tuning on the test set turns it into a validation set and overstates real performance.'],
    interviewPoints: ['Difference between validation and test sets? Validation selects models; test estimates true unseen generalization once.'],
    miniProjectIdea: 'Frame a real problem (churn, fraud, or price prediction): define target, metric, split strategy, and dumb baseline.',
  },
  'aim-c-4-2': {
    keyParts: [
      { label: 'Feature Engineering', detail: 'Create domain ratios, aggregations, lags, date parts, and text/embedding features.' },
      { label: 'Cross-Validation', detail: 'StratifiedKFold for classification, GroupKFold for grouped entities, TimeSeriesSplit for temporal data.' },
      { label: 'Data Leakage', detail: 'Target leakage (future info in X) and preprocessing leakage (fitting scaler/SMOTE before splitting).' },
      { label: 'Class Imbalance', detail: 'Use class_weight="balanced", PR-AUC, threshold tuning, or careful resampling ONLY inside training folds.' },
    ],
    cheatSheet: [
      'If accuracy jumps to 99.5% suspiciously fast, suspect data leakage first!',
      'Never run SMOTE before CV splitting — copies leak across folds',
      'Same user/patient must stay in the same fold (use GroupKFold)',
    ],
    codeLabel: 'StratifiedKFold CV with Pipeline (Zero Leakage)',
    codeSnippet: `from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression

pipe = make_pipeline(StandardScaler(), LogisticRegression(class_weight="balanced", max_iter=1000))
cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
scores = cross_val_score(pipe, X, y, cv=cv, scoring="roc_auc")
print(f"AUC: {scores.mean():.3f} ± {scores.std():.3f}")`,
    dryRunSteps: ['Each fold fits a fresh StandardScaler strictly on its 4 training folds.'],
    edgeCases: ['Evaluating imbalanced 1%-positive data with accuracy rewards predicting all zeros.'],
    interviewPoints: ['Name 3 common forms of data leakage and how to prevent each.'],
    miniProjectIdea: 'Compare leaking vs leak-free CV scores on a synthetic imbalanced fraud dataset.',
  },
  'aim-c-4-3': {
    keyParts: [
      { label: 'Linear Models', detail: 'Linear/Ridge (L2)/Lasso (L1) for regression; Logistic Regression for calibrated probabilities.' },
      { label: 'Instance & Margin Models', detail: 'k-NN (lazy distance lookup, sensitive to scale), SVM (max-margin + kernel trick), Naive Bayes (fast text baseline).' },
      { label: 'Trees & Ensembles', detail: 'Decision Trees (interpretable, high variance) -> Random Forest (bagging reduces variance) -> Gradient Boosting (XGBoost/LightGBM/CatBoost reduce bias sequentially).' },
    ],
    cheatSheet: [
      'Tabular SOTA default: LightGBM / XGBoost / CatBoost',
      'Need calibrated probabilities & interpretability? Logistic Regression + Ridge',
      'CatBoost handles high-cardinality categoricals natively without OHE',
      'Regularize trees via max_depth, min_child_weight, subsample, colsample_bytree',
    ],
    codeLabel: 'Fast Model Benchmark (LogReg vs Random Forest vs HistGBT)',
    codeSnippet: `from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import cross_val_score

models = {
    "logreg": LogisticRegression(max_iter=1000),
    "rf": RandomForestClassifier(n_estimators=200, random_state=42),
    "hgb": HistGradientBoostingClassifier(max_depth=6, random_state=42),
}
for name, m in models.items():
    auc = cross_val_score(m, X_train, y_train, cv=5, scoring="roc_auc").mean()
    print(f"{name}: {auc:.4f}")`,
    dryRunSteps: ['Compares linear, bagging, and gradient-boosted trees on identical CV splits.'],
    edgeCases: ['Tree models cannot extrapolate linear trends beyond training range.'],
    interviewPoints: ['Bagging (RF) vs Boosting (XGBoost)? Parallel independent trees reduce variance vs sequential error-correcting trees reduce bias.'],
    miniProjectIdea: 'Benchmark Linear, RF, XGBoost, and LightGBM on a tabular dataset and inspect SHAP feature importances.',
  },
  'aim-c-4-4': {
    keyParts: [
      { label: 'Clustering', detail: 'K-Means (spherical, requires k, sensitive to scale), Hierarchical (dendrogram), DBSCAN (arbitrary shapes + noise points), GMM (soft probabilistic clusters).' },
      { label: 'Dimensionality Reduction', detail: 'PCA (linear variance maximization) for compression/denoising; UMAP/t-SNE strictly for 2D visualization.' },
      { label: 'Anomaly Detection', detail: 'Isolation Forest, Local Outlier Factor, Mahalanobis distance, reconstruction error.' },
    ],
    cheatSheet: [
      'Scale features BEFORE K-Means, DBSCAN, or PCA',
      'K-Means: pick k using elbow + silhouette score (and always init="k-means++")',
      'DBSCAN label -1 marks outliers/noise',
      'Never run t-SNE on test features to train classifiers — use PCA/UMAP transforms',
    ],
    codeLabel: 'PCA + K-Means + Silhouette Selection',
    codeSnippet: `from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

X_s = StandardScaler().fit_transform(X)
X_pca = PCA(n_components=0.95).fit_transform(X_s)
for k in [2, 3, 4, 5]:
    labels = KMeans(n_clusters=k, n_init="auto", random_state=42).fit_predict(X_pca)
    print(f"k={k}, silhouette={silhouette_score(X_pca, labels):.3f}")`,
    dryRunSteps: ['PCA(0.95) keeps minimum components explaining 95% variance.', 'Silhouette close to +1 indicates crisp well-separated clusters.'],
    edgeCases: ['K-Means fails on concentric rings or elongated shapes — use DBSCAN/spectral.'],
    interviewPoints: ['K-Means vs DBSCAN? K-Means needs k and assumes spherical clusters; DBSCAN discovers cluster count and flags outliers.'],
    miniProjectIdea: 'Segment customer behavior data using PCA + K-Means and compare outlier flags against Isolation Forest.',
  },
  'aim-c-4-5': {
    keyParts: [
      { label: 'Regression Metrics', detail: 'MAE (robust, linear penalty), MSE/RMSE (penalizes big errors), R² (fraction of variance explained).' },
      { label: 'Classification Metrics', detail: 'Precision (TP/(TP+FP)), Recall (TP/(TP+FN)), F1 (harmonic mean), Confusion Matrix.' },
      { label: 'Ranking & Calibration', detail: 'ROC-AUC (ranking across thresholds), PR-AUC (best for rare positives!), Log Loss (penalizes confident wrong probabilities).' },
    ],
    cheatSheet: [
      'Spam/fraud block (avoid false alarms) -> optimize Precision',
      'Cancer/security alert (avoid misses) -> optimize Recall',
      'Imbalanced positives (<5%) -> prefer PR-AUC over ROC-AUC',
      'Decision threshold 0.5 is arbitrary — tune it to business cost!',
    ],
    codeLabel: 'Precision-Recall Threshold Tuning',
    codeSnippet: `import numpy as np
from sklearn.metrics import precision_recall_curve, average_precision_score

prec, rec, thr = precision_recall_curve(y_val, y_proba)
f1 = 2 * prec[:-1] * rec[:-1] / (prec[:-1] + rec[:-1] + 1e-12)
best_idx = int(np.argmax(f1))
print(f"PR-AUC={average_precision_score(y_val, y_proba):.3f}, best_thr={thr[best_idx]:.2f}, F1={f1[best_idx]:.3f}")`,
    dryRunSteps: ['Finds threshold maximizing F1 rather than blindly defaulting to 0.5.'],
    edgeCases: ['ROC-AUC can look 0.96 on 0.5% positive data even with terrible precision.'],
    interviewPoints: ['Why harmonic mean for F1 instead of arithmetic mean? Heavily penalizes extreme imbalance between precision and recall.'],
    miniProjectIdea: 'Build an evaluation notebook plotting ROC, PR curve, calibration plot, and expected dollar profit vs threshold.',
  },
  'aim-c-4-6': {
    keyParts: [
      { label: 'Bias-Variance Trade-off', detail: 'Underfitting (high bias: train & val both bad); Overfitting (high variance: train great, val bad).' },
      { label: 'Regularization & Early Stopping', detail: 'L1/L2 penalties, max_depth, dropout, and stopping when val metric stalls.' },
      { label: 'Hyperparameter Search', detail: 'Grid (small exact), Random (often beats grid), Bayesian/Optuna (smart sequential surrogate).' },
      { label: 'Ensembling & Explainability', detail: 'Blend diverse models (linear + tree + NN); inspect permutation/SHAP importance.' },
    ],
    cheatSheet: [
      'Fix high bias -> richer features, bigger model, less regularization',
      'Fix high variance -> more data, simpler model, stronger regularization, bagging',
      'Keep nested CV or held-out test set untouched during Optuna tuning',
    ],
    codeLabel: 'Randomized Search with Early Stopping',
    codeSnippet: `from sklearn.model_selection import RandomizedSearchCV
from scipy.stats import randint, loguniform

param_dist = {
    "max_depth": randint(3, 12),
    "learning_rate": loguniform(0.01, 0.2),
    "min_samples_leaf": randint(5, 50),
}
search = RandomizedSearchCV(model, param_dist, n_iter=30, cv=5, scoring="roc_auc", random_state=42)
search.fit(X_train, y_train)`,
    dryRunSteps: ['Samples log-uniform learning rates efficiently across orders of magnitude.'],
    edgeCases: ['Over-tuning 500 Optuna trials on a tiny 500-row validation set overfits validation noise.'],
    interviewPoints: ['Diagnose a model with 99% train acc and 72% val acc — what 4 fixes do you try first?'],
    miniProjectIdea: 'Use Optuna to tune LightGBM and plot learning curves + bias-variance diagnostics.',
  },
  'aim-c-4-7': {
    keyParts: [
      { label: 'Recommenders & Ranking', detail: 'Two-stage retrieve + rerank; collaborative filtering (user-item matrix/ALS), content-based, NDCG/MRR/MAP@K.' },
      { label: 'Time-Series Forecasting', detail: 'Lag/rolling features, seasonality/trend decomposition, walk-forward CV, ARIMA/Prophet/GBM.' },
      { label: 'Survival, Causal & Semi-Sup', detail: 'Uplift/causal inference asks "what changes if we intervene?" (not just predict correlation).' },
    ],
    cheatSheet: [
      'Never use random K-Fold on time series — use expanding/sliding walk-forward splits',
      'Evaluate recommenders with Recall@K, NDCG@K, MRR, and coverage/diversity',
      'Watch cold-start problem for brand-new users and items',
    ],
    codeLabel: 'TimeSeriesSplit + Lag Feature Pattern',
    codeSnippet: `import pandas as pd
from sklearn.model_selection import TimeSeriesSplit

df = df.sort_values("date").copy()
df["lag_1"] = df["sales"].shift(1)
df["roll_7"] = df["sales"].shift(1).rolling(7).mean()  # shift first to avoid leaking today!
tscv = TimeSeriesSplit(n_splits=5)`,
    dryRunSteps: ['shift(1) before rolling(7) guarantees today’s target never leaks into its own rolling mean.'],
    edgeCases: ['Forgetting shift(1) causes unrealistically high backtest scores.'],
    interviewPoints: ['Two-stage recommendation architecture? Fast candidate generation (ANN/collaborative) -> rich feature reranker (GBDT/NN).'],
    miniProjectIdea: 'Build a walk-forward daily demand forecaster with lag features and compare against naive seasonal baseline.',
  },
  'aim-c-4-8': {
    keyParts: [
      { label: 'Full ML Lifecycle', detail: 'Problem framing -> leak-free splits -> baseline -> feature engineering -> tuning -> error analysis -> model serialization (joblib).' },
      { label: 'Error Analysis', detail: 'Inspect the 20 worst predictions to uncover missing features, bad labels, or subgroup bias.' },
    ],
    cheatSheet: [
      'Save the entire Pipeline (preprocessing + model) as ONE artifact',
      'Log dataset hash, hyperparams, CV score, and git commit SHA per run',
    ],
    codeLabel: 'Serialize & Reload Full Pipeline Artifact',
    codeSnippet: `import joblib

joblib.dump(best_pipeline, "artifacts/churn_pipeline_v1.joblib")
loaded = joblib.load("artifacts/churn_pipeline_v1.joblib")
preds = loaded.predict_proba(X_new)[:, 1]`,
    dryRunSteps: ['Reloaded artifact guarantees identical imputation, encoding, and scaling at inference.'],
    edgeCases: ['Version mismatch between scikit-learn training and serving environments.'],
    interviewPoints: ['Walk through an end-to-end ML project from business metric to deployed pipeline and error analysis.'],
    miniProjectIdea: 'Ship one complete tabular ML project (e.g., churn or house price) with MLflow tracking, SHAP plots, and a FastAPI prediction endpoint.',
  },
};
