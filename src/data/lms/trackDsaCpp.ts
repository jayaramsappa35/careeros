import type { LmsTrack } from '../../types/lms.ts';

export const TRACK_DSA_CPP: LmsTrack = {
  slug: 'dsa-cpp',
  title: 'Data Structures and Algorithms',
  shortTitle: 'DSA (C++)',
  description:
    'Complete interview-grade DSA curriculum in modern C++ with algorithm explanations, pseudocode, step-by-step dry runs, time/space complexities, and edge cases.',
  levelLabel: 'C++ Foundations to Hard Interviews',
  sortOrder: 3,
  stages: [
    {
      slug: 'dsa-stage-1-linear',
      stageNumber: 1,
      levelLabel: 'Foundation',
      title: 'Complexity, Arrays, Hashing & Sliding Window',
      summary: 'Turn O(n²) brute-force loops into optimal O(n) single-pass C++ solutions.',
      modules: [
        {
          slug: 'dsa-mod-arrays-hash',
          code: 'DSA-1.1',
          title: 'Two Pointers, Hashing & Variable Windows',
          summary: 'Master unordered_map, prefix sums, and sliding window invariants.',
          topics: [
            {
              slug: 'dsa-top-sliding-window',
              trackSlug: 'dsa-cpp',
              stageSlug: 'dsa-stage-1-linear',
              moduleSlug: 'dsa-mod-arrays-hash',
              code: 'DSA-1.1.1',
              title: 'Longest Substring Without Repeating Characters (Sliding Window)',
              description: 'Maintain an invariant window [left, right] in O(n) time using last-seen character positions in C++.',
              difficulty: 'Intermediate',
              objectives: [
                'Prove why left pointer only moves monotonically forward.',
                'Handle ASCII/UTF-8 index tables cleanly without hash collision overhead.',
                'Spot empty string, single char, and all-identical char edge cases.',
              ],
              prerequisites: [],
              subtopics: [
                { slug: 'dsa-sub-sw-fixed', code: '1.1.1a', title: 'Fixed vs Variable Window Invariants', description: 'Expand right, shrink left when invalid.', estimatedMinutes: 35 },
                { slug: 'dsa-sub-sw-hash', code: '1.1.1b', title: 'unordered_map vs 256-slot Frequency Array', description: 'Constant-factor speedups in C++.', estimatedMinutes: 30 },
              ],
              lessons: [
                { slug: 'dsa-les-sw-1', code: 'L1', title: 'Monotonic Window Template', summary: 'One reusable invariant covering 15+ interview problems.', estimatedMinutes: 30 },
                { slug: 'dsa-les-sw-2', code: 'L2', title: 'Prefix Sums & Subarray Sum Equals K', summary: 'Combine cumulative sums with unordered_map lookup.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'A sliding window maintains a valid contiguous range [l, r]. Expand r one element at a time. When adding s[r] introduces a duplicate inside the window, jump l directly to max(l, lastSeen[s[r]] + 1) so l never retreats backward into stale indices. Every index enters and leaves the window at most once, guaranteeing O(n) total work.',
              syntaxExamples: [
                {
                  label: 'C++ Prefix Sum + Hash Map Pattern',
                  language: 'cpp',
                  code: `int subarraySum(const std::vector<int>& nums, int k) {
    std::unordered_map<int, int> seen{{0, 1}};
    int sum = 0, count = 0;
    for (int x : nums) {
        sum += x;
        if (auto it = seen.find(sum - k); it != seen.end()) count += it->second;
        seen[sum]++;
    }
    return count;
}`,
                },
              ],
              algorithmPseudocode: `FUNCTION longest_unique(s):
  last = array[256] filled with -1
  left = 0, best = 0
  FOR right FROM 0 TO len(s) - 1:
    ch = byte(s[right])
    IF last[ch] >= left:
      left = last[ch] + 1
    last[ch] = right
    best = max(best, right - left + 1)
  RETURN best`,
              cppCode: `#include <algorithm>
#include <array>
#include <string>

int lengthOfLongestSubstring(const std::string& s) {
    std::array<int, 256> lastSeen;
    lastSeen.fill(-1);

    int left = 0;
    int best = 0;

    for (int right = 0; right < static_cast<int>(s.size()); ++right) {
        auto idx = static_cast<unsigned char>(s[right]);
        if (lastSeen[idx] >= left) {
            left = lastSeen[idx] + 1;
        }
        lastSeen[idx] = right;
        best = std::max(best, right - left + 1);
    }
    return best;
}`,
              dryRun: `Input: s = "abcabcbb"
r=0 'a': last['a']=-1 < 0 -> last['a']=0, window="a", best=1
r=1 'b': last['b']=-1 < 0 -> last['b']=1, window="ab", best=2
r=2 'c': last['c']=-1 < 0 -> last['c']=2, window="abc", best=3
r=3 'a': last['a']=0 >= 0 -> left=1, last['a']=3, window="bca", best=3
r=4 'b': last['b']=1 >= 1 -> left=2, last['b']=4, window="cab", best=3
r=5 'c': last['c']=2 >= 2 -> left=3, last['c']=5, window="abc", best=3
r=6 'b': last['b']=4 >= 3 -> left=5, last['b']=6, window="cb", best=3
r=7 'b': last['b']=6 >= 5 -> left=7, last['b']=7, window="b", best=3
Output: 3`,
              timeComplexity: 'O(n) — single pass, each character processed once.',
              spaceComplexity: 'O(1) — fixed 256-entry stack array (independent of n).',
              edgeCases: [
                'Empty string "" -> returns 0',
                'All identical chars "aaaa" -> returns 1',
                'Signed char values > 127 -> cast to unsigned char to prevent UB negative indexing',
                'Duplicate occurred BEFORE current left pointer (e.g. "abba") -> never move left backward',
              ],
              practiceExercises: [
                { key: 'dsa-ex-sw-1', title: 'Minimum Window Substring', prompt: 'Solve Minimum Window Substring in C++ with O(n) frequency tracking.', difficulty: 'Hard', estimatedMinutes: 55, deliverable: 'Accepted C++ code + edge notes' },
                { key: 'dsa-ex-sw-2', title: 'Subarray Sum Equals K', prompt: 'Implement prefix sum + unordered_map in C++ handling negative integers.', difficulty: 'Medium', estimatedMinutes: 35, deliverable: 'C++ submission + complexity proof' },
              ],
              codingAssignments: [
                { key: 'dsa-asg-sw', title: 'Longest Repeating Character Replacement', prompt: 'Maintain maxFreq window invariant in C++.', language: 'cpp', expectedOutcome: 'O(n) solution passing all edge cases' },
              ],
              questions: [
                {
                  id: 'dsa-q-sw-1',
                  prompt: 'In input "abba", why must we guard `if (lastSeen[idx] >= left)` instead of blindly assigning `left = lastSeen[idx] + 1`?',
                  options: [
                    'To avoid integer overflow',
                    'Because the earlier "a" at index 0 is already outside [left, right] and moving left back to 1 would re-include duplicate "b"',
                    'To save heap memory',
                    'To skip spaces',
                  ],
                  correctIndex: 1,
                  explanation: 'When right reaches the second "a" (index 3), left is already at 2; jumping left back to 1 breaks the invariant.',
                },
              ],
              assessmentType: 'dsa_challenge',
              miniProject: null,
              completionCriteria: ['Complete both lessons', 'Solve at least 1 C++ exercise'],
              masteryCriteria: ['Score >= 70% on DSA quiz', 'Attach accepted C++ code evidence'],
              resources: [{ title: 'CP-Algorithms', url: 'https://cp-algorithms.com/', kind: 'Article' }],
              commonMistakes: ['Indexing array with signed char causing out-of-bounds crash', 'Forgetting unordered_map default-constructs 0 when accessed via []'],
              revisionQuestions: ['Why does "abba" break naive left updates?', 'Why prefer std::array<int,256> over std::unordered_map for ASCII?'],
              estimatedMinutes: 150,
            },
          ],
        },
      ],
    },
    {
      slug: 'dsa-stage-2-trees-graphs',
      stageNumber: 2,
      levelLabel: 'Core Structures',
      title: 'Trees, Heaps, Graphs & Shortest Paths',
      summary: 'Master BFS/DFS, Kahn’s topological sort, priority queues, and Dijkstra in C++.',
      modules: [
        {
          slug: 'dsa-mod-graphs',
          code: 'DSA-2.1',
          title: 'Topological Sort & Priority Queues',
          summary: 'Model DAG dependencies, cycle detection, and top-K streaming retrieval.',
          topics: [
            {
              slug: 'dsa-top-topo-kahn',
              trackSlug: 'dsa-cpp',
              stageSlug: 'dsa-stage-2-trees-graphs',
              moduleSlug: 'dsa-mod-graphs',
              code: 'DSA-2.1.1',
              title: 'Topological Sort & Cycle Detection (Kahn’s Algorithm)',
              description: 'Order DAG dependencies and detect circular prerequisites cleanly using BFS in-degrees in C++.',
              difficulty: 'Intermediate',
              objectives: [
                'Build adjacency lists and in-degree tables cleanly in C++.',
                'Detect directed cycles in O(V + E) time.',
                'Apply topological ordering directly to curriculum prerequisites and build systems.',
              ],
              prerequisites: ['dsa-top-sliding-window'],
              subtopics: [
                { slug: 'dsa-sub-bfs-queue', code: '2.1.1a', title: 'In-Degree Queue Processing', description: 'Peel zero-dependency nodes iteratively.', estimatedMinutes: 40 },
                { slug: 'dsa-sub-dijkstra', code: '2.1.1b', title: 'Min-Heap Dijkstra Pattern', description: 'Weighted non-negative shortest paths.', estimatedMinutes: 45 },
              ],
              lessons: [
                { slug: 'dsa-les-g-1', code: 'L1', title: 'DAG Representation & Kahn’s Algorithm', summary: 'Why every acyclic finite graph has at least one in-degree 0 vertex.', estimatedMinutes: 35 },
                { slug: 'dsa-les-g-2', code: 'L2', title: 'std::priority_queue Min-Heap Idioms', summary: 'Use std::greater<> cleanly for Dijkstra and Top-K.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'Kahn’s algorithm tracks in-degree (number of unmet prerequisites) for every vertex. Push all vertices with in-degree 0 into a queue. Repeatedly pop u, append u to order, and decrement in-degree of each neighbor v; if in-degree[v] hits 0, push v. If order.size() < V when the queue empties, a cycle exists because nodes in the cycle never reached 0 dependencies.',
              syntaxExamples: [
                {
                  label: 'C++ Min-Heap Declaration',
                  language: 'cpp',
                  code: `using P = std::pair<int, int>; // {dist, node}
std::priority_queue<P, std::vector<P>, std::greater<P>> pq;`,
                },
              ],
              algorithmPseudocode: `FUNCTION topo_sort(V, edges):
  build adj list and indeg[0..V-1]
  q = all u with indeg[u] == 0
  order = []
  WHILE q not empty:
    u = q.pop()
    order.append(u)
    FOR v IN adj[u]:
      indeg[v] -= 1
      IF indeg[v] == 0: q.push(v)
  IF len(order) != V: RETURN cycle_detected
  RETURN order`,
              cppCode: `#include <queue>
#include <vector>

std::vector<int> topoSort(int n, const std::vector<std::vector<int>>& edges) {
    std::vector<std::vector<int>> adj(n);
    std::vector<int> indeg(n, 0);

    for (const auto& e : edges) {
        adj[e[0]].push_back(e[1]);
        ++indeg[e[1]];
    }

    std::queue<int> q;
    for (int i = 0; i < n; ++i) {
        if (indeg[i] == 0) q.push(i);
    }

    std::vector<int> order;
    order.reserve(n);
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        order.push_back(u);
        for (int v : adj[u]) {
            if (--indeg[v] == 0) q.push(v);
        }
    }
    return static_cast<int>(order.size()) == n ? order : std::vector<int>{};
}`,
              dryRun: `n=4, edges=[[0,1],[0,2],[1,3],[2,3]]
indeg=[0,1,1,2], q=[0]
pop 0 -> order=[0], indeg[1]=0 push 1, indeg[2]=0 push 2
pop 1 -> order=[0,1], indeg[3]=1
pop 2 -> order=[0,1,2], indeg[3]=0 push 3
pop 3 -> order=[0,1,2,3]
size==4 -> valid DAG order!`,
              timeComplexity: 'O(V + E) — each vertex and directed edge visited once.',
              spaceComplexity: 'O(V + E) — adjacency list, in-degree vector, and queue.',
              edgeCases: [
                'Disconnected components -> handled cleanly by pushing all 0-indegree roots initially',
                'Self-loop [u, u] -> indeg[u] >= 1 forever, correctly flagged as cycle',
                'Empty edge list -> returns [0, 1, ..., n-1]',
                'Duplicate edges -> in-degree increments twice, decrements twice cleanly',
              ],
              practiceExercises: [
                { key: 'dsa-ex-course-ii', title: 'Course Schedule II', prompt: 'Solve Course Schedule II in C++ and prove edge-case handling.', difficulty: 'Medium', estimatedMinutes: 40, deliverable: 'C++ submission' },
              ],
              codingAssignments: [
                { key: 'dsa-asg-dijkstra', title: 'Network Delay Time (Dijkstra)', prompt: 'Implement lazy-deletion Dijkstra using min-heap in C++.', language: 'cpp', expectedOutcome: 'O((V+E) log V) solution' },
              ],
              questions: [
                {
                  id: 'dsa-q-g-1',
                  prompt: 'How do you know Kahn’s algorithm found a cycle in a directed graph of V vertices?',
                  options: ['Queue overflows', 'Output vector size < V when queue empties', 'A node has out-degree 0', 'Edges > V'],
                  correctIndex: 1,
                  explanation: 'Nodes participating in or downstream from cycles never drop to in-degree 0.',
                },
              ],
              assessmentType: 'dsa_challenge',
              miniProject: null,
              completionCriteria: ['Complete both lessons', 'Submit Course Schedule II C++ solution'],
              masteryCriteria: ['Score >= 70% on assessment', 'Attach C++ solution evidence'],
              resources: [{ title: 'CP-Algorithms Topological Sort', url: 'https://cp-algorithms.com/graph/topological-sort.html', kind: 'Article' }],
              commonMistakes: ['Reversing prerequisite direction [course, prereq] vs [prereq, course]', 'Using max-heap by mistake in Dijkstra'],
              revisionQuestions: ['Can Kahn’s algorithm detect cycles in undirected graphs? Why not?', 'When does Dijkstra fail?'],
              estimatedMinutes: 170,
            },
          ],
        },
      ],
    },
    {
      slug: 'dsa-stage-3-dp',
      stageNumber: 3,
      levelLabel: 'Advanced Optimization',
      title: 'Dynamic Programming & State Compression',
      summary: 'Design clean recurrences, memoization, bottom-up tabulation, and O(min(n,m)) space optimizations in C++.',
      modules: [
        {
          slug: 'dsa-mod-dp',
          code: 'DSA-3.1',
          title: '2D DP & Sequence Alignment',
          summary: 'Edit distance, knapsack, LIS, and state-transition proofs.',
          topics: [
            {
              slug: 'dsa-top-edit-distance',
              trackSlug: 'dsa-cpp',
              stageSlug: 'dsa-stage-3-dp',
              moduleSlug: 'dsa-mod-dp',
              code: 'DSA-3.1.1',
              title: 'Edit Distance (Levenshtein DP) in C++',
              description: 'Transform string a into string b with minimum insert, delete, and replace edits using optimal DP.',
              difficulty: 'Advanced',
              objectives: [
                'Formulate dp[i][j] clearly from prefixes a[0..i) and b[0..j).',
                'Reduce memory footprint from O(n·m) down to O(min(n, m)).',
                'Verify base cases where either string is empty.',
              ],
              prerequisites: ['dsa-top-topo-kahn'],
              subtopics: [
                { slug: 'dsa-sub-dp-rec', code: '3.1.1a', title: 'State Definition & Transitions', description: 'Convert recursion + memo into tabulation.', estimatedMinutes: 40 },
                { slug: 'dsa-sub-dp-space', code: '3.1.1b', title: 'Rolling Array Space Optimization', description: 'Track prevDiag cleanly in 1D DP.', estimatedMinutes: 40 },
              ],
              lessons: [
                { slug: 'dsa-les-dp-1', code: 'L1', title: 'Overlapping Subproblems & Base Cases', summary: 'Why naive recursion explodes to O(3^(n+m)).', estimatedMinutes: 35 },
                { slug: 'dsa-les-dp-2', code: 'L2', title: 'Rolling Row Compression', summary: 'Cut memory dramatically without hurting readability.', estimatedMinutes: 35 },
              ],
              conceptExplanation:
                'Let dp[i][j] be minimum edits converting first i chars of a to first j chars of b. If a[i-1] == b[j-1], no edit is needed so dp[i][j] = dp[i-1][j-1]. Otherwise pick 1 + min(delete: dp[i-1][j], insert: dp[i][j-1], replace: dp[i-1][j-1]). Storing only one row plus the diagonal prev keeps space O(m).',
              syntaxExamples: [
                {
                  label: 'Base Case Initialization',
                  language: 'cpp',
                  code: `std::vector<int> dp(m + 1);
std::iota(dp.begin(), dp.end(), 0); // 0,1,2,...,m`,
                },
              ],
              algorithmPseudocode: `dp = [0..m]
FOR i FROM 1 TO n:
  prevDiag = dp[0]
  dp[0] = i
  FOR j FROM 1 TO m:
    saved = dp[j]
    IF a[i-1] == b[j-1]:
      dp[j] = prevDiag
    ELSE:
      dp[j] = 1 + min(dp[j], dp[j-1], prevDiag)
    prevDiag = saved
RETURN dp[m]`,
              cppCode: `#include <algorithm>
#include <numeric>
#include <string>
#include <vector>

int editDistance(const std::string& a, const std::string& b) {
    int n = static_cast<int>(a.size());
    int m = static_cast<int>(b.size());
    if (m > n) return editDistance(b, a); // ensure O(min(n,m)) space

    std::vector<int> dp(m + 1);
    std::iota(dp.begin(), dp.end(), 0);

    for (int i = 1; i <= n; ++i) {
        int prevDiag = dp[0];
        dp[0] = i;
        for (int j = 1; j <= m; ++j) {
            int saved = dp[j];
            if (a[i - 1] == b[j - 1]) {
                dp[j] = prevDiag;
            } else {
                dp[j] = 1 + std::min({dp[j], dp[j - 1], prevDiag});
            }
            prevDiag = saved;
        }
    }
    return dp[m];
}`,
              dryRun: `a="cat", b="cut"
init dp = [0,1,2,3]
i=1 ('c'): dp[0]=1; j=1 'c'=='c' -> 0; j=2 -> 1; j=3 -> 2  => [1,0,1,2]
i=2 ('a'): dp[0]=2; j=1 -> 1; j=2 ('a'!='u') -> 1+min(1,1,0)=1; j=3 -> 2 => [2,1,1,2]
i=3 ('t'): dp[0]=3; j=1 -> 2; j=2 -> 2; j=3 ('t'=='t') -> 1 => [3,2,2,1]
Output: 1`,
              timeComplexity: 'O(n × m) — every prefix pair computed once.',
              spaceComplexity: 'O(min(n, m)) — swaps strings so rolling vector uses smaller length.',
              edgeCases: [
                'One or both strings empty -> returns length of other string',
                'Identical strings -> returns 0',
                'Very long string vs short string -> swap prevents allocating giant row',
              ],
              practiceExercises: [
                { key: 'dsa-ex-lcs', title: 'Longest Common Subsequence', prompt: 'Implement LCS with space-optimized rolling DP in C++.', difficulty: 'Medium', estimatedMinutes: 45, deliverable: 'C++ submission + dry run' },
              ],
              codingAssignments: [
                { key: 'dsa-asg-knapsack', title: '0/1 Knapsack (1D DP)', prompt: 'Code reverse-iteration 1D knapsack explaining why j goes right-to-left.', language: 'cpp', expectedOutcome: 'Accepted C++ + explanation' },
              ],
              questions: [
                {
                  id: 'dsa-q-dp-1',
                  prompt: 'Which two properties must hold for dynamic programming to apply?',
                  options: ['Sorted keys and O(1) hash', 'Overlapping subproblems and optimal substructure', 'Greedy local choice only', 'Tree topology'],
                  correctIndex: 1,
                  explanation: 'Caching repeated subproblems works because optimal sub-solutions compose into the global optimum.',
                },
              ],
              assessmentType: 'stage_assessment',
              miniProject: {
                title: 'C++ CLI Fuzzy Spell-Checker',
                description: 'Build a fast dictionary matcher returning top-5 closest words ranked by Levenshtein distance.',
                deliverables: ['C++ source + CMake/Makefile', 'Timing benchmark'],
                estimatedMinutes: 150,
              },
              completionCriteria: ['Complete both lessons', 'Trace dry run + solve 1 DP challenge'],
              masteryCriteria: ['Score >= 70% on stage assessment', 'Attach C++ code evidence'],
              resources: [{ title: 'CP-Algorithms DP Intro', url: 'https://cp-algorithms.com/dynamic_programming/intro-to-dp.html', kind: 'Article' }],
              commonMistakes: ['Overwriting prevDiag before saving dp[j]', 'Off-by-one comparing a[i] instead of a[i-1]'],
              revisionQuestions: ['Why iterate backward in 0/1 knapsack 1D DP?', 'How would you reconstruct the actual sequence of edits?'],
              estimatedMinutes: 180,
            },
          ],
        },
      ],
    },
  ],
};
