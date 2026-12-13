import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_FILE = path.join(ROOT, 'parsed_sheet.json');
const BASE_URL = 'https://takeuforward.org';
const SHEET_URL = `${BASE_URL}/prep-hub/strivers-a2z-dsa-sheet`;
const API_URL = 'https://backend-go.takeuforward.org/api/v2/syllabus/track?type=source&key=strivers-a2z-dsa-sheet';
const args = new Set(process.argv.slice(2));

if ([...args].some(arg => arg !== '--apply')) {
    throw new Error('Usage: node find_live_urls.js [--apply]');
}

function normalizeName(name) {
    return String(name)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function getLiveProblems(nodes, category = null, subcategory = null, result = []) {
    for (const node of nodes) {
        if (node.type === 'category') {
            const nextCategory = category || node;
            const nextSubcategory = category ? node : subcategory;
            getLiveProblems(node.children || [], nextCategory, nextSubcategory, result);
        } else if (node.type === 'problem') {
            result.push({ problem: node, category, subcategory });
        }
    }
    return result;
}

function getLiveLinks(problem) {
    const destination = problem.redirectTo;
    const article = typeof problem.blog_url === 'string' && problem.blog_url.trim()
        ? new URL(problem.blog_url, BASE_URL).href
        : destination?.layoutType === 'theory' && destination.contentType && destination.itemSlug
            ? new URL(`/learning/${destination.contentType}/${destination.itemSlug}`, BASE_URL).href
            : null;
    const practice = destination?.layoutType === 'practice' && destination.contentType && destination.itemSlug
        ? new URL(`/practice/${destination.contentType}/${destination.itemSlug}`, BASE_URL).href
        : null;

    if (!article && destination?.layoutType === 'theory' && destination.contentType && destination.itemSlug) {
        const url = new URL(`/learning/${destination.contentType}/${destination.itemSlug}`, BASE_URL);
        if (destination.subjectSlug) {
            url.searchParams.set('source', destination.subjectSlug);
        }
        return { article: url.href, practice };
    }

    return { article, practice };
}

function getLocalProblems(database) {
    return database.flatMap(category =>
        (category.subcategories || []).flatMap(subcategory =>
            (subcategory.problems || []).map(problem => ({ category, subcategory, problem }))
        )
    );
}

function findLocalMatch(liveEntry, byId, byName, matchedLocal) {
    const problem = liveEntry.problem;
    const idMatch = byId.get(String(problem.id));
    if (idMatch && !matchedLocal.has(idMatch)) return { match: idMatch };

    const matches = (byName.get(normalizeName(problem.label)) || [])
        .filter(entry => !matchedLocal.has(entry));
    if (matches.length === 1) return { match: matches[0] };
    if (matches.length > 1) return { ambiguous: true };
    return {};
}

function getOrCreateCategory(database, liveCategory) {
    const categoryId = String(liveCategory.id);
    let category = database.find(item => String(item.category_id) === categoryId)
        || database.find(item => normalizeName(item.category_name) === normalizeName(liveCategory.label));

    if (!category) {
        category = {
            category_id: categoryId,
            category_name: liveCategory.label,
            subcategories: []
        };
        database.push(category);
    }

    return category;
}

function getOrCreateSubcategory(category, liveSubcategory) {
    const subcategoryId = String(liveSubcategory.id);
    let subcategory = category.subcategories.find(item => String(item.subcategory_id) === subcategoryId)
        || category.subcategories.find(item => normalizeName(item.subcategory_name) === normalizeName(liveSubcategory.label));

    if (!subcategory) {
        subcategory = {
            subcategory_id: subcategoryId,
            subcategory_name: liveSubcategory.label,
            problems: []
        };
        category.subcategories.push(subcategory);
    }

    return subcategory;
}

function createLocalProblem(liveProblem, links) {
    return {
        problem_id: String(liveProblem.id),
        problem_name: liveProblem.label,
        article: links.article,
        practice: links.practice,
        youtube: null,
        leetcode: null,
        plus: null,
        editorial: null,
        link: null,
        difficulty: 'Unknown',
        scraped: false,
        solutions: {}
    };
}

async function fetchLiveProblems() {
    const response = await fetch(API_URL, {
        headers: {
            Origin: BASE_URL,
            Referer: SHEET_URL
        },
        signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) {
        throw new Error(`Live sheet request failed with HTTP ${response.status}`);
    }

    const payload = await response.json();
    if (!payload.success || !Array.isArray(payload.data?.syllabus)) {
        throw new Error(`Live sheet returned invalid data: ${payload.message || 'unknown response'}`);
    }

    return getLiveProblems(payload.data.syllabus);
}

const database = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const liveProblems = await fetchLiveProblems();
const localProblems = getLocalProblems(database);
const localById = new Map();
const localByName = new Map();

for (const entry of localProblems) {
    const { problem } = entry;
    localById.set(String(problem.problem_id), entry);
    const key = normalizeName(problem.problem_name);
    const candidates = localByName.get(key) || [];
    candidates.push(entry);
    localByName.set(key, candidates);
}

const foundUrls = [];
const newProblems = [];
const ambiguous = [];
const matchedLocal = new Set();

for (const liveEntry of liveProblems) {
    const result = findLocalMatch(liveEntry, localById, localByName, matchedLocal);
    if (result.ambiguous) {
        ambiguous.push(liveEntry.problem);
        continue;
    }

    const links = getLiveLinks(liveEntry.problem);
    if (result.match) {
        matchedLocal.add(result.match);
        if (links.article || links.practice) foundUrls.push({ problem: result.match.problem, links });
    } else {
        newProblems.push({ ...liveEntry, links });
    }
}

const changes = foundUrls.filter(({ problem, links }) =>
    problem.article !== links.article || problem.practice !== links.practice
);
const legacyPracticeLinks = localProblems.filter(entry =>
    !matchedLocal.has(entry)
    && typeof entry.problem.article === 'string'
    && /^https?:\/\/takeuforward\.org\/practice\//i.test(entry.problem.article)
);
const applyChanges = args.has('--apply');
if (applyChanges && (changes.length > 0 || legacyPracticeLinks.length > 0 || newProblems.length > 0)) {
    for (const { problem, links } of changes) {
        problem.article = links.article;
        problem.practice = links.practice;
    }

    for (const { problem } of legacyPracticeLinks) {
        problem.practice ||= problem.article;
        problem.article = null;
    }

    for (const { problem, category: liveCategory, subcategory: liveSubcategory, links } of newProblems) {
        if (!liveCategory || !liveSubcategory) {
            throw new Error(`Cannot categorize new live problem "${problem.label}".`);
        }
        const category = getOrCreateCategory(database, liveCategory);
        const subcategory = getOrCreateSubcategory(category, liveSubcategory);
        subcategory.problems.push(createLocalProblem(problem, links));
    }

    const temporaryFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(temporaryFile, `${JSON.stringify(database, null, 2)}\n`, 'utf8');
    fs.renameSync(temporaryFile, DATA_FILE);
}

console.log(`Live A2Z sheet problems: ${liveProblems.length}`);
console.log(`Local problems: ${localProblems.length}`);
console.log(`Existing live matches: ${matchedLocal.size}`);
console.log(`URLs found: ${foundUrls.length}`);
console.log(`URLs to update: ${changes.length}`);
console.log(`Legacy practice URLs to reclassify: ${legacyPracticeLinks.length}`);
console.log(`New live problems to add: ${newProblems.length}`);
console.log(`Existing local problems not in live sheet (kept): ${localProblems.length - matchedLocal.size}`);
console.log(`Ambiguous live matches left unchanged: ${ambiguous.length}`);
console.log(applyChanges
    ? `Updated ${changes.length} URL mappings, reclassified ${legacyPracticeLinks.length} legacy practice links, and added ${newProblems.length} problems in parsed_sheet.json.`
    : 'Preview only. Run with --apply to update URLs and add new problems.');

for (const { problem, links } of changes.slice(0, 10)) {
    console.log(`- URLs ${problem.problem_name}: article=${links.article || 'none'}, practice=${links.practice || 'none'}`);
}

for (const { problem, category, subcategory, links } of newProblems.slice(0, 10)) {
    console.log(`- NEW ${category?.label} / ${subcategory?.label} / ${problem.label}: article=${links.article || 'none'}, practice=${links.practice || 'none'}`);
}
