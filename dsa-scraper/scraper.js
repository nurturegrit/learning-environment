import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';

const DATA_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'parsed_sheet.json');

// Load the database
export function loadDatabase() {
    if (fs.existsSync(DATA_FILE)) {
        try {
            return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        } catch (e) {
            console.error('Error reading database file, returning empty array', e);
            return [];
        }
    }
    return [];
}

// Save the database
export function saveDatabase(data) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

export function hasScrapedContent(problem) {
    return Boolean(problem?.solutions && Object.keys(problem.solutions).length > 0);
}

export function parseExampleTestCases(text) {
    const cases = [];
    let input = '';
    let expected = '';
    let field = null;
    let hasInput = false;

    const saveCase = () => {
        if (hasInput && input.trim()) {
            cases.push({ input: input.trim(), expected: expected.trim() });
        }
        input = '';
        expected = '';
        field = null;
        hasInput = false;
    };

    for (const rawLine of String(text || '').split(/\r?\n/)) {
        const line = rawLine.replace(/^\s*Example\s*\d*\s*:?\s*/i, '').trim();
        const inputMatch = line.match(/^(?:Input(?:\s+Format)?|Sample\s+Input)\s*[:：]\s*(.*)$/i);
        const expectedMatch = line.match(/^(?:Expected\s+)?(?:Output(?:\s+Format)?|Result)\s*[:：]\s*(.*)$/i);

        if (inputMatch) {
            if (hasInput) saveCase();
            hasInput = true;
            field = 'input';
            input = inputMatch[1];
        } else if (expectedMatch) {
            field = 'expected';
            expected = expectedMatch[1];
        } else if (/^(?:Explanation|Constraints|Note)\s*[:：]/i.test(line)) {
            field = null;
        } else if (field && line) {
            if (field === 'input') input += `${input ? '\n' : ''}${line}`;
            else expected += `${expected ? '\n' : ''}${line}`;
        }
    }

    saveCase();
    return cases;
}

async function extractProblemStatement(page) {
    return page.evaluate(() => {
        const getTextAfterHeading = heading => {
            const text = [];
            for (let sibling = heading.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
                if (/^H[1-6]$/.test(sibling.tagName) || sibling.querySelector('h2, h3, h4')) break;
                const content = sibling.innerText.trim();
                if (content) text.push(content);
            }
            return text.join('\n\n');
        };
        const statementDetails = Array.from(document.querySelectorAll('details')).find(details =>
            /^(problem statement|problem)$/i.test(details.querySelector('summary')?.innerText.trim() || '')
        );
        if (statementDetails) {
            const clone = statementDetails.cloneNode(true);
            clone.querySelector('summary')?.remove();
            const statement = clone.innerText.trim();
            if (statement) return statement;
        }

        const practiceRoot = document.querySelector('main[class*="ProblemTabset"]');
        if (practiceRoot) {
            const richTextBlocks = Array.from(practiceRoot.querySelectorAll('[class*="ProblemPanel"][class*="richText"]'));
            for (const block of richTextBlocks) {
                if (block.className.toString().includes('constraintsBox')) continue;
                const parentSection = block.closest('section');
                const heading = parentSection?.querySelector('h2, h3, h4');
                if (heading && /^Example\b/i.test(heading.innerText.trim())) continue;
                const statement = block.innerText.trim();
                if (statement) return statement;
            }
        }

        const statementHeading = Array.from(document.querySelectorAll('h1, h2, h3, h4'))
            .find(heading => /^(problem statement|problem)$/i.test(heading.innerText.trim()));
        if (statementHeading) {
            const statement = getTextAfterHeading(statementHeading);
            if (statement) return statement;
        }

        const sections = Array.from(document.querySelectorAll('article[class*="articleSection"]'));
        const contentBlocks = sections.flatMap(section =>
            Array.from(section.children).filter(element => element.matches('div[class*="article"]'))
        );
        const isApproachHeading = heading => {
            const title = heading.innerText.trim();
            return /\bapproach\b/i.test(title) && !/^(why|which|how|what|does|can|is|are)\b/i.test(title);
        };
        const intro = contentBlocks.find(block =>
            !Array.from(block.querySelectorAll('h2, h3, h4')).some(isApproachHeading)
        );
        if (!intro) return '';

        const pageTitle = document.querySelector('h1')?.innerText.trim() || '';
        const normalizeTitle = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).map(word => word.replace(/s$/, ''));
        const pageTitleWords = normalizeTitle(pageTitle);
        const paragraphs = [];
        let skippedPageTitle = false;
        for (const child of intro.children) {
            if (/^H[1-6]$/.test(child.tagName)) {
                const headingWords = normalizeTitle(child.innerText.trim());
                const matchesPageTitle = pageTitleWords.length > 0
                    && headingWords.length > 0
                    && headingWords.every((word, index) => pageTitleWords[index] === word);
                if (!skippedPageTitle && matchesPageTitle) {
                    skippedPageTitle = true;
                    continue;
                }
                break;
            }
            const text = child.innerText.trim();
            if (text) paragraphs.push(text);
        }
        return paragraphs.join('\n\n');
    });
}

