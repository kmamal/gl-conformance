'use strict'

// Opens a Khronos test page as a browser would, with this process's global object as its window.
// The page's scripts run at the global scope, in document order, each as its element is inserted, so their var, let, const, and function declarations are shared as in a browser; then DOMContentLoaded and load fire.
// A process can open one page, since the page's globals stay.

module.exports = openPage

var fs = require('fs')
var path = require('path')
var vm = require('vm')
var dom = require('./dom')
var parseHTML = require('./parse-html')
var canvas2d = require('../canvas-2d')

var ORIGIN = 'http://localhost'

var JAVASCRIPT_TYPES = new Set([
  'text/javascript', 'application/javascript', 'application/x-javascript', 'application/ecmascript', 'text/ecmascript', 'text/jscript'
])

// Elements that a page's parser puts in the head when they come before the body.
var HEAD_ELEMENTS = new Set(['base', 'link', 'meta', 'script', 'style', 'title', 'noscript', 'template'])

// The body's event handler attributes that set the window's handlers.
var WINDOW_HANDLERS = new Set(['onload', 'onerror', 'onresize', 'onmessage', 'onbeforeunload', 'onunload', 'onfocus', 'onblur', 'onpagehide', 'onpageshow'])

// A Map, so that a name such as 'toString' isn't found on Object.prototype.
var CONTEXT_KINDS = new Map([['webgl', 'webgl'], ['experimental-webgl', 'webgl'], ['webgl2', 'webgl2'], ['2d', '2d']])

function define (object, name, value) {
  Object.defineProperty(object, name, { value: value, writable: true, configurable: true, enumerable: true })
}

