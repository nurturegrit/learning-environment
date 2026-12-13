import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import {
    parseExampleTestCases,
    hasScrapedContent,
    scrapeArticle,
    scrapeArticleTestCases,
    scrapePracticeProblem,
    scrapeProblemStatement
} from './scraper.js';

let browser;

before(async () => {
    browser = await chromium.launch({ headless: true });
});

after(async () => {
    await browser?.close();
});

test('scrapes multiple modern article approaches and their code tabs', async () => {
    const page = await browser.newPage();
    try {
        const html = `<!doctype html>
            <article class="articleSection">
                <div class="article"><p>Sort the input array.</p><p>Return the sorted values.</p></div>
                <div><section class="exampleSection"><h3>Example 1</h3><p>Input: [2, 1]</p><p>Output: [1, 2]</p></section></div>
                <div class="article">
                    <h3>Brute Force Approach</h3><p>Scan each possible value.</p>
                    <h3>Algorithm</h3><ul><li>Check each number.</li></ul>
                </div>
                <div><h3>Solution</h3></div>
                <div class="codeGroup">
                    <button class="text-(--color-text-primary)">C++</button>
                    <button class="text-(--color-text-secondary)">Python</button>
                    <div class="codePreview"><code>int bruteForce() {}</code></div>
                </div>
                <div class="article"><h3>Complexity Analysis</h3><p>O(n squared)</p></div>
                <div class="article">
                    <h3>Better Approach</h3><p>Use a boolean array.</p>
                    <h3>Algorithm</h3><ul><li>Mark each present value.</li></ul>
                </div>
                <div><h3>Solution</h3></div>
                <div class="codeGroup">
                    <button class="text-(--color-text-primary)">C++</button>
                    <button class="text-(--color-text-secondary)">Python</button>
                    <div class="codePreview"><code>int betterApproach() {}</code></div>
                </div>
                <div class="article"><h3>Complexity Analysis</h3><p>O(n) time and space</p></div>
                <div><h3>FAQs</h3><h4>Which approach is preferred?</h4><p>It depends on the constraints.</p></div>
            </article>`;
        const articleUrl = 'https://scraper.test/article';
        await page.route(articleUrl, route => route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: `${html}
                <script>
                    const pythonSolutions = ['def brute_force():\\n    pass', 'def better():\\n    return n'];
                    document.querySelectorAll('.codeGroup').forEach((group, index) => {
                        const [cpp, python] = Array.from(group.querySelectorAll('button'));
                        python.addEventListener('click', () => {
                            cpp.className = 'text-(--color-text-secondary)';
                            python.className = 'text-(--color-text-primary)';
                            group.querySelector('.codePreview code').textContent = pythonSolutions[index];
                        });
                    });
                </script>`
        }));

        const result = await scrapeArticle(page, articleUrl);

        assert.equal(result['Problem Statement'].description, 'Sort the input array.\n\nReturn the sorted values.');
        assert.match(result.Examples.description, /Input: \[2, 1\]/);
        assert.match(result['Brute Force Approach'].description, /Algorithm\nCheck each number\./);
        assert.equal(result['Brute Force Approach'].complexity, 'O(n squared)');
        assert.equal(result['Brute Force Approach'].code['C++'], 'int bruteForce() {}');
        assert.equal(result['Brute Force Approach'].code.Python, 'def brute_force():\n    pass');
        assert.match(result['Better Approach'].description, /Use a boolean array\./);
        assert.equal(result['Better Approach'].code['C++'], 'int betterApproach() {}');
        assert.equal(result['Better Approach'].code.Python, 'def better():\n    return n');
        assert.equal(result['Which approach is preferred?'], undefined);
    } finally {
        await page.close();
    }
});

test('keeps named approaches when each section has a generic Approach heading', async () => {
    const page = await browser.newPage();
    try {
        const articleUrl = 'https://scraper.test/named-approaches';
        await page.route(articleUrl, route => route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: `<article class="articleSection">
                <div class="article">
                    <h3>Brute Force</h3><h3>Approach</h3><p>Enumerate every subarray.</p>
                    <h3>Dry Run</h3><p>Track each sum.</p>
                </div>
                <div><h3>Solution</h3></div>
                <div class="codeGroup">
                    <button class="text-(--color-text-primary)">C++</button>
                    <div class="codePreview"><code>int bruteForce() {}</code></div>
                </div>
                <div class="article"><h3>Complexity Analysis</h3><p>O(n cubed)</p></div>
            </article>
            <article class="articleSection">
                <div class="article">
                    <h3>Optimal (Positive and Negative Numbers)</h3><h3>Approach</h3>
                    <p>Use prefix sums and earliest indices.</p>
                </div>
                <div><h3>Solution</h3></div>
                <div class="codeGroup">
                    <button class="text-(--color-text-primary)">C++</button>
                    <div class="codePreview"><code>int optimal() {}</code></div>
                </div>
                <div class="article"><h3>Complexity Analysis</h3><p>O(n)</p></div>
            </article>`
        }));

        const result = await scrapeArticle(page, articleUrl);

        assert.match(result['Brute Force'].description, /Enumerate every subarray\./);
        assert.match(result['Brute Force'].description, /Track each sum\./);
        assert.equal(result['Brute Force'].code['C++'], 'int bruteForce() {}');
        assert.equal(result['Brute Force'].complexity, 'O(n cubed)');
        assert.match(result['Optimal (Positive and Negative Numbers)'].description, /Use prefix sums and earliest indices\./);
        assert.equal(result['Optimal (Positive and Negative Numbers)'].code['C++'], 'int optimal() {}');
        assert.equal(result['Optimal (Positive and Negative Numbers)'].complexity, 'O(n)');
    } finally {
        await page.close();
    }
});