export async function scrapeProblemStatement(page, url, fallbackUrl = null) {
    const urls = [...new Set([url, fallbackUrl].filter(Boolean))];
    const errors = [];
    for (const targetUrl of urls) {
        try {
            const response = await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
            if (response && response.status() >= 400) {
                throw new Error(`HTTP ${response.status()}`);
            }

            await page.waitForTimeout(500);
            const isCloudflare = await page.evaluate(() =>
                document.title.includes('Cloudflare')
                || !!document.querySelector('#challenge-running')
                || !!document.querySelector('#cf-challenge-stage')
            );
            if (isCloudflare) throw new Error('Cloudflare challenge');

            const statement = await extractProblemStatement(page);
            if (statement) return statement;
        } catch (error) {
            errors.push(`${targetUrl}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    if (errors.length === urls.length) {
        throw new Error(`Could not load a statement source. ${errors.join('; ')}`);
    }
    return '';
}

export async function scrapePracticeProblem(page, url) {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (response && response.status() >= 400) {
        throw new Error(`Practice page request failed with HTTP ${response.status()}: ${url}`);
    }

    await page.waitForTimeout(500);
    const isCloudflare = await page.evaluate(() =>
        document.title.includes('Cloudflare')
        || !!document.querySelector('#challenge-running')
        || !!document.querySelector('#cf-challenge-stage')
    );
    if (isCloudflare) throw new Error(`Cloudflare challenge while loading practice page: ${url}`);

    const statement = await extractProblemStatement(page);
    const title = await page.evaluate(() => document.querySelector('h1')?.innerText.trim() || '');
    const exampleTexts = await page.evaluate(() => {
        const root = document.querySelector('main[class*="ProblemTabset"]') || document;
        return Array.from(root.querySelectorAll('[class*="ProblemPanel"][class*="richText"]'))
            .filter(block => {
                const section = block.closest('section');
                const heading = section?.querySelector('h2, h3, h4');
                return /^Example\b/i.test(heading?.innerText.trim() || '');
            })
            .map(block => block.innerText.trim())
            .filter(Boolean);
    });

    return {
        title: (title || '').trim(),
        statement,
        testCases: exampleTexts.flatMap(parseExampleTestCases)
    };
}

export async function scrapeArticleTestCases(page, url) {
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (response && response.status() >= 400) {
        throw new Error(`Article request failed with HTTP ${response.status()}: ${url}`);
    }

    await page.waitForTimeout(1000);
    const { title, examplesText } = await page.evaluate(() => {
        const examplesDetails = Array.from(document.querySelectorAll('details')).find(details =>
            /^Examples?$/i.test(details.querySelector('summary')?.innerText.trim() || '')
        );
        if (examplesDetails) {
            const clone = examplesDetails.cloneNode(true);
            clone.querySelector('summary')?.remove();
            return {
                title: document.querySelector('h1')?.innerText.trim() || document.title,
                examplesText: clone.innerText.trim()
            };
        }

        const exampleSections = Array.from(document.querySelectorAll('article[class*="articleSection"] section'))
            .filter(section => /^Example\b/i.test(section.querySelector('h2, h3, h4')?.innerText.trim() || ''));
        if (exampleSections.length) {
            return {
                title: document.querySelector('h1')?.innerText.trim() || document.title,
                examplesText: exampleSections.map(section => section.innerText.trim()).join('\n')
            };
        }

        const examplesHeading = Array.from(document.querySelectorAll('h2, h3, h4'))
            .find(heading => /^Examples?$/i.test(heading.innerText.trim()));
        if (!examplesHeading) {
            return { title: document.querySelector('h1')?.innerText.trim() || document.title, examplesText: '' };
        }

        const text = [];
        for (let sibling = examplesHeading.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
            if (/^H[1-6]$/.test(sibling.tagName)) break;
            const content = sibling.innerText.trim();
            if (content) text.push(content);
        }
        return {
            title: document.querySelector('h1')?.innerText.trim() || document.title,
            examplesText: text.join('\n')
        };
    });

    return { title, testCases: parseExampleTestCases(examplesText) };
}

// Scrape a single article URL
export async function scrapeArticle(page, url) {
    console.log(`Navigating to ${url}...`);
    
    // Go to URL and wait for page to be loaded
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    if (response && response.status() >= 400) {
        throw new Error(`Article request failed with HTTP ${response.status()}: ${url}`);
    }
    
    // Check if Cloudflare is present
    const isCloudflare = await page.evaluate(() => {
        return document.title.includes('Cloudflare') || !!document.querySelector('#challenge-running') || !!document.querySelector('#cf-challenge-stage');
    });
    
    if (isCloudflare) {
        console.log('Cloudflare detected! Waiting for user to bypass captcha in headful browser...');
        // Wait up to 5 minutes for the user to bypass captcha
        await page.waitForFunction(() => {
            return !document.title.includes('Cloudflare') && !document.querySelector('#challenge-running') && !document.querySelector('#cf-challenge-stage');
        }, { timeout: 300000 });
        console.log('Bypassed Cloudflare successfully!');
    }
    
    // Give it a second to render JavaScript hydration
    await page.waitForTimeout(1500);
    
    // Wait for code blocks to render if it's a coding problem page
    const hasCodeTabs = await page.evaluate(() => {
        return !!document.querySelector('.code-tabs') || !!document.querySelector('.code-content') || Array.from(document.querySelectorAll('summary')).some(s => s.innerText.trim() === 'Code');
    });
    
    if (hasCodeTabs) {
        await page.waitForSelector('.code-block', { state: 'attached', timeout: 10000 }).catch(() => {});
    }

    // Extract approaches and code blocks using browser DOM query
    let result = await page.evaluate(() => {
        const detailsElements = Array.from(document.querySelectorAll('details'));
        const data = {};
        
        if (detailsElements.length > 0) {
            let currentApproach = 'General';

            for (const details of detailsElements) {
                const summary = details.querySelector('summary');
                if (!summary) continue;

                const summarySpan = summary.querySelector('span');
                const summaryText = (summarySpan ? summarySpan.textContent : summary.textContent).replace(/[\r\n\t]/g, ' ').trim();
                console.log('Evaluator: Found Details summaryText = "' + summaryText + '"');
                
                // Clone details and remove summary to get clean text
                const clone = details.cloneNode(true);
                const cloneSummary = clone.querySelector('summary');
                if (cloneSummary) cloneSummary.remove();
                const detailsContentText = clone.innerText.trim();

                if (summaryText === 'Examples') {
                    data['Examples'] = {
                        title: 'Examples',
                        description: detailsContentText
                    };
                } else if (summaryText === 'Video Explanation') {
                    data['Video Explanation'] = {
                        title: 'Video Explanation',
                        description: detailsContentText
                    };
                } else if (
                    summaryText.toLowerCase().includes('approach') || 
                    summaryText.toLowerCase().includes('force') || 
                    summaryText.toLowerCase().includes('better') || 
                    summaryText.toLowerCase().includes('optimal') || 
                    summaryText.toLowerCase().includes('naive')
                ) {
                    currentApproach = summaryText;
                    
                    // Extract code blocks nested inside the approach details block (for standard page layout)
                    const codeBlocks = Array.from(details.querySelectorAll('.code-block'));
                    const codes = {};
                    for (const block of codeBlocks) {
                        const lang = block.getAttribute('data-lang') || 'unknown';
                        const codeEl = block.querySelector('code, pre');
                        if (codeEl) {
                            codes[lang] = codeEl.textContent.trim();
                        }
                    }
                    
                    data[currentApproach] = {
                        title: currentApproach,
                        description: detailsContentText,
                        code: codes,
                        complexity: ''
                    };
                } else if (summaryText === 'Code') {
                    console.log('Found Code details block. Querying .code-block elements inside details...');
                    const codeBlocks = Array.from(details.querySelectorAll('.code-block'));
                    console.log('Number of code blocks found: ' + codeBlocks.length);
                    const codes = {};
                    for (const block of codeBlocks) {
                        const lang = block.getAttribute('data-lang') || 'unknown';
                        const codeEl = block.querySelector('code, pre');
                        console.log('  Block data-lang: ' + lang + ', code/pre element found: ' + (!!codeEl));
                        if (codeEl) {
                            codes[lang] = codeEl.textContent.trim();
                            console.log('    Scraped code text length: ' + codes[lang].length);
                        }
                    }
                    
                    // Fallback: if no .code-block elements are found, try pre blocks
                    if (Object.keys(codes).length === 0) {
                        const preBlocks = Array.from(details.querySelectorAll('pre'));
                        for (const pre of preBlocks) {
                            let lang = 'unknown';
                            const codeTag = pre.querySelector('code');
                            if (codeTag && codeTag.getAttribute('lang')) {
                                lang = codeTag.getAttribute('lang');
                            } else if (pre.getAttribute('class') && pre.getAttribute('class').includes('language-')) {
                                const match = pre.getAttribute('class').match(/language-(\w+)/);
                                if (match) lang = match[1];
                            }
                            const text = codeTag ? codeTag.textContent : pre.textContent;
                            codes[lang] = text.trim();
                        }
                    }

                    if (!data[currentApproach]) {
                        data[currentApproach] = { title: currentApproach, code: {}, complexity: '' };
                    }
                    data[currentApproach].code = codes;
                } else if (summaryText === 'Complexity Analysis') {
                    if (!data[currentApproach]) {
                        data[currentApproach] = { title: currentApproach, code: {}, complexity: '' };
                    }
                    data[currentApproach].complexity = detailsContentText;
                }
            }
        }
        
        // Fallback for conceptual tutorials or pages with no details tags
        if (Object.keys(data).length === 0) {
            const preBlocks = Array.from(document.querySelectorAll('pre'));
            let snippetCount = 1;
            
            for (const pre of preBlocks) {
                let lang = 'unknown';
                const codeTag = pre.querySelector('code');
                if (codeTag && codeTag.getAttribute('lang')) {
                    lang = codeTag.getAttribute('lang');
                } else if (pre.getAttribute('class') && pre.getAttribute('class').includes('language-')) {
                    const match = pre.getAttribute('class').match(/language-(\w+)/);
                    if (match) lang = match[1];
                }
                
                const text = codeTag ? codeTag.innerText : pre.innerText;
                const codeText = text.trim();
                
                // Only capture blocks that look like actual code snippets (not headers or very short text)
                if (codeText.length > 20) {
                    const approachName = `Snippet ${snippetCount}`;
                    data[approachName] = {
                        title: approachName,
                        description: `Conceptual tutorial code snippet #${snippetCount}`,
                        code: { [lang]: codeText },
                        complexity: 'N/A (Conceptual Tutorial)'
                    };
                    snippetCount++;
                }
            }
        }
        
        return data;
    });

    const articleData = await page.evaluate(() => {
        const sections = Array.from(document.querySelectorAll('article[class*="articleSection"]'));
        const data = {};
        const approaches = [];
        const getTextAfterHeading = heading => {
            const text = [];
            for (let sibling = heading.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
                if (/^H[1-6]$/.test(sibling.tagName) || sibling.querySelector('h2, h3, h4')) break;
                const content = sibling.innerText.trim();
                if (content) text.push(content);
            }
            return text.join('\n\n');
        };
        const isApproachHeading = heading => {
            const title = heading.innerText.trim();
            return (
                (
                    /\bapproach\b/i.test(title)
                    && !/^Approach$/i.test(title)
                    && !/^(why|which|how|what|does|can|is|are)\b/i.test(title)
                )
                || /^(brute\s*force|naive|better|optimal)\b/i.test(title)
            );
        };
        const getApproachHeading = element => {
            const headings = Array.from(element.querySelectorAll('h2, h3, h4'));
            const explicitHeading = headings.find(isApproachHeading);
            if (explicitHeading) return explicitHeading;

            const approachSubheadingIndex = headings.findIndex(heading => /^Approach$/i.test(heading.innerText.trim()));
            if (approachSubheadingIndex > 0) {
                return headings.slice(0, approachSubheadingIndex)
                    .reverse()
                    .find(heading => !/^(algorithm|complexity analysis|dry run|examples?|solution)$/i.test(heading.innerText.trim()));
            }
            return null;
        };

        const exampleBlocks = sections.flatMap(section =>
            Array.from(section.children)
                .filter(child => Array.from(child.querySelectorAll('h2, h3, h4'))
                    .some(heading => /^Examples?(?:\s+\d+)?$/i.test(heading.innerText.trim())))
                .map(child => child.innerText.trim())
        );
        const examples = [...new Set(exampleBlocks)].join('\n\n')
            || Array.from(document.querySelectorAll('[class*="exampleSection"]'))
                .map(element => element.innerText.trim())
                .filter(Boolean)
                .join('\n\n');
        if (examples) {
            data.Examples = { title: 'Examples', description: examples };
        }

        for (let sectionIndex = 0; sectionIndex < sections.length; sectionIndex++) {
            const section = sections[sectionIndex];
            const children = Array.from(section.children);
            for (let childIndex = 0; childIndex < children.length; childIndex++) {
                const content = children[childIndex];
                if (!content.matches('div[class*="article"]')) continue;
                const approachHeading = getApproachHeading(content);
                if (!approachHeading) continue;

                const headings = Array.from(content.querySelectorAll('h2, h3, h4'));
                const approachBodyHeading = headings.find(heading => /^Approach$/i.test(heading.innerText.trim()))
                    || approachHeading;
                const algorithmHeading = headings.find(heading => /^Algorithm$/i.test(heading.innerText.trim()));
                const dryRunHeading = headings.find(heading => /^Dry Run$/i.test(heading.innerText.trim()));
                const descriptionParts = [
                    getTextAfterHeading(approachBodyHeading),
                    algorithmHeading && `Algorithm\n${getTextAfterHeading(algorithmHeading)}`,
                    dryRunHeading && getTextAfterHeading(dryRunHeading)
                ].filter(Boolean);

                let codeChildIndex = -1;
                let complexity = '';
                for (let nextIndex = childIndex; nextIndex < children.length; nextIndex++) {
                    const nextChild = children[nextIndex];
                    if (nextIndex > childIndex && nextChild.matches('div[class*="article"]') && getApproachHeading(nextChild)) break;

                    if (codeChildIndex === -1 && nextChild.querySelector('[class*="codePreview"]')) {
                        codeChildIndex = nextIndex;
                    }

                    const complexityHeading = Array.from(nextChild.querySelectorAll('h2, h3, h4'))
                        .find(heading => /^Complexity Analysis:?$/i.test(heading.innerText.trim()));
                    if (complexityHeading) {
                        complexity = getTextAfterHeading(complexityHeading);
                        break;
                    }
                }

                approaches.push({
                    sectionIndex,
                    codeChildIndex,
                    title: approachHeading.innerText.trim(),
                    description: descriptionParts.join('\n\n'),
                    complexity
                });
            }
        }

        if (!sections.length && !Object.keys(data).length) return null;
        if (!Object.keys(data).length && !approaches.length) return null;
        return { data, approaches };
    });

    if (articleData) {
        result = Object.fromEntries(Object.entries(result).filter(([key]) => !/^Snippet \d+$/.test(key)));
        Object.assign(result, articleData.data);

        for (const approach of articleData.approaches) {
            const codeByLanguage = {};
            if (approach.codeChildIndex >= 0) {
                const section = page.locator('article[class*="articleSection"]').nth(approach.sectionIndex);
                const codeBlock = section.locator('xpath=./*').nth(approach.codeChildIndex);
                const languages = await codeBlock.locator('button').evaluateAll(buttons => {
                    const supported = new Set(['C++', 'Python', 'Java', 'JavaScript']);
                    return [...new Set(buttons.map(button => button.innerText.trim()).filter(text => supported.has(text)))];
                });
                const getCode = () => codeBlock.locator('[class*="codePreview"] code').evaluateAll(lines =>
                    lines.map(line => (line.textContent || '').replace(/\u00a0/g, ' ')).join('\n').trimEnd()
                );
                let previousCode = await getCode();

                for (const language of languages) {
                    const button = codeBlock.getByRole('button', { name: language, exact: true });
                    const isActive = await button.evaluate(element => element.className.includes('text-(--color-text-primary)'));
                    if (!isActive) {
                        await button.click();
                        await page.waitForFunction(({ sectionIndex, codeChildIndex, previous }) => {
                            const section = document.querySelectorAll('article[class*="articleSection"]')[sectionIndex];
                            const codeBlock = section?.children[codeChildIndex];
                            if (!codeBlock) return false;
                            const current = Array.from(codeBlock.querySelectorAll('[class*="codePreview"] code'))
                                .map(line => (line.textContent || '').replace(/\u00a0/g, ' '))
                                .join('\n')
                                .trimEnd();
                            return current.length > 0 && current !== previous;
                        }, {
                            sectionIndex: approach.sectionIndex,
                            codeChildIndex: approach.codeChildIndex,
                            previous: previousCode
                        }, { timeout: 5000 });
                    }

                    const code = await getCode();
                    if (code) codeByLanguage[language] = code;
                    previousCode = code;
                }
            }

            result[approach.title] = {
                title: approach.title,
                description: approach.description,
                code: codeByLanguage,
                complexity: approach.complexity
            };
        }
    }

    if (!result['Problem Statement']) {
        const statement = await extractProblemStatement(page);
        if (statement) {
            result['Problem Statement'] = { title: 'Problem Statement', description: statement };
        }
    }

    return result;
}

