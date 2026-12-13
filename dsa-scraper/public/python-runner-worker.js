const PYODIDE_VERSION = '0.27.7';
let pyodidePromise;

async function getPyodide() {
    if (!pyodidePromise) {
        const indexURL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
        importScripts(`${indexURL}pyodide.js`);
        pyodidePromise = loadPyodide({ indexURL });
    }
    return pyodidePromise;
}

self.onmessage = async event => {
    const { runId, code, testCases } = event.data;
    self.postMessage({ type: 'loading', runId });

    try {
        const pyodide = await getPyodide();
        const results = [];

        for (let index = 0; index < testCases.length; index++) {
            self.postMessage({ type: 'case-start', runId, index });
            pyodide.globals.set('__runner_code', code);
            pyodide.globals.set('__runner_input', testCases[index].input);

            const result = pyodide.runPython(`
import io as _runner_io
import sys as _runner_sys
import traceback as _runner_traceback

_runner_stdout = _runner_io.StringIO()
_runner_stderr = _runner_io.StringIO()
_runner_previous_streams = (_runner_sys.stdin, _runner_sys.stdout, _runner_sys.stderr)
_runner_sys.stdin = _runner_io.StringIO(__runner_input)
_runner_sys.stdout = _runner_stdout
_runner_sys.stderr = _runner_stderr

try:
    exec(compile(__runner_code, "<solution>", "exec"), {"__name__": "__main__"})
except BaseException:
    _runner_traceback.print_exc(file=_runner_stderr)
finally:
    _runner_sys.stdin, _runner_sys.stdout, _runner_sys.stderr = _runner_previous_streams

(_runner_stdout.getvalue(), _runner_stderr.getvalue())
`);

            try {
                const [stdout, stderr] = result.toJs();
                const caseResult = { index, stdout, stderr };
                results.push(caseResult);
                self.postMessage({ type: 'case-result', runId, ...caseResult });
            } finally {
                result.destroy();
            }
        }

        self.postMessage({ type: 'complete', runId, results });
    } catch (error) {
        self.postMessage({
            type: 'failure',
            runId,
            message: error instanceof Error ? error.stack || error.message : String(error)
        });
    }
};
