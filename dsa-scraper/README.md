# Striver's A2Z DSA Sheet — Complete Solutions Guide & Interactive Practice

<p align="center">
  <a href="https://avinash893.github.io/dsa-scraper/"><img src="https://img.shields.io/badge/Live_Demo-GitHub_Pages-2ea44f?style=for-the-badge&logo=github" alt="Live Demo"></a>
  <a href="./striver_better_optimal_solutions.pdf"><img src="https://img.shields.io/badge/Download-Solutions_PDF_(390_Pages)-0284c7?style=for-the-badge&logo=adobe-acrobat-reader&logoColor=white" alt="Download PDF"></a>
  <img src="https://img.shields.io/badge/Language-C++20-00599C?style=for-the-badge&logo=cplusplus" alt="C++">
  <img src="https://img.shields.io/badge/Theme-LeetCode_Dark-FFA116?style=for-the-badge&logo=leetcode" alt="LeetCode Dark">
  <img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="License">
</p>

<p align="center">
  <b>The definitive interview preparation companion for <a href="https://takeuforward.org/dsa/strivers-a2z-sheet-learn-dsa-a-to-z">Striver's A2Z DSA Sheet</a>.</b><br>
  Complete C++ optimal solutions catalog, 390-page offline PDF study guide, and interactive practice tracker.
</p>

---

## ⚡ Quick Links