// Scraper loop orchestrator
export class ScraperOrchestrator {
    constructor(broadcastCallback) {
        this.broadcast = broadcastCallback; // Function to notify Web UI
        this.isRunning = false;
        this.isPaused = false;
        this.browser = null;
        this.page = null;
        this.db = loadDatabase();
    }

    log(message, type = 'info') {
        console.log(`[Scraper] [${type.toUpperCase()}] ${message}`);
        this.broadcast({
            type: 'log',
            data: { message, type, timestamp: new Date().toISOString() }
        });
    }

    sendProgress() {
        // Calculate progress stats
        let total = 0;
        let scraped = 0;
        
        for (const category of this.db) {
            for (const sub of category.subcategories) {
                for (const prob of sub.problems) {
                    total++;
                    if (prob.scraped && hasScrapedContent(prob)) {
                        scraped++;
                    }
                }
            }
        }

        this.broadcast({
            type: 'progress',
            data: { total, scraped, percent: total > 0 ? Math.round((scraped / total) * 100) : 0 }
        });
    }

    async stop() {
        this.log('Stopping scraper...');
        this.isRunning = false;
        this.isPaused = false;
        if (this.browser) {
            try {
                await this.browser.close();
            } catch (e) {}
            this.browser = null;
            this.page = null;
        }
        this.broadcast({ type: 'status', data: { status: 'idle' } });
        this.log('Scraper stopped.');
    }