// options has:
// - root: the folder with the Khronos tree's files.
// - pagePath: the page's path in the tree, such as 'conformance2/attribs/gl-vertexattribipointer.html'.
// - query: the page URL's query, such as 'webglVersion=2'.
// - createContext(width, height, attributes, version): makes a WebGL context, version 1 or 2, or returns null. Unless the context has its own canvas property, getContext sets context.canvas to the page's element, so the context must let canvas be set.
// - resizeContext(context, width, height): optional, resizes a context's drawing buffer when its canvas's width or height changes. Without it, the context's own resize method does, if it has one.
// - harness: the object the page sees as window.parent.webglTestHarness, with reportResults and notifyFinished.
// - reportError(error): takes errors the page doesn't catch.
// - console: the page's console.
function openPage (options) {
  var root = path.resolve(options.root)
  var global = globalThis
  var pageURL = ORIGIN + '/' + options.pagePath + (options.query ? '?' + options.query : '')
  var pageFile = path.join(root, options.pagePath)
  var reportError = options.reportError

  // Loads that hold back the window's load event: images and scripts that the page's elements ask for.
  var pendingLoads = 0
  var parsed = false
  var loadFired = false
  var warnedImages = false

  function fileForURL (href) {
    var url
    var pathname
    try {
      url = new URL(href, pageURL)
      pathname = decodeURIComponent(url.pathname)
    } catch (error) {
      return null
    }
    if (url.origin !== ORIGIN) {
      return null
    }
    var file = path.join(root, pathname)
    var relative = path.relative(root, file)
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return null
    }
    return file
  }

  function readURL (href) {
    var file = fileForURL(href)
    if (!file) {
      return null
    }
    try {
      return fs.readFileSync(file)
    } catch (error) {
      return null
    }
  }

  var document = new dom.Document(pageURL, {
    location: null,
    window: global,
    getCanvasContext: getCanvasContext,
    loadImage: loadImage,
    runScript: runInsertedScript,
    reportError: reportError,
    idInserted: defineNamedElement
  })

  // As in a browser, an element with an id is a global of that name, unless a global already has the name, and assigning the global or declaring it with a value replaces it.
  // A browser looks these up through an object in the window's prototype chain, but a Proxy there stops V8 from throwing on assignments to undeclared names in strict code, so each is an accessor on the global object instead.
  // One difference remains: a later `var name` without a value leaves the element, where a browser has undefined.
  function defineNamedElement (id) {
    if (!id || id in global) {
      return
    }
    Object.defineProperty(global, id, {
      configurable: true,
      enumerable: false,
      get: function () {
        var element = document.getElementById(id)
        return element === null ? undefined : element
      },
      set: function (value) {
        define(global, id, value)
      }
    })
  }

  function getCanvasContext (canvas, type, attributes) {
    var kind = CONTEXT_KINDS.get(type)
    if (!kind) {
      return null
    }
    if (canvas._contextKind) {
      return canvas._contextKind === kind ? canvas._context : null
    }
    var context
    if (kind === '2d') {
      var created = canvas2d.createContext(canvas, canvas.width, canvas.height, attributes)
      context = created.context
      canvas._onResize = created.resize
      canvas._imageSource = function () {
        return created.canvas
      }
    } else {
      context = options.createContext(Math.max(1, canvas.width), Math.max(1, canvas.height), attributes, kind === 'webgl2' ? 2 : 1)
      if (!context) {
        return null
      }
      if (!Object.hasOwn(context, 'canvas')) {
        context.canvas = canvas
      }
      canvas._imageSource = function () {
        return canvas2d.fromPixels(canvas2d.readDrawingBuffer(context))
      }
      canvas._onResize = function (width, height) {
        if (options.resizeContext) {
          options.resizeContext(context, Math.max(1, width), Math.max(1, height))
        } else if (typeof context.resize === 'function') {
          context.resize(Math.max(1, width), Math.max(1, height))
        }
      }
    }
    canvas._contextKind = kind
    canvas._context = context
    return context
  }

  // Images can't be decoded yet, so an image fails to load, as one does in a browser when it can't decode the file.
  // Whatever happens, the load ends, so that it can't hold back the window's load event.
  function loadImage (image) {
    pendingLoads += 1
    setTimeout(function () {
      try {
        if (!warnedImages) {
          warnedImages = true
          // A data URL from toDataURL can be long, so the warning gives its start.
          var src = image.src.length > 80 ? image.src.slice(0, 80) + '…' : image.src
          global.console.warn('gl-conformance: images are not decoded, so ' + src + ' fires error instead of load.')
        }
        image.complete = true
        image.naturalWidth = 0
        image.naturalHeight = 0
        dom.fireEvent(image, 'error')
      } finally {
        loadFinished()
      }
    }, 0)
  }

  function loadFinished () {
    pendingLoads -= 1
    maybeFireLoad()
  }

  function isJavaScript (script) {
    var type = script.getAttribute('type')
    if (type === null || type.trim() === '') {
      var language = script.getAttribute('language')
      return !language || /^(java|ecma|j)script/i.test(language.trim())
    }
    type = type.trim().toLowerCase()
    if (type === 'module') {
      reportError(new Error('gl-conformance cannot run module scripts: ' + (script.src || 'an inline script')))
      return false
    }
    return JAVASCRIPT_TYPES.has(type.split(';')[0].trim())
  }

  function runCode (code, filename, lineOffset, columnOffset, script) {
    var previous = document.currentScript
    document.currentScript = script
    try {
      vm.runInThisContext(code, { filename: filename, lineOffset: lineOffset, columnOffset: columnOffset })
    } catch (error) {
      reportError(error)
    } finally {
      document.currentScript = previous
    }
  }

  // Runs an external script and fires load.
  // A missing file fires error, as a browser does on a 404, but unlike a browser it's also reported as an uncaught error, which makes the case's status 'threw'.
  // In the tree, a missing script means the package's copy of it is broken, and the one script a page inserts itself is js-test-post.js, which ends the case, so without the error the case would only time out.
  function runExternalScript (script) {
    var src = script.src
    var file = fileForURL(src)
    var code = readURL(src)
    if (code === null) {
      reportError(new Error('gl-conformance could not load the script ' + src))
      dom.fireEvent(script, 'error')
      return
    }
    runCode(code.toString(), file, 0, 0, script)
    dom.fireEvent(script, 'load')
  }

  // Runs a script that the page's own code inserted: an external one after it loads, and an inline one at once.
  // An external one's load ends whatever happens, as an image's does.
  function runInsertedScript (script) {
    if (!isJavaScript(script)) {
      return
    }
    if (script.hasAttribute('src')) {
      pendingLoads += 1
      setTimeout(function () {
        try {
          runExternalScript(script)
        } finally {
          loadFinished()
        }
      }, 0)
    } else {
      runCode(script.text, pageURL, 0, 0, script)
    }
  }

  function compileHandler (code, line) {
    try {
      return vm.runInThisContext('(function (event) {\n' + code + '\n})', { filename: pageFile, lineOffset: line - 2 })
    } catch (error) {
      reportError(error)
      return null
    }
  }

  function setAttributes (element, parsedElement, handlersOnWindow) {
    parsedElement.attrs.forEach(function (attr) {
      var name = attr[0]
      var value = attr[1]
      element._attributes.set(name, value)
      if (name.indexOf('on') === 0) {
        var handler = compileHandler(value, parsedElement.line)
        if (handlersOnWindow && WINDOW_HANDLERS.has(name)) {
          global[name] = handler
        } else {
          element[name] = handler
        }
      } else {
        element._attributeChanged(name)
      }
    })
  }

  var bodyStarted = false

  // Inserts a parsed node and its children, running each script as it's inserted, as a browser's parser does.
  function insert (parsedNode, parent) {
    if (parsedNode.type === 'text') {
      if (parent === document.documentElement) {
        if (!parsedNode.text.trim()) {
          return
        }
        parent = document.body
      }
      parent.appendChild(document.createTextNode(parsedNode.text))
      return
    }
    var name = parsedNode.name
    if (name === 'html') {
      setAttributes(document.documentElement, parsedNode, false)
      insertChildren(parsedNode, document.documentElement)
      return
    }
    if (name === 'head') {
      setAttributes(document.head, parsedNode, false)
      insertChildren(parsedNode, document.head)
      return
    }
    if (name === 'body') {
      bodyStarted = true
      setAttributes(document.body, parsedNode, true)
      insertChildren(parsedNode, document.body)
      return
    }
    if (parent === document.documentElement || parent === document.head) {
      if (bodyStarted || !HEAD_ELEMENTS.has(name)) {
        bodyStarted = true
        parent = document.body
      } else {
        parent = document.head
      }
    }
    var element = document.createElement(name)
    if (name === 'script') {
      element._started = true
      setAttributes(element, parsedNode, false)
      parsedNode.children.forEach(function (child) {
        element.appendChild(document.createTextNode(child.text))
      })
      parent.appendChild(element)
      if (!isJavaScript(element)) {
        return
      }
      if (element.hasAttribute('src')) {
        runExternalScript(element)
      } else {
        runCode(element.text, pageFile, parsedNode.textLine - 1, parsedNode.textColumn, element)
      }
      return
    }
    setAttributes(element, parsedNode, false)
    parent.appendChild(element)
    insertChildren(parsedNode, element)
  }

  function insertChildren (parsedNode, parent) {
    parsedNode.children.forEach(function (child) {
      insert(child, parent)
    })
  }

  function maybeFireLoad () {
    if (!parsed || pendingLoads > 0 || loadFired) {
      return
    }
    loadFired = true
    setTimeout(function () {
      document.readyState = 'complete'
      dom.fireEvent(document, 'readystatechange')
      fireWindowEvent('load')
    }, 0)
  }

  // window
  var windowEvents = new EventTarget()

  function fireWindowEvent (type, properties) {
    var event = new Event(type)
    if (properties) {
      Object.keys(properties).forEach(function (key) {
        Object.defineProperty(event, key, { value: properties[key], enumerable: true })
      })
    }
    var handler = global['on' + type]
    if (typeof handler === 'function') {
      try {
        handler.call(global, event)
      } catch (error) {
        reportError(error)
      }
    }
    windowEvents.dispatchEvent(event)
  }

  var url = new URL(pageURL)
  var location = {
    href: url.href,
    origin: url.origin,
    protocol: url.protocol,
    host: url.host,
    hostname: url.hostname,
    port: url.port,
    pathname: url.pathname,
    search: url.search,
    hash: url.hash,
    assign: function () {},
    replace: function () {},
    reload: function () {},
    toString: function () {
      return this.href
    }
  }
  document._hooks.location = location

  var animationFrames = new Map()
  var nextAnimationFrame = 1

  function Image (width, height) {
    var image = document.createElement('img')
    if (width !== undefined) {
      image.width = width
    }
    if (height !== undefined) {
      image.height = height
    }
    return image
  }
  Image.prototype = dom.HTMLImageElement.prototype

  var originalFetch = global.fetch

  define(global, 'window', global)
  define(global, 'self', global)
  define(global, 'top', global)
  define(global, 'frames', global)
  define(global, 'parent', { webglTestHarness: options.harness })
  define(global, 'frameElement', null)
  define(global, 'opener', null)
  define(global, 'name', '')
  define(global, 'closed', false)
  define(global, 'length', 0)
  define(global, 'document', document)
  define(global, 'location', location)
  define(global, 'console', options.console)
  define(global, 'devicePixelRatio', 1)
  define(global, 'innerWidth', 1024)
  define(global, 'innerHeight', 768)
  define(global, 'outerWidth', 1024)
  define(global, 'outerHeight', 768)
  define(global, 'screen', { width: 1024, height: 768, availWidth: 1024, availHeight: 768, colorDepth: 24, pixelDepth: 24 })
  define(global, 'scrollX', 0)
  define(global, 'scrollY', 0)
  define(global, 'pageXOffset', 0)
  define(global, 'pageYOffset', 0)
  define(global, 'isSecureContext', true)
  ;['scroll', 'scrollTo', 'scrollBy', 'focus', 'blur', 'close', 'print', 'stop', 'moveTo', 'resizeTo'].forEach(function (name) {
    define(global, name, function () {})
  })
  define(global, 'alert', function (message) {
    global.console.log('alert:', message)
  })
  define(global, 'confirm', function () {
    return false
  })
  define(global, 'prompt', function () {
    return null
  })
  define(global, 'open', function () {
    return null
  })
  define(global, 'addEventListener', function (type, listener, options) {
    windowEvents.addEventListener(type, listener, options)
  })
  define(global, 'removeEventListener', function (type, listener, options) {
    windowEvents.removeEventListener(type, listener, options)
  })
  define(global, 'dispatchEvent', function (event) {
    return windowEvents.dispatchEvent(event)
  })
  define(global, 'postMessage', function (message) {
    var data = message
    try {
      data = structuredClone(message)
    } catch (error) {}
    setImmediate(function () {
      fireWindowEvent('message', { data: data, origin: ORIGIN, source: global, ports: [], lastEventId: '' })
    })
  })
  define(global, 'requestAnimationFrame', function (callback) {
    var id = nextAnimationFrame++
    animationFrames.set(id, setTimeout(function () {
      animationFrames.delete(id)
      callback(performance.now())
    }, 16))
    return id
  })
  define(global, 'cancelAnimationFrame', function (id) {
    clearTimeout(animationFrames.get(id))
    animationFrames.delete(id)
  })
  define(global, 'requestIdleCallback', function (handler) {
    return setTimeout(function () {
      handler({ didTimeout: false, timeRemaining: function () { return 50 } })
    }, 1)
  })
  define(global, 'cancelIdleCallback', function (id) {
    clearTimeout(id)
  })
  define(global, 'getComputedStyle', function (element) {
    return element.style
  })
  define(global, 'matchMedia', function (query) {
    return {
      matches: false,
      media: query,
      addListener: function () {},
      removeListener: function () {},
      addEventListener: function () {},
      removeEventListener: function () {}
    }
  })

  define(global, 'Node', dom.Node)
  define(global, 'Text', dom.Text)
  define(global, 'Comment', dom.Comment)
  define(global, 'DocumentFragment', dom.DocumentFragment)
  define(global, 'Element', dom.Element)
  define(global, 'HTMLElement', dom.HTMLElement)
  define(global, 'HTMLScriptElement', dom.HTMLScriptElement)
  define(global, 'HTMLCanvasElement', dom.HTMLCanvasElement)
  define(global, 'HTMLImageElement', dom.HTMLImageElement)
  define(global, 'HTMLMediaElement', dom.HTMLMediaElement)
  define(global, 'HTMLVideoElement', dom.HTMLVideoElement)
  define(global, 'Document', dom.Document)
  define(global, 'Image', Image)
  define(global, 'ImageData', canvas2d.ImageData)
  define(global, 'CanvasRenderingContext2D', canvas2d.CanvasRenderingContext2D)
  define(global, 'XMLHttpRequest', createXMLHttpRequest(readURL, pageURL))
  define(global, 'fetch', function (input, init) {
    var href = new URL(input instanceof Request ? input.url : String(input), pageURL).href
    if (new URL(href).origin !== ORIGIN) {
      return originalFetch ? originalFetch(input, init) : Promise.reject(new TypeError('Failed to fetch'))
    }
    var body = readURL(href)
    return Promise.resolve(body === null
      ? new Response('Not Found', { status: 404, statusText: 'Not Found' })
      : new Response(body, { status: 200, statusText: 'OK' }))
  })

  var tree = parseHTML(fs.readFileSync(pageFile, 'utf8'))
  insertChildren(tree, document.documentElement)
  parsed = true

  setTimeout(function () {
    document.readyState = 'interactive'
    dom.fireEvent(document, 'readystatechange')
    var event = dom.fireEvent(document, 'DOMContentLoaded', { bubbles: true })
    if (!event.cancelBubble) {
      fireWindowEvent('DOMContentLoaded')
    }
    maybeFireLoad()
  }, 0)

  return document
}

