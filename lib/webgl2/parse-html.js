'use strict'

module.exports = parseHTML

// A small HTML parser for the Khronos test pages and for innerHTML.
// It returns a tree of { type: 'element', name, attrs, children, line, textLine, textColumn } and { type: 'text', text } nodes, dropping comments and doctypes.
// It doesn't apply HTML's insertion rules: an end tag closes the nearest open element with its name, and other end tags are ignored.

// The text of these elements ends only at their own end tag.
var RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noembed', 'noframes'])
// Of those, these don't decode character references.
var NO_REFERENCES = new Set(['script', 'style', 'xmp', 'noembed', 'noframes'])
var VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'])

var NAMED_REFERENCES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', times: '×' }

var TAG_NAME = /[^\s/>]+/y
var ATTRIBUTE = /[\s/]*([^\s"'>/=][^\s"'>/=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y
// The lazy [\s/]*? leaves a / just before the > to the group, so only /> marks a tag as self-closing, as in HTML, where a / elsewhere is ignored.
var TAG_END = /[\s/]*?(\/?)>/y
// SVG and MathML elements, which are those named svg or math and the elements inside them.
// As in a browser, /> closes one of them, but not an HTML element, so <div/> stays open.
var FOREIGN_ROOTS = new Set(['svg', 'math'])

function decodeReferences (text) {
  if (text.indexOf('&') < 0) {
    return text
  }
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, function (match, ref) {
    if (ref[0] === '#') {
      var code = ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10)
      return String.fromCodePoint(code)
    }
    return Object.hasOwn(NAMED_REFERENCES, ref) ? NAMED_REFERENCES[ref] : match
  })
}

function parseHTML (html) {
  var root = { type: 'fragment', children: [] }
  var stack = [root]
  var foreign = new WeakSet()
  var pos = 0
  var length = html.length

  // Line numbers, counted from 1, for the stack traces of inline scripts.
  var lineStarts = [0]
  for (var i = 0; i < length; ++i) {
    if (html.charCodeAt(i) === 10) {
      lineStarts.push(i + 1)
    }
  }
  function lineOf (offset) {
    var lo = 0
    var hi = lineStarts.length - 1
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1
      if (lineStarts[mid] <= offset) {
        lo = mid
      } else {
        hi = mid - 1
      }
    }
    return lo + 1
  }

  function current () {
    return stack[stack.length - 1]
  }

  function addText (text) {
    if (!text) {
      return
    }
    var children = current().children
    var last = children[children.length - 1]
    if (last && last.type === 'text') {
      last.text += decodeReferences(text)
    } else {
      children.push({ type: 'text', text: decodeReferences(text) })
    }
  }

  while (pos < length) {
    var lt = html.indexOf('<', pos)
    if (lt < 0) {
      addText(html.slice(pos))
      break
    }
    addText(html.slice(pos, lt))
    pos = lt

    if (html.startsWith('<!--', pos)) {
      var commentEnd = html.indexOf('-->', pos + 4)
      pos = commentEnd < 0 ? length : commentEnd + 3
      continue
    }

    var next = html[pos + 1]
    if (next === '!' || next === '?') {
      var declarationEnd = html.indexOf('>', pos)
      pos = declarationEnd < 0 ? length : declarationEnd + 1
      continue
    }

    if (next === '/') {
      TAG_NAME.lastIndex = pos + 2
      var endMatch = TAG_NAME.exec(html)
      var closeEnd = html.indexOf('>', pos)
      pos = closeEnd < 0 ? length : closeEnd + 1
      if (endMatch) {
        var endName = endMatch[0].toLowerCase()
        for (var s = stack.length - 1; s > 0; --s) {
          if (stack[s].name === endName) {
            stack.length = s
            break
          }
        }
      }
      continue
    }

    if (!/[a-zA-Z]/.test(next || '')) {
      addText('<')
      pos += 1
      continue
    }

    TAG_NAME.lastIndex = pos + 1
    var name = TAG_NAME.exec(html)[0].toLowerCase()
    var element = { type: 'element', name: name, attrs: [], children: [], line: lineOf(pos) }
    pos = TAG_NAME.lastIndex
    var selfClosing = false
    for (;;) {
      TAG_END.lastIndex = pos
      var end = TAG_END.exec(html)
      if (end) {
        selfClosing = end[1] === '/'
        pos = TAG_END.lastIndex
        break
      }
      ATTRIBUTE.lastIndex = pos
      var attribute = ATTRIBUTE.exec(html)
      if (!attribute) {
        // A tag that never ends takes the rest of the page.
        pos = length
        break
      }
      var value = attribute[2] !== undefined ? attribute[2] : attribute[3] !== undefined ? attribute[3] : attribute[4] !== undefined ? attribute[4] : ''
      var attrName = attribute[1].toLowerCase()
      if (!element.attrs.some(function (attr) { return attr[0] === attrName })) {
        element.attrs.push([attrName, decodeReferences(value)])
      }
      pos = ATTRIBUTE.lastIndex
    }
    var isForeign = FOREIGN_ROOTS.has(name) || foreign.has(current())
    if (isForeign) {
      foreign.add(element)
    }
    current().children.push(element)

    if (isForeign && selfClosing) {
      // It has no children, so it isn't left open.
    } else if (RAW_TEXT.has(name)) {
      var closing = new RegExp('</' + name + '[\\s/>]', 'ig')
      closing.lastIndex = pos
      var close = closing.exec(html)
      var textEnd = close ? close.index : length
      var text = html.slice(pos, textEnd)
      element.textLine = lineOf(pos)
      element.textColumn = pos - lineStarts[element.textLine - 1]
      if (text) {
        element.children.push({ type: 'text', text: NO_REFERENCES.has(name) ? text : decodeReferences(text) })
      }
      var rawEnd = close ? html.indexOf('>', close.index) : -1
      pos = rawEnd < 0 ? length : rawEnd + 1
    } else if (!VOID.has(name)) {
      stack.push(element)
    }
  }

  return root
}
