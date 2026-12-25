export interface DeepPracticeGuide {
  codeLabel?: string;
  codeSnippet?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  dryRunSteps?: string[];
  edgeCases?: string[];
  speakingPrompt?: string;
  targetVocab?: string[];
  deliveryCue?: string;
  speakingDurationSec?: number;
}

const SPECIFIC_GUIDES: Record<string, DeepPracticeGuide> = {
  // ── DSA C++ Code, Dry Runs & Edge Cases ────────────────────────────────────
  'dsa-c-cpp-stl': {
    codeLabel: 'C++ STL Frequency Sort Pattern',
    codeSnippet: `unordered_map<int, int> freq;
for (int x : nums) freq[x]++;

vector<pair<int, int>> items(freq.begin(), freq.end());
sort(items.begin(), items.end(), [](const auto& a, const auto& b) {
  if (a.second != b.second) return a.second > b.second; // higher freq first
  return a.first < b.first;
});`,
    timeComplexity: 'O(n + k log k) where k = distinct values',
    spaceComplexity: 'O(k)',
    dryRunSteps: [
      'Input: [4, 2, 4, 3, 2, 4]',
      'freq map builds: {4:3, 2:2, 3:1}',
      'Sorted pairs: (4,3), (2,2), (3,1)',
    ],
    edgeCases: ['Empty vector', 'All elements identical', 'Negative values (still valid in map)'],
  },
  'dsa-c-arr-sliding-window': {
    codeLabel: 'C++ Variable Sliding Window (Unique Chars)',
    codeSnippet: `int lengthOfLongestSubstring(const string& s) {
  vector<int> last(128, -1);
  int l = 0, best = 0;
  for (int r = 0; r < (int)s.size(); ++r) {
    if (last[s[r]] >= l) l = last[s[r]] + 1;
    last[s[r]] = r;
    best = max(best, r - l + 1);
  }
  return best;
}`,
    timeComplexity: 'O(n)',
    spaceComplexity: 'O(1) fixed 128 ASCII array',
    dryRunSteps: [
      's = "abba": r=0("a") l=0 best=1 last[a]=0',
      'r=1("b") l=0 best=2 last[b]=1',
      'r=2("b") last[b]=1>=0 -> l=2, best=2, last[b]=2',
      'r=3("a") last[a]=0 < l(2) -> l stays 2! best=2',
    ],
    edgeCases: ['Empty string -> 0', 'All same chars -> 1', 'Do NOT move l backward when last[ch] < l'],
  },
  'dsa-c-arr-prefix-kadane': {
    codeLabel: 'C++ Prefix Sum + Hash Map (Subarray Sum = K)',
    codeSnippet: `int subarraySum(const vector<int>& nums, int k) {
  unordered_map<long long, int> seen;
  seen[0] = 1;
  long long prefix = 0;
  int ans = 0;
  for (int x : nums) {
    prefix += x;
    if (auto it = seen.find(prefix - k); it != seen.end()) ans += it->second;
    seen[prefix]++;
  }
  return ans;
}`,
    timeComplexity: 'O(n)',
    spaceComplexity: 'O(n)',
    dryRunSteps: [
      'nums = [1, -1, 1], k = 1, seen={0:1}',
      'x=1: prefix=1, need 0 -> ans+=1, seen={0:1,1:1}',
      'x=-1: prefix=0, need -1 -> none, seen={0:2,1:1}',
      'x=1: prefix=1, need 0 -> ans+=2 -> total 3!',
    ],
    edgeCases: ['All negative values', 'k = 0', 'Large sums requiring long long'],
  },
  'dsa-c-bs-answer': {
    codeLabel: 'C++ Binary Search on Answer Template',
    codeSnippet: `auto canFinish = [&](int speed) {
  long long hours = 0;
  for (int p : piles) hours += (p + speed - 1) / speed;
  return hours <= h;
};
int l = 1, r = *max_element(piles.begin(), piles.end()), ans = r;
while (l <= r) {
  int mid = l + (r - l) / 2;
  if (canFinish(mid)) { ans = mid; r = mid - 1; }
  else l = mid + 1;
}`,
    timeComplexity: 'O(n log M) where M = max pile',
    spaceComplexity: 'O(1)',
    dryRunSteps: [
      'Check mid feasibility: if true, record ans and search smaller left half',
      'If false, discard left half (l = mid + 1)',
      'Loop ends when l > r leaving smallest feasible answer in ans',
    ],
    edgeCases: ['Use long long for hours sum', 'Avoid l = 0 (division by zero)', 'Use l + (r-l)/2'],
  },
  'dsa-c-ll-fastslow': {
    codeLabel: 'C++ Floyd Cycle Detection & Entry',
    codeSnippet: `ListNode* detectCycle(ListNode* head) {
  ListNode *slow = head, *fast = head;
  while (fast && fast->next) {
    slow = slow->next;
    fast = fast->next->next;
    if (slow == fast) {
      ListNode* entry = head;
      while (entry != slow) { entry = entry->next; slow = slow->next; }
      return entry;
    }
  }
  return nullptr;
}`,
    timeComplexity: 'O(n)',
    spaceComplexity: 'O(1)',
    dryRunSteps: [
      'Advance slow by 1, fast by 2 until either fast hits null or slow == fast',
      'If they meet, reset entry to head; advance both by 1',
      'They meet precisely at the cycle entry node',
    ],
    edgeCases: ['Empty list', 'Single node without cycle', 'Single node self-loop'],
  },
  'dsa-c-sq-monotonic': {
    codeLabel: 'C++ Monotonic Stack (Daily Temperatures)',
    codeSnippet: `vector<int> dailyTemperatures(const vector<int>& t) {
  vector<int> ans(t.size(), 0);
  stack<int> st; // indices of unresolved decreasing temps
  for (int i = 0; i < (int)t.size(); ++i) {
    while (!st.empty() && t[i] > t[st.top()]) {
      int j = st.top(); st.pop();
      ans[j] = i - j;
    }
    st.push(i);
  }
  return ans;
}`,
    timeComplexity: 'O(n) amortized (1 push + <=1 pop per index)',
    spaceComplexity: 'O(n)',
    dryRunSteps: [
      't = [73, 74, 75, 71, 69, 72]',
      'i=1 (74>73): pop 0 -> ans[0]=1; push 1',
      'i=2 (75>74): pop 1 -> ans[1]=1; push 2',
      'i=5 (72>69,71): pop 4 -> ans[4]=1, pop 3 -> ans[3]=2',
    ],
    edgeCases: ['Strictly decreasing temps -> all 0s', 'Equal temperatures (use > not >=)'],
  },
  'dsa-c-tree-bst-lca': {
    codeLabel: 'C++ Strict BST Validation',
    codeSnippet: `bool isValidBST(TreeNode* n, long long lo = LLONG_MIN, long long hi = LLONG_MAX) {
  if (!n) return true;
  if (n->val <= lo || n->val >= hi) return false;
  return isValidBST(n->left, lo, n->val) && isValidBST(n->right, n->val, hi);
}`,
    timeComplexity: 'O(n)',
    spaceComplexity: 'O(h) recursion stack',
    dryRunSteps: [
      'Root 5 allows (-inf, +inf)',
      'Left child 3 allows (-inf, 5)',
      'Right child of 3 (val 6) fails because 6 >= hi(5)!',
    ],
    edgeCases: ['Node value == INT_MIN or INT_MAX (why LLONG_MIN/MAX is required)', 'Duplicate node values'],
  },
  'dsa-c-heap-topk': {
    codeLabel: 'C++ Min-Heap Top-K Largest',
    codeSnippet: `priority_queue<int, vector<int>, greater<int>> minH;
for (int x : nums) {
  minH.push(x);
  if ((int)minH.size() > k) minH.pop();
}
return minH.top(); // kth largest element`,
    timeComplexity: 'O(n log k)',
    spaceComplexity: 'O(k)',
    dryRunSteps: [
      'nums = [3, 2, 1, 5, 6, 4], k = 2',
      'Heap keeps top 2 seen: [3,2] -> [3,2] -> [5,3] -> [6,5] -> [6,5]',
      'minH.top() = 5 (2nd largest)',
    ],
    edgeCases: ['k == 1', 'k == nums.size()', 'Negative numbers'],
  },
  'dsa-c-graph-dijkstra-dsu': {
    codeLabel: 'C++ Dijkstra Shortest Path (Min-Heap)',
    codeSnippet: `vector<long long> dist(n, LLONG_MAX);
priority_queue<pair<long long,int>, vector<pair<long long,int>>, greater<>> pq;
dist[src] = 0; pq.push({0, src});
while (!pq.empty()) {
  auto [d, u] = pq.top(); pq.pop();
  if (d > dist[u]) continue; // skip stale entry
  for (auto [v, w] : adj[u]) {
    if (d + w < dist[v]) {
      dist[v] = d + w;
      pq.push({dist[v], v});
    }
  }
}`,
    timeComplexity: 'O((V + E) log V)',
    spaceComplexity: 'O(V + E)',
    dryRunSteps: [
      'Pop smallest tentative distance (d, u)',
      'Skip if outdated (d > dist[u])',
      'Relax every outgoing edge u -> v with weight w',
    ],
    edgeCases: ['Unreachable nodes stay LLONG_MAX', 'Negative weights INVALIDATE Dijkstra'],
  },
  'dsa-c-dp-1d-knapsack': {
    codeLabel: 'C++ 0/1 Knapsack (Space-Optimized 1D)',
    codeSnippet: `vector<int> dp(W + 1, 0);
for (int i = 0; i < (int)wt.size(); ++i) {
  for (int w = W; w >= wt[i]; --w) { // backward avoids reusing item i
    dp[w] = max(dp[w], dp[w - wt[i]] + val[i]);
  }
}
return dp[W];`,
    timeComplexity: 'O(n * W)',
    spaceComplexity: 'O(W)',
    dryRunSteps: [
      'wt=[2,3], val=[4,5], W=4',
      'After item 0 (2,4): dp=[0,0,4,4,4]',
      'After item 1 (3,5): w=4->max(4,dp[1]+5=5)=5, w=3->5',
    ],
    edgeCases: ['W = 0 -> 0', 'Items heavier than W skipped', 'Reverse loop strictly required for 0/1'],
  },

  // ── AI Engineer & Full-Stack Practical Code ────────────────────────────────
  'ai-c-py-functions': {
    codeLabel: 'Clean Typed Python Function (No Mutable Default)',
    codeSnippet: `def clean_lines(lines: list[str], extra: list[str] | None = None) -> list[str]:
    items = list(extra) if extra is not None else []
    cleaned = [line.strip().lower() for line in lines if line.strip()]
    return cleaned + items`,
    dryRunSteps: [
      'Pass None as default instead of [] so calls never share hidden state',
      'Create a fresh local list inside the function body',
      'Return the new result instead of mutating caller inputs',
    ],
    edgeCases: ['Empty input list', 'Whitespace-only strings', 'extra=None vs extra=[]'],
  },
  'ai-c-linalg': {
    codeLabel: 'Safe Cosine Similarity in NumPy',
    codeSnippet: `import numpy as np

def cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom == 0.0:
        return 0.0
    return float(np.dot(a, b) / denom)`,
    dryRunSteps: [
      'Identical direction -> 1.0',
      'Orthogonal vectors -> 0.0',
      'Opposite direction -> -1.0',
    ],
    edgeCases: ['Zero-length vector guard avoids NaN', 'Verify both arrays share identical dimension'],
  },
  'fs-c-js-async': {
    codeLabel: 'Parallel Fetch with Error Handling & res.ok Check',
    codeSnippet: `async function loadDashboard(signal: AbortSignal) {
  const [userRes, goalsRes] = await Promise.all([
    fetch('/api/v1/profile', { signal }),
    fetch('/api/v1/personal-goals/state', { signal }),
  ]);
  if (!userRes.ok || !goalsRes.ok) {
    throw new Error(\`Load failed: \${userRes.status}/\${goalsRes.status}\`);
  }
  return Promise.all([userRes.json(), goalsRes.json()]);
}`,
    dryRunSteps: [
      'Fire independent calls together with Promise.all instead of waiting sequentially',
      'Check res.ok because fetch() resolves normally on 404/500',
      'Pass AbortSignal so unmounted pages cancel stale requests cleanly',
    ],
    edgeCases: ['HTTP 401/404/500', 'Network offline rejection', 'Race condition on fast route switches'],
  },
  'fs-c-express-rest': {
    codeLabel: 'Validated Express Handler Pattern',
    codeSnippet: `router.patch('/items/:id', requireAuth, async (req: AuthRequest, res) => {
  const parsed = PatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const [row] = await db.update(items)
    .set({ ...parsed.data, updatedAt: new Date() })
    .where(and(eq(items.id, req.params.id), eq(items.userId, req.dbUserId!)))
    .returning();
  if (!row) return res.status(404).json({ error: 'Not found' });
  return res.json({ item: row });
});`,
    dryRunSteps: [
      '1. Verify auth token and derive req.dbUserId server-side',
      '2. Validate body with Zod safeParse()',
      '3. Scope UPDATE strictly by both id AND req.dbUserId',
    ],
    edgeCases: ['Invalid body -> 400', 'Missing or another user’s ID -> 404', 'Never trust req.body.userId'],
  },

  // ── Communication Speaking Prompts ─────────────────────────────────────────
  'cm-c-jam-hooks': {
    speakingPrompt: 'Speak for 60 seconds without notes: "Why consistency beats motivation when learning hard skills." Open with a 1-line hook, give 2 concrete points, and finish with a clean takeaway before 60s.',
    targetVocab: ['compounding habit', 'deliberate practice', 'to wrap up'],
    deliveryCue: 'Start within 3 seconds. Pause silently 1s between your two main points instead of saying "um/basically".',
    speakingDurationSec: 60,
  },
  'cm-c-int-intro-star': {
    speakingPrompt: 'Deliver a 75-second "Tell me about yourself" pitch (Present → Past → Future) followed by one 90-second STAR story about the hardest bug or project you shipped.',
    targetVocab: ['independently built', 'tradeoff', 'measurable result'],
    deliveryCue: 'Say "I" for your concrete actions and state the specific outcome clearly.',
    speakingDurationSec: 90,
  },
  'cm-c-tech-explain': {
    speakingPrompt: 'Explain how RAG (Retrieval-Augmented Generation) works in two rounds: first 45 seconds using a plain analogy for a non-technical manager, then 60 seconds with technical tradeoffs for an engineer.',
    targetVocab: ['grounded in sources', 'retrieval bottleneck', 'citation check'],
    deliveryCue: 'Lead with the problem solved before naming any technical term.',
    speakingDurationSec: 105,
  },
};

