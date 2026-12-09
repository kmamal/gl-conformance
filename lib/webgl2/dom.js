'use strict'

// A small DOM for the Khronos test pages: enough of Node, Element, and Document for the harness and the tests, with canvas, script, and image elements.
// Results show in a browser through spans added to the page; here they're kept as elements, but nothing draws them.

var parseHTML = require('./parse-html')
var canvas2d = require('../canvas-2d')

var HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml'

function domException (message, name) {
  return new DOMException(message, name)
}

// Calls an on<type> handler and the listeners for an event, as a browser does when it fires one.
function fireEvent (target, type, init) {
  var event = new Event(type, init)
  if (init) {
    Object.keys(init).forEach(function (key) {
      if (!(key in event)) {
        event[key] = init[key]
      }
    })
  }
  var handler = target['on' + type]
  if (typeof handler === 'function') {
    try {
      handler.call(target, event)
    } catch (error) {
      reportError(target, error)
    }
  }
  target.dispatchEvent(event)
  return event
}

function reportError (target, error) {
  var document = target.ownerDocument || target
  if (document && document._reportError) {
    document._reportError(error)
  } else {
    throw error
  }
}

class Node extends EventTarget {
  constructor (document) {
    super()
    this.ownerDocument = document
    this.parentNode = null
    this.childNodes = []
  }

  get firstChild () {
    return this.childNodes[0] || null
  }

  get lastChild () {
    return this.childNodes[this.childNodes.length - 1] || null
  }

  get nextSibling () {
    var parent = this.parentNode
    return parent ? parent.childNodes[parent.childNodes.indexOf(this) + 1] || null : null
  }

  get previousSibling () {
    var parent = this.parentNode
    return parent ? parent.childNodes[parent.childNodes.indexOf(this) - 1] || null : null
  }

  get parentElement () {
    return this.parentNode instanceof Element ? this.parentNode : null
  }

  get isConnected () {
    var node = this
    while (node.parentNode) {
      node = node.parentNode
    }
    return node instanceof Document
  }

  get nodeValue () {
    return null
  }

  hasChildNodes () {
    return this.childNodes.length > 0
  }

  contains (other) {
    for (var node = other; node; node = node.parentNode) {
      if (node === this) {
        return true
      }
    }
    return false
  }

  appendChild (child) {
    return this.insertBefore(child, null)
  }

  insertBefore (child, reference) {
    if (child instanceof DocumentFragment) {
      child.childNodes.slice().forEach(function (node) {
        this.insertBefore(node, reference)
      }, this)
      return child
    }
    if (!(child instanceof Node)) {
      throw new TypeError("Failed to execute 'insertBefore' on 'Node': parameter 1 is not of type 'Node'.")
    }
    if (child.contains(this)) {
      throw domException('The new child element contains the parent.', 'HierarchyRequestError')
    }
    if (reference === child) {
      reference = child.nextSibling
    }
    if (child.parentNode) {
      child.parentNode.removeChild(child)
    }
    var index = reference ? this.childNodes.indexOf(reference) : this.childNodes.length
    if (index < 0) {
      throw domException('The node before which the new node is to be inserted is not a child of this node.', 'NotFoundError')
    }
    this.childNodes.splice(index, 0, child)
    child.parentNode = this
    if (this.isConnected) {
      child._inserted()
    }
    return child
  }

  removeChild (child) {
    var index = this.childNodes.indexOf(child)
    if (index < 0) {
      throw domException('The node to be removed is not a child of this node.', 'NotFoundError')
    }
    this.childNodes.splice(index, 1)
    child.parentNode = null
    return child
  }

  replaceChild (child, old) {
    if (old.parentNode !== this) {
      throw domException('The node to be replaced is not a child of this node.', 'NotFoundError')
    }
    if (child !== old) {
      this.insertBefore(child, old)
      this.removeChild(old)
    }
    return old
  }

  remove () {
    if (this.parentNode) {
      this.parentNode.removeChild(this)
    }
  }

  append () {
    Array.prototype.forEach.call(arguments, function (node) {
      this.appendChild(typeof node === 'string' ? this.ownerDocument.createTextNode(node) : node)
    }, this)
  }

  get textContent () {
    return this.childNodes.map(function (node) {
      return node instanceof Comment ? '' : node.textContent
    }).join('')
  }