* 🌐 **Live Web Application & Solved Tracker:** [https://avinash893.github.io/dsa-scraper/](https://avinash893.github.io/dsa-scraper/)
* 📥 **Download Offline PDF Guide (390 Pages):** [striver_better_optimal_solutions.pdf](./striver_better_optimal_solutions.pdf)
* 🐙 **GitHub Repository:** [https://github.com/avinash893/dsa-scraper](https://github.com/avinash893/dsa-scraper)

---

## 📖 What's Inside the 390-Page PDF Study Guide?

The study guide (`striver_better_optimal_solutions.pdf`) is specifically formatted for high-efficiency interview revision and competitive programming prep:

* **📐 1-Question-1-Page Format:** Every question and its full solution are self-contained on exactly one page (389 problems across 390 pages with zero text overflows).
* **🎯 Better & Optimal Approaches Only:** Skips repetitive brute-force methods to focus exclusively on production-grade interview solutions.
* **🎨 LeetCode Dark Editor Theme:** Full C++ syntax highlighting (VS Code / LeetCode Dark Plus palette) with unescaped symbols (`#include <bits/stdc++.h>`, `cout << "..."`).
* **⚖️ Side-by-Side Tradeoffs:** Questions featuring both *Better* and *Optimal* solutions present them side-by-side in a 2-column layout for comparison.
* **📝 Complete Context:** Each page includes the question title, difficulty badge, separately mapped LeetCode, article, and practice links, problem statement with sample inputs/outputs, and time & space complexity.

---

## 💻 Web Application Features

You can also run or practice directly in your browser:

1. **🎲 Practice Random Question:** Hit the randomizer to pick an unsolved question from Striver's sheet, prioritizing weak spots.
2. **✅ Persistent Solved Checkmarks:** Track your daily progress with checkmarks saved in browser `localStorage`.
3. **Topic progress:** Completion bars at category and subcategory levels advance automatically as leaf problems are marked solved.
4. **🔍 Instant Search & Filter:** Filter all 474 problems by difficulty (`Easy`, `Medium`, `Hard`) or topic keyword.
5. **📦 One-Click Export:** Download a `.zip` archive containing the solutions structured into categorized folders or download the single-file PDF.
6. **🐍 Python Playground:** Write and run Python 3 in the browser, start with scraped sample test cases, add stdin/expected-output cases, and view output or tracebacks in the playground and live console. Sample input is copied as shown from the source and may need adapting to your solution's stdin format. Runs use Pyodide in a Web Worker; the first run needs an internet connection to download the runtime, and each test case has a 10-second limit.
7. **🧩 Per-Problem Practice:** Open the Python Playground from any problem row. Its context panel shows the saved problem details and a separate solution-explanation tab; code and test-case drafts stay separate for each problem during the session. The dashboard reopens the last viewed problem and topic after a refresh.
8. **Problem details:** The selected problem statement is displayed in its own section above the approach selector, not as an approach option.

---

## 🗺️ Topic Roadmap (Sorting to Advanced)

The study guide and crawler cover all major topics starting from fundamental sorting techniques through advanced data structures and dynamic programming:

| # | Topic Name | Problems | Key Algorithms & Patterns |
|---|------------|----------|---------------------------|
| **01** | **Sorting Techniques** | 7 | Selection, Bubble, Insertion, Merge, Quick Sort, Recursive Sorts |
| **02** | **Arrays (Easy, Medium, Hard)** | 40 | Kadane's, Two Sum, Dutch National Flag, Boyer-Moore, 3-Sum, 4-Sum, Inversion Count |
| **03** | **Binary Search** | 32 | Lower/Upper Bound, Search in Rotated Array, Search Space Reduction, Median of 2 Arrays |
| **04** | **Strings** | 24 | Anagrams, Isomorphic, Longest Palindrome, KMP, Z-Function |
| **05** | **Linked Lists** | 31 | Singly & Doubly LL, Floyd's Cycle Detection, Reverse in K-Groups, Flattening |
| **06** | **Recursion & Backtracking** | 25 | Subsets, Permutations, Combination Sum, N-Queens, Sudoku Solver, Palindrome Partitioning |
| **07** | **Bit Manipulation** | 18 | XOR Operations, Power Sets, Single Number, Counting Bits |
| **08** | **Stacks & Queues** | 30 | Monotonic Stack, Next Greater/Smaller, Trapping Rainwater, LRU & LFU Cache |
| **09** | **Sliding Window & 2-Pointers** | 12 | Longest Substring Without Repeating, Fruit Baskets, Subarrays with K Distinct |
| **10** | **Heaps & Priority Queues** | 17 | Min/Max Heap, Kth Largest, Merge K Sorted Lists, Median from Data Stream |
| **11** | **Greedy Algorithms** | 15 | Activity Selection, N Meetings in One Room, Job Scheduling, Jump Game, Candy |
| **12** | **Binary Trees** | 38 | Traversals (Pre/In/Post/Level), Height, Diameter, LCA, Boundary & Vertical Traversal |
| **13** | **Binary Search Trees (BST)** | 16 | Floor/Ceil, Validate BST, LCA in BST, BST Iterator, Construct from Preorder |
| **14** | **Graphs** | 53 | BFS, DFS, Dijkstra, Bellman-Ford, Floyd-Warshall, Prim's, Kruskal's, Disjoint Set Union (DSU) |
| **15** | **Dynamic Programming** | 55 | 1D, 2D Grid, Subsets, Longest Common Subsequence (LCS), LIS, Matrix Chain Multiplication |
| **16** | **Tries** | 7 | Prefix Tree Implementation, Auto-complete, Maximum XOR of Two Numbers |

---

## 🛠️ Local Development & Scraper Execution

To run the local scraper bot and Express dashboard:

```bash
# 1. Clone repository
git clone https://github.com/avinash893/dsa-scraper.git
cd dsa-scraper

# 2. Install dependencies
npm install

# 3. Install the browser used by Playwright
npx playwright install chromium

# 4. Run scraper extraction regression tests
npm test

# 5. Start local development server
npm start
```

Visit `http://localhost:3005` in your browser.

To preview current article URLs from takeUforward's live A2Z sheet:
```bash
npm run find-urls
```

Apply unambiguous matches to `parsed_sheet.json` with:
```bash
npm run find-urls -- --apply
```

The finder matches existing entries by live problem ID or exact name, updates their URLs, and adds new problems from the live sheet. Existing local problems no longer present in the live sheet are kept. After applying, select updated entries in the dashboard to re-scrape them; newly added problems are already marked unscraped.

Fetch and save sample test cases from stored examples, practice pages, and article pages with:
```bash
npm run backfill-test-cases
```

The backfill preserves existing cases and refuses to save if `parsed_sheet.json` changes while it is running.

To regenerate the study guide PDF locally:
```bash
python generate_striver_study_guide.py
```

---

## 🤝 Contributing & Star

If you find this repository and study guide helpful for your technical interview preparation:
* Give it a **⭐ Star** on GitHub to help others find it!
* Share it with fellow developers and study groups.
* Contributions, corrections, and improvements are always welcome via Pull Requests.

---

## 📄 License

This project is open-source under the [MIT License](LICENSE). Problem descriptions and reference materials belong to [takeuforward.org](https://takeuforward.org).