export function getDeepPracticeGuide(
  conceptKey: string,
  goalKey: string,
  title: string,
): DeepPracticeGuide {
  const exact = SPECIFIC_GUIDES[conceptKey];
  if (exact) return exact;

  if (goalKey === 'goal-dsa-cpp') {
    return {
      codeLabel: 'C++ Practice Checklist',
      codeSnippet: `// 1. State brute-force idea & Big-O first
// 2. Identify pattern for: ${title}
// 3. Guard edge cases (empty, 1 element, duplicates, overflow)
// 4. Write clean STL code and dry-run manually on a small input`,
      timeComplexity: 'Target optimal constraint-driven Big-O (verify n ≤ 10⁵ → O(n log n) or better)',
      spaceComplexity: 'Include auxiliary containers AND recursion stack depth',
      dryRunSteps: [
        'Trace a normal 4–5 element example line by line tracking variable values.',
        'Trace the trickiest boundary case (empty, single item, all equal, or negatives).',
        'Verify loop termination and integer overflow safety (use long long where sums grow).',
      ],
      edgeCases: ['Empty / n = 0 input', 'Single element (n = 1)', 'Duplicate values / ties', '32-bit int overflow'],
    };
  }

  if (goalKey === 'goal-communication') {
    return {
      speakingPrompt: `Record a 60–90 second speaking drill applying "${title}": state your main point in sentence 1, give one real example from your coding or daily life, and close with a crisp takeaway.`,
      targetVocab: ['specifically', 'on the other hand', 'my takeaway is'],
      deliveryCue: 'Keep your pace calm, pause silently for 1 second instead of using filler words, and pronounce word endings clearly.',
      speakingDurationSec: 60,
    };
  }

  return {
    dryRunSteps: [
      `Summarize "${title}" in 2 plain sentences without reading the screen.`,
      'Walk through one concrete real-world scenario showing input → process → output.',
      'Explain one failure mode or common mistake and how you would spot it early.',
    ],
    edgeCases: [
      'What breaks when inputs are empty, malformed, or unexpectedly large?',
      'What evidence proves you applied this concept instead of just reading it?',
    ],
  };
}
