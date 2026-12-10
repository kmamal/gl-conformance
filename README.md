gl-conformance
==============
A port of the Khronos ARB WebGL conformance test suite to CommonJS and tape, so that it can be run without a browser or from within browserify easily.

# Example usage

To use the test suite, you pass it a reference to tape and whatever function you are going to use to create WebGL contexts:

```javascript
require('gl-conformance')({
  tape: require('tape'),
  createContext: function(width, height, options) {
    //Replace this with a function that constructs your WebGL context
    var canvas    = document.createElement('canvas')
    canvas.width  = width
    canvas.height = height
    var context   = canvas.getContext('webgl', options)
    return context
  }
})
```

Then it will churn away at all the Khronos/ARB test cases and report the output to stdout as one would expect tap/tape to do.

# Installation

```
npm install gl-conformance
```

# API

### `require('gl-conformance')(environment)`
Runs the WebGL conformance suite within the given environment.  `environment` is an object with the following properties:

* `tape` a refernce to a [`tape` object](https://www.npmjs.org/package/tape)
* `createContext(width,height,opts)` a function which creates a WebGL context from the given parameters
* `filter(caseName)` an optional filter which returns `true` if the case `caseName` should be run

A canvas's 2D context, in both suites, is drawn by [`@napi-rs/canvas`](https://www.npmjs.com/package/@napi-rs/canvas) with Skia, so the tests that upload textures from 2D canvases and `ImageData` check what a browser would draw. A canvas's `toDataURL` encodes its 2D pixels or its WebGL drawing buffer, as a browser does. Images and video aren't decoded.

In a browser bundle of the WebGL 1 suite, such as `npm test` makes, the browser draws the 2D contexts instead: `package.json`'s `browser` field swaps `@napi-rs/canvas` for `lib/browser-canvas.js`, which also lets the browser's `texImage2D` and `texSubImage2D` upload the suite's canvas elements.

# WebGL 2

`require('@stackgl/gl-conformance/webgl2')` has the WebGL 2.0 conformance tests, from Khronos's tree in `sdk/tests` at version 2.0.1: `conformance/`, `conformance/more/`, and `conformance2/`, without `deqp/` for now. As in Khronos's harness, every page gets `webglVersion=2`, so the shared `conformance/` tests run their WebGL 2 checks too.

A case runs its test page as a browser would, with the process's global object as the page's window: its scripts run in order at the global scope, and it ends when the page tells the harness it's finished, which is often after it returns. A process can run one case, so run each case in its own process, for example with `webgl2-cli.js`.

### `cases`
Each case has `name`, its path with `/` as `_` and without `.html` (such as `conformance2_attribs_gl-vertexattribipointer`), `path` in Khronos's tree, and `slow`, which is `true` for the tests Khronos's lists mark `--slow`.

A case that tests a browser feature Node doesn't have also has `needsBrowser`, a short reason: `'image element'`, `'SVG image'`, `'video'`, `'ImageBitmap'`, `'ImageDecoder'`, `'OffscreenCanvas'`, `'worker'`, `'page reload'`, or `'compositing'`. Such a case still runs, but it skips itself, times out waiting for an image or a video to load, or checks what only a browser does, so its result says little about the context. `lib/webgl2/needs-browser.js` lists them.

### `runCase(name, environment[, options])`
Runs the case called `name`, and resolves with its result. `environment` has:

* `createContext(width, height, attributes, version)`, which makes a WebGL 2 context when `version` is 2 and a WebGL 1 context when it's 1, or returns `null`. The pages ask for each context through a canvas's `getContext`, with `'webgl2'`, or with `'webgl'` or `'experimental-webgl'`. Unless the context has its own `canvas` property, `getContext` sets `context.canvas` to the page's canvas element, so the context must let `canvas` be set, with a writable property or a setter. A context whose `canvas` has only a getter, as in a browser, makes `getContext` throw.
* `resizeContext(context, width, height)`, optional, which resizes a context's drawing buffer when a page sets its canvas's `width` or `height`. Without it, a context's own `resize(width, height)` does, if it has one. A test such as `conformance2/context/methods-2.html` fails on a method the context has that WebGL doesn't, so an environment that would add `resize` to its contexts can export this instead.

The tests also need the WebGL classes as globals, such as `WebGL2RenderingContext` and `WebGLVertexArrayObject`, which the environment sets.

`options` can have:

* `timeout`: how long, in milliseconds, the case can go without a result before it times out. It's 20000 by default, as in Khronos's harness.
* `onResult({ ok, skipped, message })` and `onError({ message, stack })`, called as each result or uncaught error comes in.
* `console`: the page's console. By default it writes to stderr.

The result has `name`, `path`, `status`, `finished`, `timedOut`, `passed`, `failed`, `skipped`, `failures` (the failed checks' messages), `errors` (`{ message, stack }` for each error the page didn't catch, and for each script it loads that's missing from the tree), and `duration` in milliseconds. `status` is `'threw'` when the page had an error it didn't catch, even if it finished, and otherwise `'timeout'` when it didn't finish, `'fail'` when a check failed, and `'pass'` when none did.

The page's globals, timers, and contexts stay after the case ends, so exit the process then. `runCase`'s listeners for uncaught errors and unhandled rejections stay too, so an error the page has after the case ends goes to its console and leaves the result as it was, instead of crashing the process.

### `webgl2-cli.js`
Runs one case in its process and prints its results as TAP:

```
node node_modules/@stackgl/gl-conformance/webgl2-cli.js --environment ./environment.js [--timeout 20000] [--failures-only] conformance2_attribs_gl-vertexattribipointer
```

The environment module exports `createContext`, and `resizeContext` if it has one, and sets the globals. A case that needs a browser prints a `# needs a browser:` comment with the reason. The exit code is 0 for `pass`, 1 for `fail`, 2 for `threw`, 3 for `timeout`, and 4 for a usage error; anything else, such as a signal, means the process crashed. The page's console writes to stderr.

# Building the test suite

If you are installing from npm, you can ignore this section.  Otherwise, for users who are building the project from github, you need to do the following:


### 1. Install dependencies

```
npm install
```

### 2. Run the build script

```
npm run-script build
```

This builds `node-test/`, WebGL 1.0.3's suite for `run-test.js`, and `node-test2/`, the WebGL 2 cases with the folders of `sdk/tests` they use. `node build.js webgl1` or `node build.js webgl2` builds one.

### 3. Run the test (uses browser WebGL context)

```
npm test
```

### 4. Publish

```
npm publish
```

# License
Conformance tests are (c) Khronos ARB

CommonJS port by Mikola Lysenko