  set textContent (text) {
    this.childNodes.forEach(function (node) {
      node.parentNode = null
    })
    this.childNodes = []
    if (text !== null && text !== undefined && text !== '') {
      this.appendChild(this.ownerDocument.createTextNode(String(text)))
    }
  }

  cloneNode (deep) {
    var copy = this._cloneShallow()
    if (deep) {
      this.childNodes.forEach(function (node) {
        copy.appendChild(node.cloneNode(true))
      })
    }
    return copy
  }

  // Called when the node joins the document, for scripts and images to start loading.
  _inserted () {
    this.childNodes.forEach(function (node) {
      node._inserted()
    })
  }

  _forEachElement (callback) {
    for (var i = 0; i < this.childNodes.length; ++i) {
      var node = this.childNodes[i]
      if (node instanceof Element) {
        if (callback(node) === false) {
          return false
        }
        if (node._forEachElement(callback) === false) {
          return false
        }
      }
    }
  }

  getElementsByTagName (name) {
    var lower = name.toLowerCase()
    var found = []
    this._forEachElement(function (element) {
      if (lower === '*' || element.localName === lower) {
        found.push(element)
      }
    })
    return found
  }

  getElementsByClassName (names) {
    var wanted = names.split(/\s+/).filter(Boolean)
    var found = []
    this._forEachElement(function (element) {
      if (wanted.every(function (name) { return element.classList.contains(name) })) {
        found.push(element)
      }
    })
    return found
  }

  querySelectorAll (selectors) {
    var list = parseSelectors(selectors)
    var found = []
    this._forEachElement(function (element) {
      if (list.some(function (selector) { return matchesSelector(element, selector) })) {
        found.push(element)
      }
    })
    return found
  }

  querySelector (selectors) {
    return this.querySelectorAll(selectors)[0] || null
  }
}

Node.ELEMENT_NODE = 1
Node.TEXT_NODE = 3
Node.COMMENT_NODE = 8
Node.DOCUMENT_NODE = 9
Node.DOCUMENT_FRAGMENT_NODE = 11

