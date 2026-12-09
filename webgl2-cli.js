#!/usr/bin/env node
'use strict'

// Runs one WebGL 2 conformance case in this process and prints its results as TAP.
// node webgl2-cli.js --environment <module> [--timeout <ms>] [--failures-only] <case name>
// The environment module exports createContext(width, height, attributes, version), and optionally resizeContext(context, width, height), as webgl2.js's runCase takes them, and sets the globals the tests need, such as WebGL2RenderingContext.
// The exit code is 0 for pass, 1 for fail, 2 for threw, 3 for timeout, and 4 for a usage error. The page's console output goes to stderr.

var path = require('path')

var USAGE = 'Usage: node webgl2-cli.js --environment <module> [--timeout <ms>] [--failures-only] <case name>'
var EXIT_CODES = { pass: 0, fail: 1, threw: 2, timeout: 3 }

function usage (message) {
  process.stderr.write((message ? message + '\n' : '') + USAGE + '\n')
  process.exit(4)
}

var environmentPath = null
var timeout
var failuresOnly = false
var name = null
var args = process.argv.slice(2)
for (var i = 0; i < args.length; ++i) {
  if (args[i] === '--environment') {
    environmentPath = args[++i]
  } else if (args[i] === '--timeout') {
    timeout = Number(args[++i])
    if (!(timeout > 0)) {
      usage('--timeout takes a number of milliseconds.')
    }
  } else if (args[i] === '--failures-only') {
    failuresOnly = true
  } else if (args[i][0] === '-') {
    usage('Unknown option ' + args[i])
  } else if (name === null) {
    name = args[i]
  } else {
    usage('Give one case name.')
  }
}
if (!environmentPath || !name) {
  usage()
}

var webgl2 = require('./webgl2')
var test = webgl2.cases.find(function (entry) { return entry.name === name })
if (!test) {
  usage('No WebGL 2 conformance case is called ' + name + '.')
}

var environment = require(path.resolve(environmentPath))

// TAP reads # as the start of a directive, such as SKIP, so descriptions escape it.
function description (message) {
  return String(message).replace(/\s+/g, ' ').replace(/\\/g, '\\\\').replace(/#/g, '\\#')
}

var count = 0
function write (text) {
  process.stdout.write(text + '\n')
}

function point (ok, message, directive) {
  count += 1
  write((ok ? 'ok ' : 'not ok ') + count + ' ' + description(message) + (directive ? ' # ' + directive : ''))
}

function yamlBlock (fields) {
  write('  ---')
  Object.keys(fields).forEach(function (key) {
    write('  ' + key + ': |-')
    String(fields[key]).split('\n').forEach(function (line) {
      write('    ' + line)
    })
  })
  write('  ...')
}

write('TAP version 13')
write('# ' + name)
// A case that needs a browser still runs, but its results don't say much about the context.
if (test.needsBrowser) {
  write('# needs a browser: ' + test.needsBrowser)
}

webgl2.runCase(name, environment, {
  timeout: timeout,
  onResult: function (result) {
    if (result.skipped) {
      if (!failuresOnly) {
        point(true, result.message, 'SKIP')
      }
    } else if (!result.ok || !failuresOnly) {
      point(result.ok, result.message)
    }
  },
  onError: function (error) {
    point(false, 'Uncaught ' + error.message)
    if (error.stack) {
      yamlBlock({ stack: error.stack })
    }
  }
}).then(function (result) {
  if (result.timedOut) {
    point(false, 'Timed out after ' + (timeout || webgl2.DEFAULT_TIMEOUT) + ' ms without a result')
  }
  write('1..' + count)
  write('# pass ' + result.passed)
  write('# fail ' + result.failed)
  if (result.skipped) {
    write('# skip ' + result.skipped)
  }
  if (result.errors.length) {
    write('# uncaught errors ' + result.errors.length)
  }
  // The page's timers and contexts would keep the process running, so it exits once its output is written.
  process.stdout.write('# status ' + result.status + ' (' + result.duration + ' ms)\n', function () {
    process.exit(EXIT_CODES[result.status])
  })
}, function (error) {
  process.stderr.write(error.stack + '\n')
  process.exit(4)
})
