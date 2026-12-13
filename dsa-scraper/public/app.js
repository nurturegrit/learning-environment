// App Global State
let dsaSheet = [];
let selectedProblems = new Set();
let solvedProblems = new Set(JSON.parse(localStorage.getItem('solvedProblems') || '[]'));
let activeProblem = null;
let activeCategoryName = '';
let currentLanguage = 'cpp';
let ws = null;
const LAST_VIEWED_PROBLEM_KEY = 'lastViewedTopic';

// DOM Elements
const sheetTreeEl = document.getElementById('sheet-explorer-tree');
const searchInput = document.getElementById('search-input');
const filterInfo = document.getElementById('filter-info');
const selectAllCheckbox = document.getElementById('select-all-problems');
const selectionCountText = document.getElementById('selection-count');
const scrapeSelectedBtn = document.getElementById('btn-scrape-selected');
const scrapeSelectedText = document.getElementById('btn-sel-count');

const btnStart = document.getElementById('btn-start');
const btnPause = document.getElementById('btn-pause');
const btnResume = document.getElementById('btn-resume');
const btnStop = document.getElementById('btn-stop');
const btnExport = document.getElementById('btn-export');
const btnRandom = document.getElementById('btn-random');
const btnClearConsole = document.getElementById('btn-clear-console');
const consoleOutput = document.getElementById('console-output');

const statusIndicator = document.getElementById('status-indicator');
const progressText = document.getElementById('progress-text');
const progressFill = document.getElementById('progress-fill');

const viewerEmptyState = document.getElementById('viewer-empty-state');
const viewerContentState = document.getElementById('viewer-content-state');
const viewProbName = document.getElementById('view-problem-name');
const viewProbDifficulty = document.getElementById('view-problem-difficulty');
const viewProbCategory = document.getElementById('view-problem-category');
const problemStatementContent = document.getElementById('problem-statement-content');
const linkLeetcode = document.getElementById('link-leetcode');
const linkArticle = document.getElementById('link-article');
const linkPractice = document.getElementById('link-practice');
const btnToggleSolved = document.getElementById('btn-toggle-solved');
const approachSelect = document.getElementById('approach-select');
const langTabsContainer = document.getElementById('lang-tabs-container');
const codeDisplay = document.getElementById('code-display');
const complexityDisplay = document.getElementById('complexity-display');
const btnCopyCode = document.getElementById('btn-copy-code');
const btnOpenPythonRunner = document.getElementById('btn-open-python-runner');
const pythonRunnerDialog = document.getElementById('python-runner-dialog');
const btnClosePythonRunner = document.getElementById('btn-close-python-runner');
const pythonCodeInput = document.getElementById('python-code');
const pythonTestCaseList = document.getElementById('python-test-case-list');
const btnAddPythonTest = document.getElementById('btn-add-python-test');
const btnRunPython = document.getElementById('btn-run-python');
const pythonRunStatus = document.getElementById('python-run-status');
const pythonRunOutput = document.getElementById('python-run-output');
const pythonContextPath = document.getElementById('python-context-path');
const pythonContextTitle = document.getElementById('python-context-title');
const pythonContextContent = document.getElementById('python-context-content');
const pythonContextTabs = document.querySelector('.python-context-tabs');

let pythonRunnerWorker = null;
let pythonRunTimeout = null;
let pythonRunId = 0;
let activePythonTestCases = [];
let pythonCaseResults = [];
let activePythonProblemId = null;
let activePythonContextTab = 'problem';
const pythonDrafts = new Map();

function findTreeNode(selector, name) {
    const normalizedName = name.toLowerCase();
    return Array.from(document.querySelectorAll(selector))
        .find(node => node.dataset.name === normalizedName) || null;
}

// Initialize the Application
async function init() {
    updatePythonTestCaseLabels();
    setupEventListeners();
    await fetchSheetData();
    connectWebSocket();
}

// Fetch Striver Sheet JSON Database from Backend or Static File
async function fetchSheetData() {
    try {
        let response;
        try {
            response = await fetch('./api/sheet');
            if (!response.ok) throw new Error('API not available');
        } catch {
            response = await fetch('./parsed_sheet.json');
        }
        dsaSheet = await response.json();
        renderExplorerTree();
        updateFilterInfo();
        restoreLastViewedProblem();
    } catch (e) {
        console.error('Error fetching sheet data:', e);
        logToConsole(`Error: Failed to fetch sheet data: ${e.message}`, 'error');
    }
}