// Selectors made of compound selectors (a tag, #id, .class, and [attr] or [attr=value]) joined by descendant combinators, in a list separated by commas.
function parseSelectors (text) {
  return text.split(',').map(function (selector) {
    return selector.trim().split(/\s+/).map(function (compound) {
      var parts = { tag: null, id: null, classes: [], attributes: [] }
      var re = /([#.]?)([\w-]+|\*)|\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g
      var match
      while ((match = re.exec(compound))) {
        if (match[3]) {
          parts.attributes.push([match[3].toLowerCase(), match[4]])
        } else if (match[1] === '#') {
          parts.id = match[2]
        } else if (match[1] === '.') {
          parts.classes.push(match[2])
        } else if (match[2] !== '*') {
          parts.tag = match[2].toLowerCase()
        }
      }
      return parts
    })
  })
}

function matchesCompound (element, parts) {
  return (!parts.tag || element.localName === parts.tag) &&
    (!parts.id || element.id === parts.id) &&
    parts.classes.every(function (name) { return element.classList.contains(name) }) &&
    parts.attributes.every(function (attr) {
      var value = element.getAttribute(attr[0])
      return value !== null && (attr[1] === undefined || value === attr[1])
    })
}

function matchesSelector (element, compounds) {
  if (!matchesCompound(element, compounds[compounds.length - 1])) {
    return false
  }
  var ancestor = element.parentElement
  for (var i = compounds.length - 2; i >= 0; --i) {
    while (ancestor && !matchesCompound(ancestor, compounds[i])) {
      ancestor = ancestor.parentElement
    }
    if (!ancestor) {
      return false
    }
    ancestor = ancestor.parentElement
  }
  return true
}

class Text extends Node {
  constructor (document, data) {
    super(document)
    this.data = data
  }

  get nodeType () {
    return Node.TEXT_NODE
  }

  get nodeName () {
    return '#text'
  }

  get nodeValue () {
    return this.data
  }

  set nodeValue (data) {
    this.data = String(data)
  }

  get textContent () {
    return this.data
  }

  set textContent (data) {
    this.data = String(data)
  }

  _cloneShallow () {
    return new Text(this.ownerDocument, this.data)
  }
}

class Comment extends Node {
  constructor (document, data) {
    super(document)
    this.data = data
  }

  get nodeType () {
    return Node.COMMENT_NODE
  }

  get nodeName () {
    return '#comment'
  }

  _cloneShallow () {
    return new Comment(this.ownerDocument, this.data)
  }
}

class DocumentFragment extends Node {
  get nodeType () {
    return Node.DOCUMENT_FRAGMENT_NODE
  }

  get nodeName () {
    return '#document-fragment'
  }

  _cloneShallow () {
    return new DocumentFragment(this.ownerDocument)
  }
}

class ClassList {
  constructor (element) {
    this._element = element
  }

  _list () {
    return (this._element.getAttribute('class') || '').split(/\s+/).filter(Boolean)
  }

  get length () {
    return this._list().length
  }

  contains (name) {
    return this._list().indexOf(name) >= 0
  }

  add () {
    var list = this._list()
    Array.prototype.forEach.call(arguments, function (name) {
      if (list.indexOf(name) < 0) {
        list.push(name)
      }
    })
    this._element.setAttribute('class', list.join(' '))
  }

  remove () {
    var names = Array.prototype.slice.call(arguments)
    this._element.setAttribute('class', this._list().filter(function (name) {
      return names.indexOf(name) < 0
    }).join(' '))
  }

  toggle (name, force) {
    var has = this.contains(name)
    var add = force === undefined ? !has : !!force
    if (add && !has) {
      this.add(name)
    } else if (!add && has) {
      this.remove(name)
    }
    return add
  }

  toString () {
    return this._element.getAttribute('class') || ''
  }
}

function createStyle () {
  var style = {}
  Object.defineProperties(style, {
    setProperty: {
      value: function (name, value) {
        this[name] = value
      }
    },
    getPropertyValue: {
      value: function (name) {
        return this[name] || ''
      }
    },
    removeProperty: {
      value: function (name) {
        var value = this[name] || ''
        delete this[name]
        return value
      }
    }
  })
  return style
}

class Element extends Node {
  constructor (document, localName) {
    super(document)
    this.localName = localName
    this._attributes = new Map()
    this.style = createStyle()
    this.classList = new ClassList(this)
    this.dataset = {}
  }

  get nodeType () {
    return Node.ELEMENT_NODE
  }

  get tagName () {
    return this.localName.toUpperCase()
  }

  get nodeName () {
    return this.tagName
  }

  get namespaceURI () {
    return HTML_NAMESPACE
  }

  get id () {
    return this.getAttribute('id') || ''
  }

  set id (id) {
    this.setAttribute('id', id)
  }

  get className () {
    return this.getAttribute('class') || ''
  }

  set className (name) {
    this.setAttribute('class', name)
  }

  get title () {
    return this.getAttribute('title') || ''
  }

  set title (title) {
    this.setAttribute('title', title)
  }

  get attributes () {
    var list = []
    this._attributes.forEach(function (value, name) {
      list.push({ name: name, value: value })
    })
    return list
  }

  getAttribute (name) {
    name = String(name).toLowerCase()
    return this._attributes.has(name) ? this._attributes.get(name) : null
  }

  setAttribute (name, value) {
    name = String(name).toLowerCase()
    this._attributes.set(name, String(value))
    if (name === 'id' && this.isConnected) {
      this.ownerDocument._idInserted(String(value))
    }
    this._attributeChanged(name)
  }

  _inserted () {
    if (this._attributes.has('id')) {
      this.ownerDocument._idInserted(this._attributes.get('id'))
    }
    super._inserted()
  }

  removeAttribute (name) {
    name = String(name).toLowerCase()
    this._attributes.delete(name)
    this._attributeChanged(name)
  }

  hasAttribute (name) {
    return this._attributes.has(String(name).toLowerCase())
  }

  toggleAttribute (name, force) {
    var add = force === undefined ? !this.hasAttribute(name) : !!force
    if (add) {
      this.setAttribute(name, '')
    } else {
      this.removeAttribute(name)
    }
    return add
  }

  _attributeChanged () {}

  get children () {
    return this.childNodes.filter(function (node) {
      return node instanceof Element
    })
  }

  get childElementCount () {
    return this.children.length
  }

  get firstElementChild () {
    return this.children[0] || null
  }

  get lastElementChild () {
    var children = this.children
    return children[children.length - 1] || null
  }

  get innerHTML () {
    return this.childNodes.map(serialize).join('')
  }

  // Scripts added through innerHTML don't run, as in a browser.
  set innerHTML (html) {
    this.textContent = ''
    var document = this.ownerDocument
    var tree = parseHTML(String(html))
    tree.children.forEach(function (child) {
      this.appendChild(document._createNode(child, true))
    }, this)
  }

  get outerHTML () {
    return serialize(this)
  }

  get innerText () {
    return this.textContent
  }

  set innerText (text) {
    this.textContent = text
  }

  matches (selectors) {
    var element = this
    return parseSelectors(selectors).some(function (selector) {
      return matchesSelector(element, selector)
    })
  }

  closest (selectors) {
    for (var element = this; element; element = element.parentElement) {
      if (element.matches(selectors)) {
        return element
      }
    }
    return null
  }

  get clientWidth () {
    return this._layoutWidth()
  }

  get clientHeight () {
    return this._layoutHeight()
  }

  get offsetWidth () {
    return this._layoutWidth()
  }

  get offsetHeight () {
    return this._layoutHeight()
  }

  get offsetLeft () {
    return 0
  }

  get offsetTop () {
    return 0
  }

  _layoutWidth () {
    return 0
  }

  _layoutHeight () {
    return 0
  }

  getBoundingClientRect () {
    var width = this._layoutWidth()
    var height = this._layoutHeight()
    return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width: width, height: height }
  }

  getClientRects () {
    return [this.getBoundingClientRect()]
  }

  focus () {}
  blur () {}
  scrollIntoView () {}

  click () {
    fireEvent(this, 'click', { bubbles: true })
  }

  _cloneShallow () {
    var copy = this.ownerDocument.createElement(this.localName)
    this._attributes.forEach(function (value, name) {
      copy.setAttribute(name, value)
    })
    return copy
  }
}

var VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])

