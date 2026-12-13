import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { parseExampleTestCases, loadDatabase, saveDatabase, scrapeArticleTestCases, scrapePracticeProblem } from './scraper.js';

const DATA_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'parsed_sheet.json');
const WORKER_COUNT = 3;
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function flattenProblems(database) {
    return database.flatMap(category =>
        category.subcategories.flatMap(subcategory => subcategory.problems)
    );
}

function groupByUrl(problems, getUrl) {
    const groups = new Map();
    for (const problem of problems) {
        const url = getUrl(problem);
        if (!url) continue;
        if (!groups.has(url)) groups.set(url, []);
        groups.get(url).push(problem);
    }
    return groups;
}

function normalizedWords(text) {
    const ignored = new Set(['a', 'an', 'and', 'are', 'for', 'in', 'is', 'of', 'on', 'or', 'the', 'to', 'using', 'with']);
    return String(text || '')
        .toLowerCase()
        .replace(/^\s*\d+\.?\s*/, '')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .split(/\s+/)
        .map(word => word.replace(/s$/, ''))
        .filter(word => word && !ignored.has(word));
}

function titleMatches(problemName, sourceTitle) {
    const problemWords = new Set(normalizedWords(problemName));
    const sourceWords = new Set(normalizedWords(sourceTitle));
    if (!problemWords.size || !sourceWords.size) return false;
    const overlap = [...problemWords].filter(word => sourceWords.has(word)).length;
    return overlap / Math.min(problemWords.size, sourceWords.size) >= 0.5;
}

function applicableProblems(problems, sourceTitle) {
    const distinctNames = new Set(problems.map(problem => problem.problem_name.trim().toLowerCase()));
    if (distinctNames.size <= 1) return problems;
    return problems.filter(problem => titleMatches(problem.problem_name, sourceTitle));
}

async function fetchGroups(browserContext, groups, scrape, failures, results) {
    const jobs = [...groups.entries()];
    let nextJob = 0;
    const workers = Array.from({ length: Math.min(WORKER_COUNT, jobs.length) }, async () => {
        const page = await browserContext.newPage();
        try {
            while (nextJob < jobs.length) {
                const [url] = jobs[nextJob++];
                try {
                    results.set(url, await scrape(page, url));
                    console.log(`Fetched examples from ${url}`);
                } catch (error) {
                    const message = error instanceof Error ? error.message : String(error);
                    failures.push({ url, message });
                    console.warn(`Could not fetch examples from ${url}: ${message}`);
                }
            }
        } finally {
            await page.close();
        }
    });
    await Promise.all(workers);
}

const database = loadDatabase();
const problems = flattenProblems(database);
if (!problems.length) throw new Error('No problems were found in parsed_sheet.json.');
const initialStat = fs.statSync(DATA_FILE);
const failures = [];
const fetched = new Map();

for (const problem of problems) {
    if (Array.isArray(problem.test_cases) && problem.test_cases.length) continue;
    const cases = parseExampleTestCases(problem.solutions?.Examples?.description || '');
    if (cases.length) problem.test_cases = cases;
}

const practiceGroups = groupByUrl(
    problems.filter(problem => !problem.test_cases?.length && (problem.practice || problem.plus)),
    problem => new URL(problem.practice || problem.plus, 'https://takeuforward.org').toString()
);
const articleGroups = () => groupByUrl(
    problems.filter(problem => !problem.test_cases?.length && problem.article && !/\/practice\//i.test(problem.article)),
    problem => problem.article
);

const browser = await chromium.launch({ headless: true });
try {
    const context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        userAgent: USER_AGENT
    });
    await fetchGroups(
        context,
        practiceGroups,
        async (page, url) => scrapePracticeProblem(page, url),
        failures,
        fetched
    );

    for (const [url, group] of practiceGroups) {
        const result = fetched.get(url);
        if (!result?.testCases.length) continue;
        for (const problem of applicableProblems(group, result.title)) {
            if (!problem.test_cases?.length) problem.test_cases = result.testCases;
        }
    }

    const remainingArticleGroups = articleGroups();
    fetched.clear();
    await fetchGroups(
        context,
        remainingArticleGroups,
        async (page, url) => /\/practice\/dsa\//i.test(url)
            ? scrapePracticeProblem(page, url)
            : scrapeArticleTestCases(page, url),
        failures,
        fetched
    );

    for (const [url, group] of remainingArticleGroups) {
        const result = fetched.get(url);
        if (!result?.testCases.length) continue;
        for (const problem of applicableProblems(group, result.title)) {
            if (!problem.test_cases?.length) problem.test_cases = result.testCases;
        }
    }
} finally {
    await browser.close();
}

const currentStat = fs.statSync(DATA_FILE);
if (currentStat.mtimeMs !== initialStat.mtimeMs || currentStat.size !== initialStat.size) {
    throw new Error('parsed_sheet.json changed while examples were being fetched; refusing to overwrite newer data. Re-run the backfill.');
}

saveDatabase(database);
const withCases = problems.filter(problem => problem.test_cases?.length).length;
console.log(`Saved test cases for ${withCases}/${problems.length} problems; ${failures.length} source page(s) failed.`);
