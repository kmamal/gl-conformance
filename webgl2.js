'use strict'

// The WebGL 2.0 conformance tests, from Khronos's tree in sdk/tests at version 2.0.1, which build.js copies to node-test2/.
// Each case runs its page as a browser would, with this process's global object as the page's window, so a process runs one case: see webgl2-cli.js.

var path = require('path')
var runCaseIn = require('./lib/webgl2/run-case')

var ROOT = path.join(__dirname, 'node-test2', 'tests')

// Each case has name (its path with / as _ and without .html, such as conformance2_attribs_gl-vertexattribipointer), path (in the tree), and slow (marked --slow in the tree's lists).
// A case that tests a browser feature Node doesn't have also has needsBrowser, a short reason such as 'image element' or 'video', from lib/webgl2/needs-browser.js.
var cases = require('./node-test2/index.json')

var started = false

// Runs the case called name and resolves with its result.
// environment.createContext(width, height, attributes, version) makes a WebGL context, WebGL 2 when version is 2 and WebGL 1 when it's 1, or returns null.
// Unless the context has its own canvas property, getContext sets context.canvas to the page's canvas element, so the context must let canvas be set.
// Setting a canvas's width or height calls environment.resizeContext(context, width, height) if the environment has it, and otherwise the context's own resize(width, height) if it has one. resizeContext keeps the context free of a method that a test listing its own properties would find.
// options.timeout is how long, in milliseconds, the case can go without a result before it times out: 20000 by default, as in Khronos's harness.
// options.onResult({ ok, skipped, message }) and options.onError({ message, stack }) are called as each result or uncaught error comes in.
// options.console is the page's console, by default one that writes to stderr.
// The result has name, path, status ('pass', 'fail', 'threw', or 'timeout'), finished, timedOut, passed, failed, skipped, failures (their messages), errors ({ message, stack }), and duration in milliseconds.
// The status is 'threw' when the page had an error it didn't catch, even if it finished; otherwise 'timeout' when it didn't finish, 'fail' when a check failed, and 'pass' when none did.
// The process should exit once the case ends. Until then, an error the page has goes to options.console and leaves the result as it was.
function runCase (name, environment, options) {
  var test = cases.find(function (entry) {
    return entry.name === name
  })
  if (!test) {
    return Promise.reject(new Error('No WebGL 2 conformance case is called ' + name))
  }
  if (started) {
    return Promise.reject(new Error('A process can run one WebGL 2 conformance case, since its page keeps the global object'))
  }
  started = true
  return runCaseIn(ROOT, test, environment, options)
}

module.exports = {
  version: '2.0.1',
  cases: cases,
  runCase: runCase,
  DEFAULT_TIMEOUT: runCaseIn.DEFAULT_TIMEOUT
}