function escapeText (text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function serialize (node) {
  if (node instanceof Text) {
    var parent = node.parentNode
    return parent && (parent.localName === 'script' || parent.localName === 'style') ? node.data : escapeText(node.data)
  }
  if (node instanceof Comment) {
    return '<!--' + node.data + '-->'
  }
  if (!(node instanceof Element)) {
    return node.childNodes.map(serialize).join('')
  }
  var attributes = ''
  node._attributes.forEach(function (value, name) {
    attributes += ' ' + name + '="' + value.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"'
  })
  var open = '<' + node.localName + attributes + '>'
  if (VOID_ELEMENTS.has(node.localName)) {
    return open
  }
  return open + node.childNodes.map(serialize).join('') + '</' + node.localName + '>'
}

class HTMLElement extends Element {}

// Keeps a numeric attribute that a canvas or image reflects as a property, such as width.
function reflectNumber (element, name, fallback) {
  var value = parseInt(element.getAttribute(name), 10)
  return value >= 0 ? value : fallback
}

class HTMLScriptElement extends HTMLElement {
  constructor (document, localName) {
    super(document, localName)
    // Scripts from the page and from innerHTML are marked started, so inserting them doesn't run them.
    this._started = false
  }

  get src () {
    var src = this.getAttribute('src')
    return src === null ? '' : this.ownerDocument._resolveURL(src)
  }

  set src (src) {
    this.setAttribute('src', src)
  }

  get type () {
    return this.getAttribute('type') || ''
  }

  set type (type) {
    this.setAttribute('type', type)
  }

  get text () {
    return this.textContent
  }

  set text (text) {
    this.textContent = text
  }

  get async () {
    return this.hasAttribute('async')
  }

  set async (value) {
    this.toggleAttribute('async', !!value)
  }

  get defer () {
    return this.hasAttribute('defer')
  }

  set defer (value) {
    this.toggleAttribute('defer', !!value)
  }

  _inserted () {
    super._inserted()
    if (this._started) {
      return
    }
    this._started = true
    this.ownerDocument._scriptInserted(this)
  }
}

class HTMLCanvasElement extends HTMLElement {
  constructor (document, localName) {
    super(document, localName)
    // The page's runner sets these when getContext makes a context.
    this._contextKind = null
    this._context = null
    this._onResize = null
    this._imageSource = null
  }

  // What a 2D context draws this canvas as: its context's pixels, or transparent black without one.
  [canvas2d.IMAGE_SOURCE] () {
    return this._imageSource ? this._imageSource() : canvas2d.blankCanvas(this.width, this.height)
  }

  get width () {
    return reflectNumber(this, 'width', 300)
  }

  set width (width) {
    this.setAttribute('width', canvas2d.canvasDimension(width, 300))
  }

  get height () {
    return reflectNumber(this, 'height', 150)
  }

  set height (height) {
    this.setAttribute('height', canvas2d.canvasDimension(height, 150))
  }

  _layoutWidth () {
    return parseFloat(this.style.width) || this.width
  }

  _layoutHeight () {
    return parseFloat(this.style.height) || this.height
  }

  // Setting width or height resizes the drawing buffer, as in a browser.
  _attributeChanged (name) {
    if ((name === 'width' || name === 'height') && this._onResize) {
      this._onResize(this.width, this.height)
    }
  }

  getContext (type, attributes) {
    return this.ownerDocument._getCanvasContext(this, String(type), attributes)
  }

  // Encodes what a 2D context would draw this canvas as: its 2D pixels, its WebGL drawing buffer, or transparent black.
  toDataURL (type, quality) {
    if (!this.width || !this.height) {
      return 'data:,'
    }
    return canvas2d.toDataURL(this[canvas2d.IMAGE_SOURCE](), type, quality)
  }

  toBlob (callback) {
    setTimeout(function () {
      callback(null)
    }, 0)
  }

  captureStream () {
    throw domException('captureStream is not supported.', 'NotSupportedError')
  }

  transferControlToOffscreen () {
    throw domException('transferControlToOffscreen is not supported.', 'NotSupportedError')
  }
}

class HTMLImageElement extends HTMLElement {
  constructor (document, localName) {
    super(document, localName)
    this.complete = true
    this.naturalWidth = 0
    this.naturalHeight = 0
    this.crossOrigin = null
  }

  get width () {
    return reflectNumber(this, 'width', this.naturalWidth)
  }

  set width (width) {
    this.setAttribute('width', width)
  }

  get height () {
    return reflectNumber(this, 'height', this.naturalHeight)
  }

  set height (height) {
    this.setAttribute('height', height)
  }

  get src () {
    var src = this.getAttribute('src')
    return src === null ? '' : this.ownerDocument._resolveURL(src)
  }

  set src (src) {
    this.setAttribute('src', src)
  }

  _attributeChanged (name) {
    if (name === 'src') {
      this.complete = false
      this.ownerDocument._loadImage(this)
    }
  }

  // Images aren't decoded, so as in a browser, a 2D context draws nothing while one loads and throws once it's broken.
  [canvas2d.IMAGE_SOURCE] () {
    if (this.complete) {
      throw canvas2d.brokenImageError()
    }
    return null
  }

  decode () {
    var image = this
    return new Promise(function (resolve, reject) {
      if (image.complete) {
        return image.naturalWidth ? resolve() : reject(domException('The source image cannot be decoded.', 'EncodingError'))
      }
      image.addEventListener('load', function () { resolve() }, { once: true })
      image.addEventListener('error', function () { reject(domException('The source image cannot be decoded.', 'EncodingError')) }, { once: true })
    })
  }
}

class HTMLMediaElement extends HTMLElement {
  constructor (document, localName) {
    super(document, localName)
    this.error = { code: 4, message: 'Media is not supported.' }
    this.readyState = 0
    this.videoWidth = 0
    this.videoHeight = 0
  }

  get src () {
    var src = this.getAttribute('src')
    return src === null ? '' : this.ownerDocument._resolveURL(src)
  }

  set src (src) {
    this.setAttribute('src', src)
  }

  canPlayType () {
    return ''
  }

  // Media can't play, so there's never a frame to draw.
  [canvas2d.IMAGE_SOURCE] () {
    return null
  }

  load () {}

  pause () {}

  play () {
    return Promise.reject(domException('Media is not supported.', 'NotSupportedError'))
  }
}

class HTMLVideoElement extends HTMLMediaElement {}

var ELEMENT_CLASSES = {
  canvas: HTMLCanvasElement,
  script: HTMLScriptElement,
  img: HTMLImageElement,
  video: HTMLVideoElement,
  audio: HTMLMediaElement
}

class Document extends Node {
  // hooks has resolveURL, getCanvasContext, loadImage, runScript, and reportError, which the page's runner provides.
  constructor (url, hooks) {
    super(null)
    this.ownerDocument = null
    this.URL = url
    this.readyState = 'loading'
    this.currentScript = null
    this.visibilityState = 'visible'
    this.hidden = false
    this._hooks = hooks
    this.documentElement = this.createElement('html')
    this.head = this.createElement('head')
    this.body = this.createElement('body')
    this.appendChild(this.documentElement)
    this.documentElement.appendChild(this.head)
    this.documentElement.appendChild(this.body)
  }

  get nodeType () {
    return Node.DOCUMENT_NODE
  }

  get nodeName () {
    return '#document'
  }

  get documentURI () {
    return this.URL
  }

  get baseURI () {
    return this.URL
  }

  get location () {
    return this._hooks.location
  }

  get defaultView () {
    return this._hooks.window
  }

  get title () {
    var title = this.getElementsByTagName('title')[0]
    return title ? title.textContent.trim().replace(/\s+/g, ' ') : ''
  }

  set title (text) {
    var title = this.getElementsByTagName('title')[0]
    if (!title) {
      title = this.head.appendChild(this.createElement('title'))
    }
    title.textContent = text
  }

  get scripts () {
    return this.getElementsByTagName('script')
  }

  get images () {
    return this.getElementsByTagName('img')
  }

  get activeElement () {
    return this.body
  }

  hasFocus () {
    return true
  }

  getElementById (id) {
    var found = null
    id = String(id)
    this._forEachElement(function (element) {
      if (element.getAttribute('id') === id) {
        found = element
        return false
      }
    })
    return found
  }

  createElement (name) {
    var localName = String(name).toLowerCase()
    var ElementClass = ELEMENT_CLASSES[localName] || HTMLElement
    var element = new ElementClass(this, localName)
    return element
  }

  createElementNS (namespace, name) {
    return this.createElement(name)
  }

  createTextNode (data) {
    return new Text(this, String(data))
  }

  createComment (data) {
    return new Comment(this, String(data))
  }

  createDocumentFragment () {
    return new DocumentFragment(this)
  }

  createEvent () {
    var event = new Event('')
    event.initEvent = function (type, bubbles, cancelable) {
      Object.defineProperty(this, 'type', { value: type })
    }
    return event
  }

  _cloneShallow () {
    throw domException('Documents cannot be cloned.', 'NotSupportedError')
  }

  // Makes a node from a parsed one. Scripts it makes are marked started, so they don't run when inserted.
  _createNode (parsed, started) {
    if (parsed.type === 'text') {
      return this.createTextNode(parsed.text)
    }
    var element = this.createElement(parsed.name)
    if (element instanceof HTMLScriptElement) {
      element._started = started
    }
    parsed.attrs.forEach(function (attr) {
      element._attributes.set(attr[0], attr[1])
    })
    parsed.children.forEach(function (child) {
      element.appendChild(this._createNode(child, started))
    }, this)
    if (element instanceof HTMLImageElement && element.hasAttribute('src')) {
      element._attributeChanged('src')
    }
    return element
  }

  // As a browser's src does, this gives the attribute as written when it isn't a valid URL, so loading it fails and fires error instead of throwing.
  _resolveURL (url) {
    try {
      return new URL(url, this.URL).href
    } catch (error) {
      return url
    }
  }

  _getCanvasContext (canvas, type, attributes) {
    return this._hooks.getCanvasContext(canvas, type, attributes)
  }

  _loadImage (image) {
    this._hooks.loadImage(image)
  }

  _scriptInserted (script) {
    this._hooks.runScript(script)
  }

  _idInserted (id) {
    this._hooks.idInserted(id)
  }

  _reportError (error) {
    this._hooks.reportError(error)
  }
}

module.exports = {
  fireEvent: fireEvent,
  Node: Node,
  Text: Text,
  Comment: Comment,
  DocumentFragment: DocumentFragment,
  Element: Element,
  HTMLElement: HTMLElement,
  HTMLScriptElement: HTMLScriptElement,
  HTMLCanvasElement: HTMLCanvasElement,
  HTMLImageElement: HTMLImageElement,
  HTMLMediaElement: HTMLMediaElement,
  HTMLVideoElement: HTMLVideoElement,
  Document: Document
}