test('extracts an explicitly labelled problem statement', async () => {
    const page = await browser.newPage();
    try {
        const articleUrl = 'https://scraper.test/explicit-statement';
        await page.route(articleUrl, route => route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: '<article class="articleSection"><div class="article"><h2>Problem Statement</h2><p>Return the largest value in the input array.</p></div></article>'
        }));

        const result = await scrapeArticle(page, articleUrl);

        assert.equal(result['Problem Statement'].description, 'Return the largest value in the input array.');
    } finally {
        await page.close();
    }
});

test('extracts statement text from a practice problem page', async () => {
    const page = await browser.newPage();
    try {
        const practiceUrl = 'https://scraper.test/practice';
        await page.route(practiceUrl, route => route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: `<main class="ProblemTabset-module__main">
                <h1>1. Example Problem</h1>
                <div class="ProblemPanel-module__richText"><p>Return the first missing value.</p></div>
                <section><h3>Example 1</h3><div class="ProblemPanel-module__richText"><p>Input: [1, 3]</p></div></section>
            </main>`
        }));

        const statement = await scrapeProblemStatement(page, practiceUrl);

        assert.equal(statement, 'Return the first missing value.');
    } finally {
        await page.close();
    }
});

test('extracts introductory text after a repeated article title', async () => {
    const page = await browser.newPage();
    try {
        const articleUrl = 'https://scraper.test/article-intro';
        await page.route(articleUrl, route => route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: `<h1>Left and Right Views of a Binary Tree</h1>
                <article class="articleSection">
                    <div class="article">
                        <h2>Left and Right View of a Binary Tree</h2>
                        <p>Return the nodes visible from the left and right sides.</p>
                        <h3>Examples</h3><p>Example data.</p>
                    </div>
                </article>`
        }));

        const statement = await scrapeProblemStatement(page, articleUrl);

        assert.equal(statement, 'Return the nodes visible from the left and right sides.');
    } finally {
        await page.close();
    }
});

test('parses complete and input-only examples without including explanations', () => {
    const examples = `Example 1:
Input: arr = [2, 1]
Output: [1, 2]
Explanation: The values are sorted.

Example 2:
Input Format: N = 3
Result: True
Explanation: The input and result use alternate labels.

Example 3:
Input: N = 6
Output:
`;

    assert.deepEqual(parseExampleTestCases(examples), [
        { input: 'arr = [2, 1]', expected: '[1, 2]' },
        { input: 'N = 3', expected: 'True' },
        { input: 'N = 6', expected: '' }
    ]);
});

test('treats scraped records without saved content as incomplete', () => {
    assert.equal(hasScrapedContent({ scraped: true, solutions: {} }), false);
    assert.equal(hasScrapedContent({ scraped: true, solutions: [] }), false);
    assert.equal(hasScrapedContent({ scraped: true, solutions: { Examples: { description: 'Input: 2' } } }), true);
});

test('scrapes structured examples from a practice page', async () => {
    const page = await browser.newPage();
    try {
        const practiceUrl = 'https://scraper.test/practice-examples';
        await page.route(practiceUrl, route => route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: `<main class="ProblemTabset-module__main">
                <div class="ProblemPanel-module__richText"><p>Return the sorted array.</p></div>
                <section>
                    <h3>Example 1</h3>
                    <div class="ProblemPanel-module__richText">
                        <p><strong>Input</strong>: nums = [3, 1]</p>
                        <p><strong>Output</strong>: [1, 3]</p>
                        <p><strong>Explanation</strong>: Sort the values.</p>
                    </div>
                </section>
            </main>`
        }));

        const result = await scrapePracticeProblem(page, practiceUrl);

        assert.equal(result.statement, 'Return the sorted array.');
        assert.deepEqual(result.testCases, [
            { input: 'nums = [3, 1]', expected: '[1, 3]' }
        ]);
    } finally {
        await page.close();
    }
});

test('scrapes examples from modern article sections', async () => {
    const page = await browser.newPage();
    try {
        const articleUrl = 'https://scraper.test/article-examples';
        await page.route(articleUrl, route => route.fulfill({
            status: 200,
            contentType: 'text/html',
            body: `<h1>Quick Sorting</h1>
                <article class="articleSection">
                    <section class="exampleSection">
                        <h3>Example 1</h3>
                        <p>Input: arr = [3, 1]</p>
                        <p>Output: [1, 3]</p>
                    </section>
                </article>`
        }));

        const result = await scrapeArticleTestCases(page, articleUrl);

        assert.equal(result.title, 'Quick Sorting');
        assert.deepEqual(result.testCases, [
            { input: 'arr = [3, 1]', expected: '[1, 3]' }
        ]);
    } finally {
        await page.close();
    }
});