// Connect to WebSocket Server for Real-Time Updates
function connectWebSocket() {
    if (window.location.hostname.includes('github.io')) {
        logToConsole('[System] Running on GitHub Pages. Problem explorer, solutions, and random practice are active!', 'success');
        return;
    }

    const loc = window.location;
    const wsUri = (loc.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + loc.host;
    
    ws = new WebSocket(wsUri);
    
    ws.onopen = () => {
        logToConsole('[System] Connected to server feed.', 'success');
    };
    
    ws.onmessage = (event) => {
        const message = JSON.parse(event.data);
        handleWSMessage(message);
    };
    
    ws.onclose = () => {
        logToConsole('[System] Connection to server feed closed. Reconnecting in 3s...', 'warning');
        setTimeout(connectWebSocket, 3000);
    };
    
    ws.onerror = (err) => {
        console.error('WebSocket Error:', err);
    };
}

// Handle WebSocket updates
function handleWSMessage(msg) {
    const { type, data } = msg;
    
    switch (type) {
        case 'status':
            updateStatusUI(data.status);
            break;
            
        case 'progress':
            updateProgressUI(data);
            break;
            
        case 'current_problem':
            highlightActiveScraping(data.problem_id);
            break;
            
        case 'log':
            logToConsole(data.message, data.type);
            break;
    }
}

// Log utility for the UI terminal
function logToConsole(message, type = 'info') {
    const entry = document.createElement('div');
    entry.className = `log-entry log-${type}`;
    
    const time = new Date().toLocaleTimeString();
    entry.innerText = `[${time}] ${message}`;
    
    consoleOutput.appendChild(entry);
    consoleOutput.scrollTop = consoleOutput.scrollHeight;
}

function isProblemScraped(problem) {
    return Boolean(
        problem?.scraped
        && problem.solutions
        && Object.keys(problem.solutions).length > 0
    );
}

function addPythonTestCase(input = '', expected = '') {
    const testCase = document.createElement('div');
    testCase.className = 'python-test-case';

    const header = document.createElement('div');
    header.className = 'python-test-case-header';

    const title = document.createElement('strong');
    header.appendChild(title);

    const removeButton = document.createElement('button');
    removeButton.className = 'btn btn-icon btn-remove-python-test';
    removeButton.type = 'button';
    removeButton.setAttribute('aria-label', 'Remove test case');
    removeButton.textContent = 'x';
    header.appendChild(removeButton);

    const fields = document.createElement('div');
    fields.className = 'python-test-fields';

    const inputLabel = document.createElement('label');
    inputLabel.append('Input (stdin)');
    const inputArea = document.createElement('textarea');
    inputArea.className = 'python-test-input';
    inputArea.rows = 3;
    inputArea.spellcheck = false;
    inputArea.value = input;
    inputLabel.appendChild(inputArea);

    const expectedLabel = document.createElement('label');
    expectedLabel.append('Expected output');
    const expectedArea = document.createElement('textarea');
    expectedArea.className = 'python-test-expected';
    expectedArea.rows = 3;
    expectedArea.spellcheck = false;
    expectedArea.value = expected;
    expectedLabel.appendChild(expectedArea);

    fields.append(inputLabel, expectedLabel);
    testCase.append(header, fields);
    pythonTestCaseList.appendChild(testCase);
    updatePythonTestCaseLabels();
}

function updatePythonTestCaseLabels() {
    const testCases = Array.from(pythonTestCaseList.querySelectorAll('.python-test-case'));
    testCases.forEach((testCase, index) => {
        testCase.querySelector('strong').textContent = `Test case ${index + 1}`;
        testCase.querySelector('.btn-remove-python-test').disabled = testCases.length === 1;
    });
}

function getPythonTestCases() {
    return Array.from(pythonTestCaseList.querySelectorAll('.python-test-case'))
        .map(testCase => ({
            input: testCase.querySelector('.python-test-input').value,
            expected: testCase.querySelector('.python-test-expected').value
        }));
}

function savePythonDraft() {
    if (!activePythonProblemId) return;
    pythonDrafts.set(activePythonProblemId, {
        code: pythonCodeInput.value,
        testCases: getPythonTestCases()
    });
}

function resetPythonDraft(testCases = []) {
    pythonCodeInput.value = '# Write your Python solution here.\n';
    pythonTestCaseList.replaceChildren();
    const validTestCases = testCases.filter(testCase =>
        testCase
        && typeof testCase.input === 'string'
        && typeof testCase.expected === 'string'
    );
    if (validTestCases.length) {
        validTestCases.forEach(testCase => addPythonTestCase(testCase.input, testCase.expected));
    } else {
        addPythonTestCase();
    }
}

function restorePythonDraft(draft) {
    pythonCodeInput.value = draft.code;
    pythonTestCaseList.replaceChildren();
    draft.testCases.forEach(testCase => addPythonTestCase(testCase.input, testCase.expected));
    if (draft.testCases.length === 0) addPythonTestCase();
}

function openPythonPlayground(problem, categoryName = '') {
    savePythonDraft();
    activePythonProblemId = problem ? String(problem.problem_id) : null;
    activePythonContextTab = 'problem';

    if (problem) {
        const draft = pythonDrafts.get(activePythonProblemId);
        if (draft) {
            restorePythonDraft(draft);
        } else {
            resetPythonDraft(Array.isArray(problem.test_cases) ? problem.test_cases : []);
        }
    }

    renderPythonContext(problem, categoryName);
    if (!pythonRunnerDialog.open) pythonRunnerDialog.showModal();
    pythonCodeInput.focus();
}

function appendPythonContextSection(title, text) {
    const section = document.createElement('section');
    section.className = 'python-context-section';
    const heading = document.createElement('h4');
    heading.textContent = title;
    const content = document.createElement('div');
    content.textContent = text;
    section.append(heading, content);
    pythonContextContent.appendChild(section);
}

function renderPythonContext(problem, categoryName = '') {
    const activeTab = activePythonContextTab;
    pythonContextPath.textContent = categoryName || 'Select a problem from the sheet';
    pythonContextTitle.textContent = problem ? problem.problem_name : 'Problem context';

    pythonContextTabs.querySelectorAll('[data-python-context-tab]').forEach(tab => {
        const selected = tab.dataset.pythonContextTab === activeTab;
        tab.classList.toggle('active', selected);
        tab.setAttribute('aria-selected', String(selected));
    });

    pythonContextContent.replaceChildren();
    if (!problem) {
        pythonContextContent.textContent = 'Choose a problem from the sheet to view its scraped details and solution explanation.';
        return;
    }

    const solutions = problem.solutions || {};
    if (activeTab === 'problem') {
        const statement = getProblemStatement(problem);
        const examples = solutions.Examples?.description;

        if (statement) appendPythonContextSection('Problem statement', statement);
        if (examples) appendPythonContextSection('Examples', examples);
        if (!statement && !examples) {
            pythonContextContent.textContent = isProblemScraped(problem)
                ? 'No problem statement or examples were captured in this scraped record.'
                : 'Problem details have not been scraped yet.';
        }
        return;
    }

    let explanationCount = 0;
    for (const [name, details] of Object.entries(solutions)) {
        if (['Problem Statement', 'Problem Description', 'Problem', 'Examples'].includes(name)) continue;
        if (details?.description) {
            appendPythonContextSection(details.title || name, details.description);
            explanationCount++;
        }
    }

    if (explanationCount === 0) {
        pythonContextContent.textContent = isProblemScraped(problem)
            ? 'No solution explanation was captured in this scraped record.'
            : 'Solution explanations have not been scraped yet.';
    }
}

function getProblemStatement(problem) {
    const solutions = problem?.solutions || {};
    const statement = problem?.problem_statement
        || problem?.description
        || solutions['Problem Statement']?.description
        || solutions['Problem Description']?.description
        || solutions.Problem?.description;
    return typeof statement === 'string' ? statement.trim() : '';
}

function cancelPythonRun() {
    if (pythonRunTimeout) {
        clearTimeout(pythonRunTimeout);
        pythonRunTimeout = null;
    }
    if (pythonRunnerWorker) {
        pythonRunnerWorker.terminate();
        pythonRunnerWorker = null;
        btnRunPython.disabled = false;
        pythonRunStatus.textContent = 'Cancelled';
        pythonRunOutput.textContent = 'Python run cancelled.';
        logToConsole('[Python] Run cancelled.', 'warning');
    }
}

function finishPythonRun() {
    if (pythonRunTimeout) {
        clearTimeout(pythonRunTimeout);
        pythonRunTimeout = null;
    }
    if (pythonRunnerWorker) {
        pythonRunnerWorker.terminate();
        pythonRunnerWorker = null;
    }
    btnRunPython.disabled = false;
}

function renderPythonResults() {
    let passedCount = 0;
    const output = pythonCaseResults.map((result, index) => {
        const testCase = activePythonTestCases[index];
        const actualOutput = result.stdout.trim();
        const expectedOutput = testCase.expected.trim();
        const checksExpectedOutput = expectedOutput.length > 0;
        const passed = !result.stderr && (!checksExpectedOutput || actualOutput === expectedOutput);
        if (passed) passedCount++;

        const lines = [`Test case ${index + 1}: ${passed ? 'PASS' : 'FAIL'}`];
        if (checksExpectedOutput) lines.push(`Expected:\n${expectedOutput}`);
        lines.push(`Output:\n${actualOutput || '(empty)'}`);
        if (result.stderr) lines.push(`Error:\n${result.stderr.trim()}`);
        return lines.join('\n\n');
    }).join('\n\n--------------------\n\n');

    pythonRunOutput.textContent = output || 'No test cases were run.';
    pythonRunStatus.textContent = `${passedCount}/${pythonCaseResults.length} test cases passed`;

    pythonCaseResults.forEach((result, index) => {
        const testCase = activePythonTestCases[index];
        const expectedOutput = testCase.expected.trim();
        const passed = !result.stderr && (!expectedOutput || result.stdout.trim() === expectedOutput);
        logToConsole(`[Python] Test case ${index + 1}: ${passed ? 'PASS' : 'FAIL'}`, passed ? 'success' : 'error');
        if (result.stderr) {
            logToConsole(result.stderr.trim(), 'error');
        } else {
            logToConsole(`[Python] Output: ${result.stdout.trim() || '(empty)'}`, 'info');
        }
    });
}

function runPythonTestCases() {
    const code = pythonCodeInput.value;
    if (!code.trim()) {
        pythonRunStatus.textContent = 'Enter Python code first.';
        logToConsole('[Python] Cannot run an empty code editor.', 'warning');
        return;
    }

    activePythonTestCases = Array.from(pythonTestCaseList.querySelectorAll('.python-test-case'))
        .map(testCase => ({
            input: testCase.querySelector('.python-test-input').value,
            expected: testCase.querySelector('.python-test-expected').value
        }));
    pythonCaseResults = new Array(activePythonTestCases.length);
    pythonRunId++;
    const runId = pythonRunId;

    pythonRunOutput.textContent = 'Loading Python runtime...';
    pythonRunStatus.textContent = 'Loading Python runtime (first run may take a moment)...';
    btnRunPython.disabled = true;
    logToConsole(`[Python] Running ${activePythonTestCases.length} test case(s).`, 'info');

    try {
        pythonRunnerWorker = new Worker('./python-runner-worker.js');
    } catch (error) {
        finishPythonRun();
        const message = error instanceof Error ? error.message : String(error);
        pythonRunStatus.textContent = 'Could not start Python.';
        pythonRunOutput.textContent = message;
        logToConsole(`[Python] Could not start Python worker: ${message}`, 'error');
        return;
    }

    pythonRunnerWorker.onmessage = event => {
        const message = event.data;
        if (message.runId !== runId) return;

        if (message.type === 'loading') {
            pythonRunStatus.textContent = 'Loading Python runtime...';
            pythonRunTimeout = setTimeout(() => {
                finishPythonRun();
                const error = 'Python runtime loading timed out.';
                pythonRunStatus.textContent = 'Runtime load timed out';
                pythonRunOutput.textContent = error;
                logToConsole(`[Python] ${error}`, 'error');
            }, 90000);
        } else if (message.type === 'case-start') {
            if (pythonRunTimeout) clearTimeout(pythonRunTimeout);
            pythonRunStatus.textContent = `Running test case ${message.index + 1}...`;
            pythonRunTimeout = setTimeout(() => {
                finishPythonRun();
                const error = `Test case ${message.index + 1} timed out after 10 seconds.`;
                pythonRunStatus.textContent = 'Timed out';
                pythonRunOutput.textContent = error;
                logToConsole(`[Python] ${error}`, 'error');
            }, 10000);
        } else if (message.type === 'case-result') {
            if (pythonRunTimeout) {
                clearTimeout(pythonRunTimeout);
                pythonRunTimeout = null;
            }
            pythonCaseResults[message.index] = message;
        } else if (message.type === 'complete') {
            finishPythonRun();
            renderPythonResults();
        } else if (message.type === 'failure') {
            finishPythonRun();
            pythonRunStatus.textContent = 'Python runtime error';
            pythonRunOutput.textContent = message.message;
            logToConsole(`[Python] Runtime error: ${message.message}`, 'error');
        }
    };

    pythonRunnerWorker.onerror = event => {
        finishPythonRun();
        const message = event.message || 'The Python worker failed.';
        pythonRunStatus.textContent = 'Python runtime error';
        pythonRunOutput.textContent = message;
        logToConsole(`[Python] ${message}`, 'error');
    };

    pythonRunnerWorker.postMessage({
        type: 'run',
        runId,
        code,
        testCases: activePythonTestCases
    });
}

// Update Scraper Status Badge & Toggle Action Buttons Disabled State
function updateStatusUI(status) {
    statusIndicator.className = `status-badge status-${status}`;
    statusIndicator.querySelector('.status-label').innerText = status.charAt(0).toUpperCase() + status.slice(1);
    
    if (status === 'running') {
        btnStart.disabled = true;
        btnPause.disabled = false;
        btnPause.style.display = 'inline-flex';
        btnResume.style.display = 'none';
        btnStop.disabled = false;
    } else if (status === 'paused') {
        btnStart.disabled = true;
        btnPause.style.display = 'none';
        btnResume.style.display = 'inline-flex';
        btnResume.disabled = false;
        btnStop.disabled = false;
    } else { // idle
        btnStart.disabled = false;
        btnPause.disabled = true;
        btnPause.style.display = 'inline-flex';
        btnResume.style.display = 'none';
        btnStop.disabled = true;
        
        // Refresh DB data to show scraped checkmarks immediately
        fetchSheetData();
    }
}

// Update progress bar
function updateProgressUI(data) {
    const { total, scraped, percent } = data;
    progressText.innerText = `${scraped} / ${total} (${percent}%)`;
    progressFill.style.width = `${percent}%`;
}

// Highlight the problem currently being scraped
function highlightActiveScraping(problemId) {
    document.querySelectorAll('.problem-item').forEach(el => {
        el.classList.remove('scraping-active');
    });
    const el = document.querySelector(`.problem-item[data-id="${problemId}"]`);
    if (el) {
        el.classList.add('scraping-active');
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

// Setup Interactive UI Listeners
function setupEventListeners() {
    // Search
    searchInput.addEventListener('input', filterTree);
    
    // Checkbox select all
    selectAllCheckbox.addEventListener('change', toggleSelectAll);
    
    // Scraper API controls
    btnStart.addEventListener('click', () => triggerScraperAction('start'));
    btnPause.addEventListener('click', () => triggerScraperAction('pause'));
    btnResume.addEventListener('click', () => triggerScraperAction('resume'));
    btnStop.addEventListener('click', () => triggerScraperAction('stop'));
    
    // Selected scraping action
    scrapeSelectedBtn.addEventListener('click', () => triggerScraperAction('start', Array.from(selectedProblems)));
    
    // Export files
    btnExport.addEventListener('click', exportFiles);
    
    // Random practice question picker
    btnRandom.addEventListener('click', pickRandomQuestion);
    
    // Solved Toggle button inside viewer
    btnToggleSolved.addEventListener('click', () => {
        if (activeProblem) {
            toggleSolvedState(activeProblem.problem_id);
        }
    });
    
    // Clear Console
    btnClearConsole.addEventListener('click', () => {
        consoleOutput.innerHTML = '';
        logToConsole('[System] Console logs cleared.');
    });

    btnOpenPythonRunner.addEventListener('click', () => openPythonPlayground(activeProblem, activeCategoryName));
    btnClosePythonRunner.addEventListener('click', () => pythonRunnerDialog.close());
    pythonRunnerDialog.addEventListener('close', () => {
        savePythonDraft();
        cancelPythonRun();
    });
    pythonRunnerDialog.addEventListener('click', event => {
        if (event.target === pythonRunnerDialog) pythonRunnerDialog.close();
    });
    pythonContextTabs.addEventListener('click', event => {
        const tab = event.target.closest('[data-python-context-tab]');
        if (!tab) return;
        activePythonContextTab = tab.dataset.pythonContextTab;
        renderPythonContext(activeProblem, activeCategoryName);
    });
    btnAddPythonTest.addEventListener('click', () => addPythonTestCase());
    pythonTestCaseList.addEventListener('click', event => {
        const removeButton = event.target.closest('.btn-remove-python-test');
        if (!removeButton) return;
        removeButton.closest('.python-test-case').remove();
        if (pythonTestCaseList.children.length === 0) addPythonTestCase();
        updatePythonTestCaseLabels();
    });
    pythonCodeInput.addEventListener('input', savePythonDraft);
    pythonTestCaseList.addEventListener('input', savePythonDraft);
    btnRunPython.addEventListener('click', runPythonTestCases);
    pythonCodeInput.addEventListener('keydown', event => {
        if (event.key !== 'Tab') return;
        event.preventDefault();
        const start = pythonCodeInput.selectionStart;
        const end = pythonCodeInput.selectionEnd;
        pythonCodeInput.setRangeText('    ', start, end, 'end');
    });

    // Copy Code
    btnCopyCode.addEventListener('click', copyCodeToClipboard);
    
    // Approach select change
    approachSelect.addEventListener('change', (e) => {
        renderCodeContent();
    });
    
    // Lang tabs select
    langTabsContainer.addEventListener('click', (e) => {
        if (e.target.classList.contains('tab-btn')) {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            e.target.classList.add('active');
            currentLanguage = e.target.getAttribute('data-lang');
            renderCodeContent();
        }
    });
}

// Trigger scraper action on backend
async function triggerScraperAction(action, problems = null) {
    if (window.location.hostname.includes('github.io')) {
        logToConsole('[Notice] Scraper crawler controls require running locally with Node.js. Saved problem data is available in the explorer.', 'warning');
        return;
    }

    try {
        let endpoint = `/api/${action}`;
        let options = { method: 'POST' };
        
        if (action === 'start') {
            options.headers = { 'Content-Type': 'application/json' };
            options.body = JSON.stringify({ problems });
        }
        
        const res = await fetch(endpoint, options);
        const data = await res.json();
        
        if (!data.success) {
            logToConsole(`Error: ${data.error || 'Request failed'}`, 'error');
        }
    } catch (e) {
        logToConsole(`Error: Failed to perform action: ${e.message}`, 'error');
    }
}

// Helper to sanitize path names
function sanitizeExportName(name) {
    if (!name) return '';
    return name
        .replace(/[\r\n\t]/g, ' ')
        .replace(/[\\/:*?"<>|]/g, '_')
        .replace(/\s+/g, ' ')
        .trim();
}

// Export solution files as a downloadable ZIP package
function exportFiles() {
    logToConsole('[Exporter] Triggering solution ZIP download...');
    
    // If running on GitHub Pages (or static mode) and JSZip is available, build zip client-side
    if (window.location.hostname.includes('github.io') && typeof JSZip !== 'undefined') {
        logToConsole('[Exporter] Generating ZIP archive in browser...', 'info');
        try {
            const zip = new JSZip();
            const extensionMap = {
                'cpp': '.cpp', 'c++': '.cpp', 'java': '.java',
                'python': '.py', 'py': '.py', 'javascript': '.js',
                'js': '.js', 'c#': '.cs', 'csharp': '.cs'
            };

            let fileCount = 0;
            dsaSheet.forEach((category, catIdx) => {
                const catName = `${String(catIdx + 1).padStart(2, '0')}. ${sanitizeExportName(category.category_name)}`;
                category.subcategories.forEach((sub, subIdx) => {
                    const subName = `${String(subIdx + 1).padStart(2, '0')}. ${sanitizeExportName(sub.subcategory_name)}`;
                    sub.problems.forEach((prob) => {
                        if (prob.scraped && prob.solutions) {
                            const probName = sanitizeExportName(prob.problem_name);
                            const folderPath = `${catName}/${subName}/${probName}`;
                            Object.entries(prob.solutions).forEach(([approachName, approachDetails]) => {
                                if (approachDetails && approachDetails.code) {
                                    Object.entries(approachDetails.code).forEach(([lang, codeText]) => {
                                        const ext = extensionMap[lang.toLowerCase()] || `.${lang}`;
                                        const sanitizedApproach = sanitizeExportName(approachName);
                                        zip.file(`${folderPath}/${sanitizedApproach}${ext}`, codeText);
                                        fileCount++;
                                    });
                                }
                            });
                        }
                    });
                });
            });

            if (fileCount === 0) {
                logToConsole('[Exporter] No scraped solutions found to export.', 'warning');
                return;
            }

            zip.generateAsync({ type: 'blob' }).then((content) => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(content);
                a.download = 'striver_dsa_solutions.zip';
                a.click();
                logToConsole(`[Exporter] Successfully exported ${fileCount} files into striver_dsa_solutions.zip!`, 'success');
            }).catch(err => {
                logToConsole(`[Exporter] Failed to build ZIP: ${err.message}`, 'error');
            });
            return;
        } catch (err) {
            logToConsole(`[Exporter] Client-side ZIP error: ${err.message}`, 'error');
        }
    }

    try {
        // Trigger browser's native file download via backend
        window.location.href = './api/export-zip';
        logToConsole('[Exporter] Download started.', 'success');
    } catch (e) {
        logToConsole(`[Exporter] Error: Request failed: ${e.message}`, 'error');
    }
}

// Render dynamic collapsible explorer tree
function renderExplorerTree() {
    sheetTreeEl.innerHTML = '';
    
    if (dsaSheet.length === 0) {
        sheetTreeEl.innerHTML = '<div class="loading-state"><span>No data available. Scrape data to populate.</span></div>';
        return;
    }

    dsaSheet.forEach((category) => {
        const catNode = document.createElement('div');
        catNode.className = 'tree-node-category';
        catNode.setAttribute('data-name', category.category_name.toLowerCase());
        catNode.dataset.id = String(category.category_id);
        
        const catHeader = document.createElement('div');
        catHeader.className = 'tree-node-header';
        
        const arrow = document.createElement('span');
        arrow.className = 'tree-node-arrow';
        arrow.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="9 18 15 12 9 6"/></svg>`;
        
        const title = document.createElement('span');
        title.className = 'tree-node-title';
        title.innerText = category.category_name;
        
        const count = document.createElement('span');
        count.className = 'tree-node-count';
        
        // Count total problems in category
        let totalCount = 0;
        category.subcategories.forEach(sub => totalCount += sub.problems.length);
        count.innerText = totalCount;
        
        // Category Checkbox
        const catLabel = document.createElement('label');
        catLabel.className = 'checkbox-container';
        catLabel.style.marginRight = '8px';
        
        const catCheckbox = document.createElement('input');
        catCheckbox.type = 'checkbox';
        catCheckbox.addEventListener('change', () => {
            category.subcategories.forEach(sub => {
                sub.problems.forEach(prob => {
                    if (catCheckbox.checked) {
                        selectedProblems.add(prob.problem_id);
                    } else {
                        selectedProblems.delete(prob.problem_id);
                    }
                });
            });
            updateSelectionUI();
        });
        
        const catCheckmark = document.createElement('span');
        catCheckmark.className = 'checkmark';
        
        catLabel.appendChild(catCheckbox);
        catLabel.appendChild(catCheckmark);
        
        catHeader.appendChild(arrow);
        catHeader.appendChild(catLabel);
        catHeader.appendChild(title);
        catHeader.appendChild(count);
        catNode.appendChild(catHeader);
        const categoryProblems = category.subcategories.flatMap(subcategory => subcategory.problems);
        catNode.appendChild(createTopicProgress(categoryProblems, category.category_name));
        
        // Expand / Collapse Category Node
        catHeader.addEventListener('click', (e) => {
            if (e.target.closest('.checkbox-container') || e.target.type === 'checkbox') return;
            catNode.classList.toggle('expanded');
        });
        
        const subList = document.createElement('div');
        subList.className = 'tree-children-subcategories';
        
        category.subcategories.forEach((sub) => {
            const subNode = document.createElement('div');
            subNode.className = 'tree-node-subcategory';
            subNode.setAttribute('data-name', sub.subcategory_name.toLowerCase());
            subNode.dataset.id = String(sub.subcategory_id);
            
            const subHeader = document.createElement('div');
            subHeader.className = 'tree-node-header';
            
            const subArrow = document.createElement('span');
            subArrow.className = 'tree-node-arrow';
            subArrow.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="9 18 15 12 9 6"/></svg>`;
            
            // Subcategory Checkbox
            const subLabel = document.createElement('label');
            subLabel.className = 'checkbox-container';
            subLabel.style.marginRight = '8px';
            
            const subCheckbox = document.createElement('input');
            subCheckbox.type = 'checkbox';
            subCheckbox.addEventListener('change', () => {
                sub.problems.forEach(prob => {
                    if (subCheckbox.checked) {
                        selectedProblems.add(prob.problem_id);
                    } else {
                        selectedProblems.delete(prob.problem_id);
                    }
                });
                updateSelectionUI();
            });
            
            const subCheckmark = document.createElement('span');
            subCheckmark.className = 'checkmark';
            
            subLabel.appendChild(subCheckbox);
            subLabel.appendChild(subCheckmark);
            
            const subTitle = document.createElement('span');
            subTitle.className = 'tree-node-title';
            subTitle.innerText = sub.subcategory_name;
            
            const subCount = document.createElement('span');
            subCount.className = 'tree-node-count';
            subCount.innerText = sub.problems.length;
            
            subHeader.appendChild(subArrow);
            subHeader.appendChild(subLabel);
            subHeader.appendChild(subTitle);
            subHeader.appendChild(subCount);
            subNode.appendChild(subHeader);
            subNode.appendChild(createTopicProgress(sub.problems, sub.subcategory_name));
            
            // Expand / Collapse Subcategory Node
            subHeader.addEventListener('click', (e) => {
                if (e.target.closest('.checkbox-container') || e.target.type === 'checkbox') return;
                subNode.classList.toggle('expanded');
            });
            
            const probList = document.createElement('div');
            probList.className = 'tree-children-problems';
            
            sub.problems.forEach((prob) => {
                const probItem = document.createElement('div');
                probItem.className = `problem-item ${isProblemScraped(prob) ? 'scraped' : ''}`;
                probItem.setAttribute('data-id', prob.problem_id);
                probItem.setAttribute('data-name', prob.problem_name.toLowerCase());
                probItem.dataset.categoryId = String(category.category_id);
                probItem.dataset.subcategoryId = String(sub.subcategory_id);
                
                // Active highlight
                if (activeProblem && activeProblem.problem_id === prob.problem_id) {
                    probItem.classList.add('active');
                }
                
                // Checkbox for selection
                const label = document.createElement('label');
                label.className = 'checkbox-container';
                
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.checked = selectedProblems.has(prob.problem_id);
                checkbox.addEventListener('change', () => {
                    toggleProblemSelection(prob.problem_id, checkbox.checked);
                });
                
                const checkmark = document.createElement('span');
                checkmark.className = 'checkmark';
                
                label.appendChild(checkbox);
                label.appendChild(checkmark);
                probItem.appendChild(label);
                
                // Status dot
                const statusDot = document.createElement('span');
                statusDot.className = 'problem-status';
                probItem.appendChild(statusDot);
                
                // Title
                const probTitle = document.createElement('span');
                probTitle.className = 'problem-title';
                probTitle.innerText = prob.problem_name;
                probItem.appendChild(probTitle);

                const problemPath = `${category.category_name} / ${sub.subcategory_name}`;
                const playgroundButton = document.createElement('button');
                playgroundButton.className = 'problem-playground-button';
                playgroundButton.type = 'button';
                playgroundButton.textContent = 'Py';
                playgroundButton.title = `Open Python Playground for ${prob.problem_name}`;
                playgroundButton.setAttribute('aria-label', `Open Python Playground for ${prob.problem_name}`);
                playgroundButton.addEventListener('click', event => {
                    event.stopPropagation();
                    loadProblemViewer(prob, problemPath);
                    openPythonPlayground(prob, problemPath);
                });
                probItem.appendChild(playgroundButton);
                
                // Solved status icon button
                const isSolved = solvedProblems.has(prob.problem_id);
                if (isSolved) {
                    probItem.classList.add('is-solved');
                }
                
                const solvedIcon = document.createElement('span');
                solvedIcon.className = `solved-status-icon ${isSolved ? 'solved' : ''}`;
                solvedIcon.title = isSolved ? 'Mark as unsolved' : 'Mark as solved';
                solvedIcon.innerHTML = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;
                
                solvedIcon.addEventListener('click', (e) => {
                    e.stopPropagation();
                    toggleSolvedState(prob.problem_id);
                });
                probItem.appendChild(solvedIcon);
                
                // Difficulty
                const diffBadge = document.createElement('span');
                diffBadge.className = `badge difficulty-${prob.difficulty.toLowerCase()}`;
                diffBadge.innerText = prob.difficulty;
                probItem.appendChild(diffBadge);
                
                probList.appendChild(probItem);
                
                // Click on problem item to view details
                probTitle.addEventListener('click', () => loadProblemViewer(prob, problemPath));
                diffBadge.addEventListener('click', () => loadProblemViewer(prob, problemPath));
            });
            
            subNode.appendChild(probList);
            subList.appendChild(subNode);
        });
        
        catNode.appendChild(subList);
        sheetTreeEl.appendChild(catNode);
    });
    
    updateAllCheckboxStates();
}

// Handle checkbox selection toggle for a specific problem
function toggleProblemSelection(problemId, isChecked) {
    if (isChecked) {
        selectedProblems.add(problemId);
    } else {
        selectedProblems.delete(problemId);
    }
    updateSelectionUI();
}

// Toggle Select All checkbox
function toggleSelectAll() {
    const isChecked = selectAllCheckbox.checked;
    
    document.querySelectorAll('.problem-item input[type="checkbox"]').forEach(cb => {
        cb.checked = isChecked;
        const problemId = cb.closest('.problem-item').getAttribute('data-id');
        if (isChecked) {
            selectedProblems.add(problemId);
        } else {
            selectedProblems.delete(problemId);
        }
    });
    
    updateSelectionUI();
}

// Update UI based on selected problems count
function updateSelectionUI() {
    const count = selectedProblems.size;
    if (count > 0) {
        selectionCountText.innerText = `${count} problem(s) selected`;
        scrapeSelectedBtn.style.display = 'inline-flex';
        scrapeSelectedText.innerText = count;
    } else {
        selectionCountText.innerText = 'All unscraped problems queue';
        scrapeSelectedBtn.style.display = 'none';
    }
    
    updateAllCheckboxStates();
}

// Update checked and indeterminate states of category, subcategory, and problem checkboxes
function updateAllCheckboxStates() {
    // 1. Update individual problem checkboxes in the DOM
    document.querySelectorAll('.problem-item').forEach(item => {
        const id = item.getAttribute('data-id');
        const cb = item.querySelector('input[type="checkbox"]');
        if (cb) {
            cb.checked = selectedProblems.has(id);
        }
    });

    // 2. Update category & subcategory checkboxes in the DOM
    dsaSheet.forEach(category => {
        // Collect all problem IDs in this category
        const catProbIds = [];
        category.subcategories.forEach(sub => {
            sub.problems.forEach(p => catProbIds.push(p.problem_id));
        });
        
        // Find category node
        const catNode = findTreeNode('.tree-node-category', category.category_name);
        if (catNode) {
            const catCheckbox = catNode.querySelector('.tree-node-header input[type="checkbox"]');
            if (catCheckbox) {
                const catAllChecked = catProbIds.every(id => selectedProblems.has(id));
                const catSomeChecked = catProbIds.some(id => selectedProblems.has(id));
                catCheckbox.checked = catAllChecked && catProbIds.length > 0;
                catCheckbox.indeterminate = catSomeChecked && !catAllChecked;
            }
        }
        
        // Process subcategories
        category.subcategories.forEach(sub => {
            const subProbIds = sub.problems.map(p => p.problem_id);
            const subNode = findTreeNode('.tree-node-subcategory', sub.subcategory_name);
            if (subNode) {
                const subCheckbox = subNode.querySelector('.tree-node-header input[type="checkbox"]');
                if (subCheckbox) {
                    const allChecked = subProbIds.every(id => selectedProblems.has(id));
                    const someChecked = subProbIds.some(id => selectedProblems.has(id));
                    subCheckbox.checked = allChecked && subProbIds.length > 0;
                    subCheckbox.indeterminate = someChecked && !allChecked;
                }
            }
        });
    });
}

// Filter explorer tree based on search query
function filterTree() {
    const query = searchInput.value.toLowerCase().trim();
    
    if (!query) {
        // Show everything
        document.querySelectorAll('.tree-node-category, .tree-node-subcategory, .problem-item').forEach(el => {
            el.style.display = '';
        });
        updateFilterInfo();
        return;
    }
    
    let visibleCount = 0;
    
    dsaSheet.forEach(cat => {
        let catHasVisible = false;
        
        cat.subcategories.forEach(sub => {
            let subHasVisible = false;
            
            sub.problems.forEach(prob => {
                const isMatch = prob.problem_name.toLowerCase().includes(query) || 
                                prob.difficulty.toLowerCase().includes(query);
                
                const itemEl = document.querySelector(`.problem-item[data-id="${prob.problem_id}"]`);
                if (itemEl) {
                    if (isMatch) {
                        itemEl.style.display = '';
                        subHasVisible = true;
                        visibleCount++;
                    } else {
                        itemEl.style.display = 'none';
                    }
                }
            });
            
            const subNodeEl = findTreeNode('.tree-node-subcategory', sub.subcategory_name);
            if (subNodeEl) {
                if (subHasVisible) {
                    subNodeEl.style.display = '';
                    subNodeEl.classList.add('expanded');
                    catHasVisible = true;
                } else {
                    subNodeEl.style.display = 'none';
                }
            }
        });
        
        const catNodeEl = findTreeNode('.tree-node-category', cat.category_name);
        if (catNodeEl) {
            if (catHasVisible) {
                catNodeEl.style.display = '';
                catNodeEl.classList.add('expanded');
            } else {
                catNodeEl.style.display = 'none';
            }
        }
    });
    
    filterInfo.innerText = `Found ${visibleCount} matches`;
}

// Update filter counts
function updateFilterInfo() {
    let total = 0;
    dsaSheet.forEach(cat => {
        cat.subcategories.forEach(sub => {
            total += sub.problems.length;
        });
    });
    filterInfo.innerText = `Total ${total} problems`;
}

function updateTopicProgress(progress, problems, topicName) {
    const solved = problems.filter(problem => solvedProblems.has(String(problem.problem_id))).length;
    const total = problems.length;
    const percent = total ? Math.round((solved / total) * 100) : 0;
    const fill = progress.querySelector('.topic-progress-fill');
    const label = progress.querySelector('.topic-progress-label');

    fill.style.width = `${percent}%`;
    label.textContent = `${solved}/${total} solved`;
    progress.setAttribute('aria-valuenow', String(solved));
    progress.setAttribute('aria-valuemax', String(total));
    progress.setAttribute('aria-label', `${topicName}: ${solved} of ${total} problems solved`);
    progress.title = `${topicName}: ${solved} of ${total} problems solved`;
}

function createTopicProgress(problems, topicName) {
    const progress = document.createElement('div');
    progress.className = 'topic-progress';
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-valuemin', '0');

    const label = document.createElement('span');
    label.className = 'topic-progress-label';

    const track = document.createElement('div');
    track.className = 'topic-progress-track';
    track.setAttribute('aria-hidden', 'true');

    const fill = document.createElement('div');
    fill.className = 'topic-progress-fill';
    track.appendChild(fill);
    progress.append(label, track);
    updateTopicProgress(progress, problems, topicName);
    return progress;
}

function updateTopicProgressIndicators() {
    dsaSheet.forEach(category => {
        const categoryNode = Array.from(document.querySelectorAll('.tree-node-category'))
            .find(node => node.dataset.id === String(category.category_id));
        const categoryProblems = category.subcategories.flatMap(subcategory => subcategory.problems);
        const categoryProgress = categoryNode?.querySelector(':scope > .topic-progress');
        if (categoryProgress) {
            updateTopicProgress(categoryProgress, categoryProblems, category.category_name);
        }

        category.subcategories.forEach(subcategory => {
            const subcategoryNode = categoryNode && Array.from(categoryNode.querySelectorAll('.tree-node-subcategory'))
                .find(node => node.dataset.id === String(subcategory.subcategory_id));
            const subcategoryProgress = subcategoryNode?.querySelector(':scope > .topic-progress');
            if (subcategoryProgress) {
                updateTopicProgress(subcategoryProgress, subcategory.problems, subcategory.subcategory_name);
            }
        });
    });
}

function restoreLastViewedProblem() {
    const savedLocation = localStorage.getItem(LAST_VIEWED_PROBLEM_KEY);
    if (!savedLocation) return;

    let location;
    try {
        location = JSON.parse(savedLocation);
    } catch {
        localStorage.removeItem(LAST_VIEWED_PROBLEM_KEY);
        return;
    }

    const category = dsaSheet.find(item => String(item.category_id) === location.categoryId);
    const subcategory = category?.subcategories.find(item =>
        String(item.subcategory_id) === location.subcategoryId
    );
    const problem = subcategory?.problems.find(item =>
        String(item.problem_id) === location.problemId
    );
    if (!category || !subcategory || !problem) {
        localStorage.removeItem(LAST_VIEWED_PROBLEM_KEY);
        return;
    }

    const categoryNode = Array.from(document.querySelectorAll('.tree-node-category'))
        .find(node => node.dataset.id === String(category.category_id));
    const subcategoryNode = categoryNode
        ? Array.from(categoryNode.querySelectorAll('.tree-node-subcategory'))
            .find(node => node.dataset.id === String(subcategory.subcategory_id))
        : null;
    categoryNode?.classList.add('expanded');
    subcategoryNode?.classList.add('expanded');

    loadProblemViewer(problem, `${category.category_name} / ${subcategory.subcategory_name}`);
    const problemNode = findProblemNode(problem);
    problemNode?.scrollIntoView({ block: 'nearest' });
}

function findProblemLocation(problem) {
    for (const category of dsaSheet) {
        for (const subcategory of category.subcategories) {
            if (subcategory.problems.includes(problem)) {
                return { category, subcategory };
            }
        }
    }
    return null;
}

function findProblemNode(problem) {
    const location = findProblemLocation(problem);
    return Array.from(document.querySelectorAll('.problem-item'))
        .find(item => item.dataset.id === String(problem.problem_id)
            && (!location || (
                item.dataset.categoryId === String(location.category.category_id)
                && item.dataset.subcategoryId === String(location.subcategory.subcategory_id)
            ))) || null;
}

function getExternalUrl(value, base = 'https://takeuforward.org') {
    if (typeof value !== 'string' || !value.trim()) return null;
    try {
        const url = new URL(value, base);
        return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}

function setExternalLink(anchor, value, base) {
    const url = getExternalUrl(value, base);
    anchor.href = url || '#';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = url ? 'inline-flex' : 'none';
}

// Load problem in right viewer panel
function loadProblemViewer(problem, categoryName) {
    activeProblem = problem;
    activeCategoryName = categoryName;
    const location = findProblemLocation(problem);
    if (location) {
        localStorage.setItem(LAST_VIEWED_PROBLEM_KEY, JSON.stringify({
            categoryId: String(location.category.category_id),
            subcategoryId: String(location.subcategory.subcategory_id),
            problemId: String(problem.problem_id)
        }));
    }
    
    // Update solved status button state
    updateSolvedButtonState(problem.problem_id);
    
    // Highlight in explorer list
    document.querySelectorAll('.problem-item').forEach(el => el.classList.remove('active'));
    const el = findProblemNode(problem);
    if (el) el.classList.add('active');
    
    // Toggle viewer states
    viewerEmptyState.style.display = 'none';
    viewerContentState.style.display = 'block';
    
    // Title, Category & Difficulty
    viewProbName.innerText = problem.problem_name;
    viewProbCategory.innerText = categoryName;
    problemStatementContent.textContent = getProblemStatement(problem)
        || 'Problem statement has not been scraped yet.';
    
    viewProbDifficulty.className = `badge difficulty-${problem.difficulty.toLowerCase()}`;
    viewProbDifficulty.innerText = problem.difficulty;
    
    // External links
    setExternalLink(linkLeetcode, problem.leetcode, 'https://leetcode.com');
    setExternalLink(linkArticle, problem.article);
    setExternalLink(linkPractice, problem.practice || problem.plus);
    
    // Render approach select dropdown
    approachSelect.innerHTML = '';
    
    if (isProblemScraped(problem)) {
        // Problem has solution code scraped
        let approachCount = 0;
        
        Object.entries(problem.solutions).forEach(([approachName, details]) => {
            if (['examples', 'video explanation', 'problem statement', 'problem description', 'problem']
                .includes(approachName.toLowerCase())) return;
            
            const option = document.createElement('option');
            option.value = approachName;
            option.innerText = approachName;
            approachSelect.appendChild(option);
            approachCount++;
        });
        
        if (approachCount === 0) {
            const option = document.createElement('option');
            option.value = 'none';
            option.innerText = 'No approaches available';
            approachSelect.appendChild(option);
            approachSelect.disabled = true;
            codeDisplay.innerText = '// No solution approaches have been captured for this problem yet.';
            complexityDisplay.innerText = 'Time Complexity: Unknown\nSpace Complexity: Unknown';
        } else {
            approachSelect.disabled = false;
            renderCodeContent();
        }
    } else {
        // Problem is not scraped yet
        const option = document.createElement('option');
        option.value = 'none';
        option.innerText = 'Not Scraped Yet';
        approachSelect.appendChild(option);
        approachSelect.disabled = true;
        
        codeDisplay.innerText = '// This problem has not been scraped yet.\n// Click "Start Scraper" above to crawl solutions.';
        complexityDisplay.innerText = 'Time Complexity: Unknown\nSpace Complexity: Unknown';
    }
}

// Render code content in viewer based on current language and approach selection
function renderCodeContent() {
    if (!activeProblem || !activeProblem.solutions) return;
    
    const selectedApproach = approachSelect.value;
    const approachData = activeProblem.solutions[selectedApproach];
    
    // Update language tabs based on languages available in this approach
    langTabsContainer.innerHTML = '';
    
    if (approachData && approachData.code && Object.keys(approachData.code).length > 0) {
        const availableLangs = Object.keys(approachData.code);
        
        // Render tabs
        availableLangs.forEach(lang => {
            const btn = document.createElement('button');
            btn.className = `tab-btn ${lang === currentLanguage ? 'active' : ''}`;
            btn.setAttribute('data-lang', lang);
            
            // Format lang string nicely
            let langLabel = lang.toUpperCase();
            if (lang === 'cpp') langLabel = 'C++';
            if (lang === 'javascript') langLabel = 'JS';
            if (lang === 'python') langLabel = 'Python';
            
            btn.innerText = langLabel;
            langTabsContainer.appendChild(btn);
        });
        
        // If currentLanguage is not available in the new approach, switch to first available
        if (!availableLangs.includes(currentLanguage)) {
            currentLanguage = availableLangs[0];
            // Highlight new active tab
            setTimeout(() => {
                const newTab = langTabsContainer.querySelector(`[data-lang="${currentLanguage}"]`);
                if (newTab) newTab.classList.add('active');
            }, 0);
        }
        
        const codeText = approachData.code[currentLanguage];
        codeDisplay.innerText = codeText || '// No code solution for this language.';
        
        // Complexity
        complexityDisplay.innerText = approachData.complexity || 'Complexity analysis not available.';
    } else {
        codeDisplay.innerText = '// No code solutions available for this approach.';
        complexityDisplay.innerText = 'Complexity analysis not available.';
    }
}

// Copy current code text to clipboard
function copyCodeToClipboard() {
    const codeText = codeDisplay.innerText;
    if (!codeText) return;
    
    navigator.clipboard.writeText(codeText).then(() => {
        const originalText = btnCopyCode.innerHTML;
        btnCopyCode.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--color-success)" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg> <span style="color: var(--color-success)">Copied!</span>`;
        setTimeout(() => {
            btnCopyCode.innerHTML = originalText;
        }, 2000);
    }).catch(err => {
        console.error('Failed to copy code: ', err);
    });
}

// Pick a random question from the Striver sheet for practice
function pickRandomQuestion() {
    if (dsaSheet.length === 0) {
        logToConsole("No sheet data loaded yet.", "warning");
        return;
    }
    
    // 1. Gather all problems from all categories
    const allProblems = [];
    dsaSheet.forEach(cat => {
        cat.subcategories.forEach(sub => {
            sub.problems.forEach(prob => {
                // Ensure the problem has at least one valid external link
                const hasValidLink = (prob.leetcode && prob.leetcode.trim() !== '') || 
                                     (prob.article && prob.article.trim() !== '') ||
                                     (prob.link && prob.link.trim() !== '');
                if (hasValidLink) {
                    allProblems.push({
                        problem: prob,
                        category: cat.category_name,
                        subcategory: sub.subcategory_name
                    });
                }
            });
        });
    });
    
    if (allProblems.length === 0) {
        logToConsole("No valid questions found for practice.", "error");
        return;
    }
    
    // 2. Prioritize unsolved questions
    let candidates = allProblems.filter(item => !solvedProblems.has(item.problem.problem_id));
    if (candidates.length === 0) {
        // If all are solved, pick from any problem
        candidates = allProblems;
        logToConsole("Outstanding! You've solved all questions! Picking from the full list again.", "success");
    }
    
    // 3. Choose a random question
    const randomIndex = Math.floor(Math.random() * candidates.length);
    const chosen = candidates[randomIndex];
    const { problem, category, subcategory } = chosen;
    
    logToConsole(`🎲 Practice: Selected random question: "${problem.problem_name}" under ${category} -> ${subcategory}`, "info");
    
    // 4. Locate DOM elements and expand ancestors
    const catNode = findTreeNode('.tree-node-category', category);
    if (catNode && !catNode.classList.contains('expanded')) {
        catNode.classList.add('expanded');
    }
    
    const subNode = findTreeNode('.tree-node-subcategory', subcategory);
    if (subNode && !subNode.classList.contains('expanded')) {
        subNode.classList.add('expanded');
    }
    
    // 5. Select and view the problem
    loadProblemViewer(problem, category);
    
    // 6. Scroll the tree item into view smoothly
    setTimeout(() => {
        const itemEl = document.querySelector(`.problem-item[data-id="${problem.problem_id}"]`);
        if (itemEl) {
            itemEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            // Add a temporary subtle flash highlight
            itemEl.style.transition = 'background-color 0.3s ease';
            itemEl.style.backgroundColor = 'hsla(280, 75%, 55%, 0.2)';
            setTimeout(() => {
                itemEl.style.backgroundColor = '';
            }, 1000);
        }
    }, 150);
}

// Toggle solved status of a problem
function toggleSolvedState(problemId) {
    const isSolved = solvedProblems.has(problemId);
    if (isSolved) {
        solvedProblems.delete(problemId);
    } else {
        solvedProblems.add(problemId);
    }
    
    // Persist to localStorage
    localStorage.setItem('solvedProblems', JSON.stringify(Array.from(solvedProblems)));
    
    // Update Solved Button in Viewer if active
    if (activeProblem && activeProblem.problem_id === problemId) {
        updateSolvedButtonState(problemId);
    }
    
    // Update individual problem row in the explorer tree
    const itemEl = document.querySelector(`.problem-item[data-id="${problemId}"]`);
    if (itemEl) {
        const iconEl = itemEl.querySelector('.solved-status-icon');
        if (isSolved) {
            itemEl.classList.remove('is-solved');
            if (iconEl) {
                iconEl.classList.remove('solved');
                iconEl.title = 'Mark as solved';
            }
        } else {
            itemEl.classList.add('is-solved');
            if (iconEl) {
                iconEl.classList.add('solved');
                iconEl.title = 'Mark as unsolved';
            }
        }
    }
    updateTopicProgressIndicators();
    
    logToConsole(`Updated solved status for problem ID ${problemId}.`, "info");
}

// Update the Solve Toggle button styling in the viewer panel
function updateSolvedButtonState(problemId) {
    const isSolved = solvedProblems.has(problemId);
    const span = btnToggleSolved.querySelector('span');
    const svg = btnToggleSolved.querySelector('svg');
    if (isSolved) {
        btnToggleSolved.classList.add('btn-solved-active');
        if (span) span.innerText = 'Solved!';
        if (svg) svg.innerHTML = '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4" stroke="currentColor"/>';
    } else {
        btnToggleSolved.classList.remove('btn-solved-active');
        if (span) span.innerText = 'Mark Solved';
        if (svg) svg.innerHTML = '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14" stroke="currentColor"/>';
    }
}

// Start application
window.addEventListener('load', init);