    pause() {
        if (this.isRunning && !this.isPaused) {
            this.isPaused = true;
            this.log('Scraping paused.');
            this.broadcast({ type: 'status', data: { status: 'paused' } });
        }
    }

    resume() {
        if (this.isRunning && this.isPaused) {
            this.isPaused = false;
            this.log('Scraping resumed.');
            this.broadcast({ type: 'status', data: { status: 'running' } });
        }
    }

    async start(selectedProblems = null) {
        if (this.isRunning) {
            this.log('Scraper is already running!', 'warning');
            return;
        }

        this.isRunning = true;
        this.isPaused = false;
        this.db = loadDatabase(); // Refresh db
        
        this.broadcast({ type: 'status', data: { status: 'running' } });
        this.log('Launching browser (headful mode)...');

        try {
            try {
                this.browser = await chromium.launch({
                    headless: false,
                    args: ['--disable-blink-features=AutomationControlled']
                });
            } catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                if (message.includes("Executable doesn't exist")) {
                    throw new Error('Playwright Chromium is not installed. Run `npx playwright install chromium` from the dsa-scraper directory.');
                }
                throw error;
            }
            const context = await this.browser.newContext({
                viewport: { width: 1280, height: 720 },
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            });
            this.page = await context.newPage();
            
            // Forward browser console logs to Node terminal
            this.page.on('console', msg => {
                this.log(`[Browser Console] ${msg.text()}`);
            });
            
            // Bypass webdriver detection
            await this.page.addInitScript(() => {
                Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
            });

            this.log('Browser launched successfully. Starting crawler loop...');

            // Build a flat queue of problems to scrape
            const queue = [];
            for (const category of this.db) {
                for (const sub of category.subcategories) {
                    for (const prob of sub.problems) {
                        // If selectedProblems is provided, scrape only those in the list
                        if (selectedProblems) {
                            if (selectedProblems.includes(prob.problem_id)) {
                                queue.push({ category, subcategory: sub, problem: prob });
                            }
                        } else if ((!prob.scraped || !hasScrapedContent(prob)) && (prob.article || prob.practice)) {
                            // By default, scrape unscraped problems with valid article URLs
                            queue.push({ category, subcategory: sub, problem: prob });
                        }
                    }
                }
            }

            this.log(`Queue size: ${queue.length} problems to scrape.`);
            this.sendProgress();

            for (let i = 0; i < queue.length; i++) {
                // Check if stopped
                if (!this.isRunning) break;

                // Handle pause loop
                while (this.isPaused && this.isRunning) {
                    await new Promise(r => setTimeout(r, 1000));
                }

                if (!this.isRunning) break;

                const { problem, subcategory, category } = queue[i];
                this.log(`[${i + 1}/${queue.length}] Scraping: "${problem.problem_name}" in ${subcategory.subcategory_name}...`);

                this.broadcast({
                    type: 'current_problem',
                    data: { problem_id: problem.problem_id, problem_name: problem.problem_name }
                });

                let targetUrl = problem.article || null;
                
                // If the URL is the patterns landing page, resolve the actual pattern URL dynamically
                if (targetUrl?.includes('must-do-pattern-problems-before-starting-dsa')) {
                    const patternId = problem.problem_name.toLowerCase().replace('pattern', '').trim();
                    this.log(`Resolving individual page URL for Pattern ${patternId}...`);
                    
                    try {
                        // Navigate to the pattern list page to resolve the link
                        await this.page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
                        
                        // Wait for table checkboxes to render (React hydration)
                        await this.page.waitForSelector('input[id^="pattern_"]', { timeout: 8000 }).catch(() => {});
                        
                        // Get the link matching the pattern ID
                        const resolvedUrl = await this.page.evaluate((id) => {
                            const cb = document.querySelector(`#pattern_${id}`);
                            if (cb) {
                                const tr = cb.closest('tr');
                                if (tr) {
                                    const a = tr.querySelector('a[href*="/pattern/"]');
                                    if (a) return a.href;
                                }
                            }
                            return null;
                        }, patternId);
                        
                        if (resolvedUrl) {
                            this.log(`Resolved Pattern ${patternId} to: ${resolvedUrl}`);
                            targetUrl = resolvedUrl;
                        } else {
                            this.log(`Could not resolve individual URL for Pattern ${patternId}, using landing page instead.`, 'warning');
                        }
                    } catch (resolveErr) {
                        this.log(`Error resolving pattern URL: ${resolveErr.message}. Falling back to landing page.`, 'warning');
                    }
                }

                try {
                    const result = targetUrl ? await scrapeArticle(this.page, targetUrl) : {};
                    let testCases = parseExampleTestCases(result.Examples?.description || '');
                    const practiceSource = problem.practice || problem.plus;
                    if (practiceSource && (!result['Problem Statement']?.description || !testCases.length)) {
                        const practiceUrl = new URL(practiceSource, 'https://takeuforward.org').toString();
                        const practiceProblem = await scrapePracticeProblem(this.page, practiceUrl);
                        if (!result['Problem Statement']?.description && practiceProblem.statement) {
                            result['Problem Statement'] = {
                                title: 'Problem Statement',
                                description: practiceProblem.statement
                            };
                        }
                        if (!testCases.length) testCases = practiceProblem.testCases;
                    }
                    if (Object.keys(result).length === 0) {
                        throw new Error('No content was extracted; existing problem data was left unchanged.');
                    }
                    
                    // Update DB in-memory
                    problem.solutions = result;
                    if (testCases.length) problem.test_cases = testCases;
                    problem.scraped = true;
                    problem.scraped_at = new Date().toISOString();
                    
                    // Save database after each success to prevent loss
                    saveDatabase(this.db);
                    
                    this.log(`Successfully scraped "${problem.problem_name}"`, 'success');
                    this.sendProgress();
                } catch (err) {
                    this.log(`Failed to scrape "${problem.problem_name}": ${err.message}`, 'error');
                }

                // Random delay to avoid Cloudflare triggers (2-4 seconds)
                const delay = 2000 + Math.random() * 2000;
                this.log(`Waiting ${Math.round(delay/1000)}s before next request...`);
                await new Promise(r => setTimeout(r, delay));
            }

            this.log('Scraper run finished.');
        } catch (e) {
            this.log(`Fatal scraper error: ${e.message}`, 'error');
        } finally {
            await this.stop();
        }
    }
}
