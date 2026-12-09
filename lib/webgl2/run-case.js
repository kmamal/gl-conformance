'use strict'

module.exports = runCase

var Console = require('console').Console
var openPage = require('./page')

// As in Khronos's webgl-test-harness.js, a case times out when it goes this long without a result.
var DEFAULT_TIMEOUT = 20000

function errorMessage (error) {
  if (error instanceof Error) {
    return error.name + ': ' + error.message
  }
  try {
    return String(error)
  } catch (e) {
    return Object.prototype.toString.call(error)
  }
}

// Runs one case's page with this process's global object as its window, and resolves with its result when the page tells the harness it's finished, or when it times out.
// The page's globals, timers, and contexts stay afterwards, so the process should exit after one case.
// Its listeners for uncaught errors and unhandled rejections stay too, so that an error the page has after the case ends, before the process exits, goes to the page's console instead of crashing the process and changing its exit code.
function runCase (root, test, environment, options) {
  options = options || {}
  var timeout = options.timeout || DEFAULT_TIMEOUT
  var pageConsole = options.console || new Console(process.stderr, process.stderr)
  var started = performance.now()
  var result = {
    name: test.name,
    path: test.path,
    status: null,
    finished: false,
    timedOut: false,
    passed: 0,
    failed: 0,
    skipped: 0,
    failures: [],
    errors: [],
    duration: 0
  }

  return new Promise(function (resolve, reject) {
    var done = false
    var deadline = 0
    var watchdog = null

    // The watchdog checks the deadline when it fires, so a result only moves the deadline.
    function bumpTimeout () {
      deadline = performance.now() + timeout
      if (!watchdog) {
        armWatchdog(timeout)
      }
    }

    function armWatchdog (delay) {
      watchdog = setTimeout(function () {
        watchdog = null
        if (done) {
          return
        }
        var remaining = deadline - performance.now()
        if (remaining > 0) {
          armWatchdog(remaining)
        } else {
          end(true)
        }
      }, delay)
    }

    var harness = {
      reportResults: function (url, success, message, skipped) {
        if (done) {
          return
        }
        message = String(message)
        if (skipped) {
          result.skipped += 1
        } else if (success) {
          result.passed += 1
        } else {
          result.failed += 1
          result.failures.push(message)
        }
        if (options.onResult) {
          options.onResult({ ok: !!success, skipped: !!skipped, message: message })
        }
        bumpTimeout()
      },
      notifyFinished: function () {
        if (!done) {
          result.finished = true
          end(false)
        }
      }
    }

    // Errors the page doesn't catch go to window.onerror first, which can handle them by returning true, as in a browser.
    function reportError (error) {
      if (done) {
        reportLateError(error)
        return
      }
      var onerror = globalThis.onerror
      if (typeof onerror === 'function') {
        try {
          if (onerror.call(globalThis, errorMessage(error), '', 0, 0, error) === true) {
            return
          }
        } catch (handlerError) {
          error = handlerError
        }
      }
      recordError(errorMessage(error), error)
    }

    function recordError (message, error) {
      var entry = { message: message }
      if (error && error.stack) {
        entry.stack = String(error.stack)
      }
      result.errors.push(entry)
      if (options.onError) {
        options.onError(entry)
      }
      bumpTimeout()
    }

    // The result is settled by then, so the error leaves it as it was.
    function reportLateError (error) {
      pageConsole.error('gl-conformance: after the case ended, the page had an uncaught error, which leaves its result as it was: ' + errorMessage(error))
    }

    function onUncaughtException (error) {
      reportError(error)
    }

    function onUnhandledRejection (reason) {
      if (done) {
        reportLateError(reason)
      } else {
        recordError('Unhandled promise rejection: ' + errorMessage(reason), reason)
      }
    }

    // The error listeners stay after this, as the comment above runCase says.
    function end (timedOut) {
      if (done) {
        return
      }
      done = true
      clearTimeout(watchdog)
      result.timedOut = timedOut
      result.duration = Math.round(performance.now() - started)
      if (result.errors.length) {
        result.status = 'threw'
      } else if (timedOut) {
        result.status = 'timeout'
      } else if (result.failed) {
        result.status = 'fail'
      } else {
        result.status = 'pass'
      }
      resolve(result)
    }

    process.on('uncaughtException', onUncaughtException)
    process.on('unhandledRejection', onUnhandledRejection)
    bumpTimeout()

    try {
      openPage({
        root: root,
        pagePath: test.path,
        query: 'webglVersion=2',
        createContext: function (width, height, attributes, version) {
          return environment.createContext(width, height, attributes, version)
        },
        resizeContext: typeof environment.resizeContext === 'function'
          ? function (context, width, height) {
            environment.resizeContext(context, width, height)
          }
          : null,
        harness: harness,
        reportError: reportError,
        console: pageConsole
      })
    } catch (error) {
      // The page itself couldn't be read, which is a problem with the package rather than the case.
      done = true
      clearTimeout(watchdog)
      process.removeListener('uncaughtException', onUncaughtException)
      process.removeListener('unhandledRejection', onUnhandledRejection)
      reject(error)
    }
  })
}

runCase.DEFAULT_TIMEOUT = DEFAULT_TIMEOUT