// An XMLHttpRequest that reads the tree's files, with status 200, or 404 for a missing file.
function createXMLHttpRequest (readURL, pageURL) {
  class XMLHttpRequest extends EventTarget {
    constructor () {
      super()
      this.readyState = 0
      this.status = 0
      this.statusText = ''
      this.responseType = ''
      this.response = null
      this.responseURL = ''
      this.timeout = 0
      this.withCredentials = false
      this._text = ''
    }

    open (method, url, async) {
      this._url = new URL(url, pageURL).href
      this._async = async !== false
      this.readyState = 1
    }

    overrideMimeType () {}

    setRequestHeader () {}

    getResponseHeader () {
      return null
    }

    getAllResponseHeaders () {
      return ''
    }

    abort () {
      this._aborted = true
    }

    get responseText () {
      if (this.responseType !== '' && this.responseType !== 'text') {
        throw new DOMException("Failed to read the 'responseText' property from 'XMLHttpRequest': The value is only accessible if the object's 'responseType' is '' or 'text'.", 'InvalidStateError')
      }
      return this._text
    }

    send () {
      var request = this
      function complete () {
        if (request._aborted) {
          return
        }
        var body = readURL(request._url)
        request.responseURL = request._url
        request.status = body === null ? 404 : 200
        request.statusText = body === null ? 'Not Found' : 'OK'
        body = body || Buffer.alloc(0)
        request._text = body.toString()
        switch (request.responseType) {
          case 'arraybuffer':
            request.response = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength)
            break
          case 'json':
            try {
              request.response = JSON.parse(request._text)
            } catch (error) {
              request.response = null
            }
            break
          case 'blob':
            request.response = new Blob([body])
            break
          default:
            request.response = request._text
        }
        request.readyState = 4
        ;['readystatechange', 'load', 'loadend'].forEach(function (type) {
          var handler = request['on' + type]
          var event = new Event(type)
          if (typeof handler === 'function') {
            handler.call(request, event)
          }
          request.dispatchEvent(event)
        })
      }
      if (this._async) {
        setTimeout(complete, 0)
      } else {
        complete()
      }
    }
  }
  return XMLHttpRequest
}
