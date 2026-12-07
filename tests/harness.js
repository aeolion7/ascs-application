"use strict";

// Minimal shared assertions for the frontend test pages.
globalThis.TestHarness = (() => {
    let passed = 0;
    const failures = [];
    // A list given in place of a yes or no is a list of what's wrong (2.16.0:
    // any list passed before, even one with something in it): empty passes.
    const check = (name, condition) => (Array.isArray(condition)
        ? (condition.length ? failures.push(`${name} (${JSON.stringify(condition).slice(0, 200)})`) : passed++)
        : condition ? passed++ : failures.push(name));
    const equal = (name, actual, expected) =>
        check(`${name} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`, Object.is(actual, expected));
    const close = (name, actual, expected) =>
        check(`${name} (expected ≈${expected}, got ${actual})`, actual !== null && Math.abs(actual - expected) < 1e-9);
    // A test file that fails to load or throws part-way counts as a failure,
    // rather than quietly running fewer checks.
    window.addEventListener("error", event => {
        failures.push(`script error: ${event.message} (${String(event.filename).split("/").pop()}:${event.lineno})`);
    });
    const report = () => {
        document.getElementById("results").textContent =
            `PASS ${passed} FAIL ${failures.length}\n` + failures.map(name => `FAIL: ${name}`).join("\n");
    };
    return { check, equal, close, report };
})();
