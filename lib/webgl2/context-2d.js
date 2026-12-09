'use strict'

// A 2D context that keeps a canvas's pixels in memory, for the tests that fill, read, or draw 2D canvases, and for uploads from them.
// It fills rects and copies pixels, with source-over or copy compositing; paths, text, and transforms draw nothing.

var Color = require('color')

module.exports = {
  CanvasRenderingContext2D: CanvasRenderingContext2D,
  ImageData: ImageData,
  readPixels: readPixels
}

function ImageData (dataOrWidth, widthOrHeight, height) {
  if (!(this instanceof ImageData)) {
    throw new TypeError("Failed to construct 'ImageData': Please use the 'new' operator.")
  }
  var data
  var width
  if (typeof dataOrWidth === 'object') {
    data = dataOrWidth
    width = widthOrHeight >>> 0
    if (!(data instanceof Uint8ClampedArray)) {
      throw new TypeError("Failed to construct 'ImageData': parameter 1 is not of type 'Uint8ClampedArray'.")
    }
    if (!width || data.length % (4 * width) !== 0) {
      throw new DOMException("Failed to construct 'ImageData': The input data length is not a multiple of (4 * width).", 'IndexSizeError')
    }
    height = height === undefined ? data.length / (4 * width) : height >>> 0
    if (data.length !== 4 * width * height) {
      throw new DOMException("Failed to construct 'ImageData': The input data length is not equal to (4 * width * height).", 'IndexSizeError')
    }
  } else {
    width = dataOrWidth >>> 0
    height = widthOrHeight >>> 0
    if (!width || !height) {
      throw new DOMException("Failed to construct 'ImageData': The source width and height must be non-zero.", 'IndexSizeError')
    }
    data = new Uint8ClampedArray(4 * width * height)
  }
  Object.defineProperties(this, {
    width: { value: width, enumerable: true },
    height: { value: height, enumerable: true },
    data: { value: data, enumerable: true },
    colorSpace: { value: 'srgb', enumerable: true }
  })
}

function parseColor (style) {
  try {
    var color = Color(String(style))
    return [color.red(), color.green(), color.blue(), Math.round(color.alpha() * 255)]
  } catch (error) {
    return null
  }
}

// Reads the pixels of a canvas, an image, or an ImageData-like object, top row first, as RGBA without premultiplied alpha.
function readPixels (source) {
  if (!source) {
    return null
  }
  if (source._context2d) {
    return { width: source._context2d._width, height: source._context2d._height, data: source._context2d._pixels }
  }
  if (source._pixels) {
    return source._pixels
  }
  var gl = source._webglContext
  if (gl) {
    return readDrawingBuffer(gl)
  }
  if (source.data && source.width >= 0 && source.height >= 0) {
    return { width: source.width, height: source.height, data: source.data }
  }
  return null
}

// Reads a WebGL context's drawing buffer, leaving its state as it was.
function readDrawingBuffer (gl) {
  var width = gl.drawingBufferWidth
  var height = gl.drawingBufferHeight
  var isWebGL2 = typeof gl.drawArraysInstanced === 'function'
  var readTarget = isWebGL2 ? gl.READ_FRAMEBUFFER : gl.FRAMEBUFFER
  var saved = {
    framebuffer: gl.getParameter(isWebGL2 ? gl.READ_FRAMEBUFFER_BINDING : gl.FRAMEBUFFER_BINDING),
    alignment: gl.getParameter(gl.PACK_ALIGNMENT)
  }
  if (isWebGL2) {
    saved.packBuffer = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING)
    saved.rowLength = gl.getParameter(gl.PACK_ROW_LENGTH)
    saved.skipPixels = gl.getParameter(gl.PACK_SKIP_PIXELS)
    saved.skipRows = gl.getParameter(gl.PACK_SKIP_ROWS)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    gl.pixelStorei(gl.PACK_ROW_LENGTH, 0)
    gl.pixelStorei(gl.PACK_SKIP_PIXELS, 0)
    gl.pixelStorei(gl.PACK_SKIP_ROWS, 0)
  }
  gl.bindFramebuffer(readTarget, null)
  gl.pixelStorei(gl.PACK_ALIGNMENT, 1)
  // GL keeps an error until getError reads it, so a read that succeeds leaves the test's errors as they were.
  var pixels = new Uint8Array(4 * width * height)
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  gl.bindFramebuffer(readTarget, saved.framebuffer)
  gl.pixelStorei(gl.PACK_ALIGNMENT, saved.alignment)
  if (isWebGL2) {
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, saved.packBuffer)
    gl.pixelStorei(gl.PACK_ROW_LENGTH, saved.rowLength)
    gl.pixelStorei(gl.PACK_SKIP_PIXELS, saved.skipPixels)
    gl.pixelStorei(gl.PACK_SKIP_ROWS, saved.skipRows)
  }

  // GL's rows start at the bottom; a canvas's start at the top.
  var data = new Uint8ClampedArray(pixels.length)
  var rowBytes = 4 * width
  for (var y = 0; y < height; ++y) {
    data.set(pixels.subarray((height - 1 - y) * rowBytes, (height - y) * rowBytes), y * rowBytes)
  }
  var attributes = gl.getContextAttributes() || {}
  if (attributes.premultipliedAlpha !== false) {
    for (var i = 0; i < data.length; i += 4) {
      var alpha = data[i + 3]
      if (alpha && alpha < 255) {
        data[i] = data[i] * 255 / alpha
        data[i + 1] = data[i + 1] * 255 / alpha
        data[i + 2] = data[i + 2] * 255 / alpha
      }
    }
  }
  return { width: width, height: height, data: data }
}

function CanvasRenderingContext2D (canvas) {
  this.canvas = canvas
  this._width = 0
  this._height = 0
  this._pixels = null
  this._resize(canvas.width, canvas.height)
  this._fill = [0, 0, 0, 255]
  this._fillStyle = '#000000'
  this.strokeStyle = '#000000'
  this.globalAlpha = 1
  this.globalCompositeOperation = 'source-over'
  this.imageSmoothingEnabled = true
  this.lineWidth = 1
  this.font = '10px sans-serif'
  this.textAlign = 'start'
  this.textBaseline = 'alphabetic'
  this._stack = []
}

var proto = CanvasRenderingContext2D.prototype

// Setting a canvas's width or height clears it, as in a browser.
proto._resize = function (width, height) {
  this._width = width
  this._height = height
  this._pixels = new Uint8ClampedArray(4 * width * height)
}

Object.defineProperty(proto, 'fillStyle', {
  get: function () {
    return this._fillStyle
  },
  set: function (style) {
    var color = parseColor(style)
    if (color) {
      this._fill = color
      this._fillStyle = style
    }
  }
})

proto.getContextAttributes = function () {
  return { alpha: true, colorSpace: 'srgb', desynchronized: false, willReadFrequently: false }
}

proto.save = function () {
  this._stack.push([this._fill, this._fillStyle, this.globalAlpha, this.globalCompositeOperation])
}

proto.restore = function () {
  var state = this._stack.pop()
  if (state) {
    this._fill = state[0]
    this._fillStyle = state[1]
    this.globalAlpha = state[2]
    this.globalCompositeOperation = state[3]
  }
}

// Draws one pixel with the current compositing, without premultiplied alpha.
proto._blend = function (offset, r, g, b, a) {
  var pixels = this._pixels
  a = a * this.globalAlpha
  if (this.globalCompositeOperation === 'copy') {
    pixels[offset] = r
    pixels[offset + 1] = g
    pixels[offset + 2] = b
    pixels[offset + 3] = a
    return
  }
  var sa = a / 255
  var da = pixels[offset + 3] / 255
  var oa = sa + da * (1 - sa)
  if (oa === 0) {
    pixels[offset] = pixels[offset + 1] = pixels[offset + 2] = pixels[offset + 3] = 0
    return
  }
  pixels[offset] = (r * sa + pixels[offset] * da * (1 - sa)) / oa
  pixels[offset + 1] = (g * sa + pixels[offset + 1] * da * (1 - sa)) / oa
  pixels[offset + 2] = (b * sa + pixels[offset + 2] * da * (1 - sa)) / oa
  pixels[offset + 3] = oa * 255
}

function clipRect (context, x, y, w, h) {
  var x0 = Math.max(0, Math.round(Math.min(x, x + w)))
  var y0 = Math.max(0, Math.round(Math.min(y, y + h)))
  var x1 = Math.min(context._width, Math.round(Math.max(x, x + w)))
  var y1 = Math.min(context._height, Math.round(Math.max(y, y + h)))
  return [x0, y0, x1, y1]
}

proto.fillRect = function (x, y, w, h) {
  var rect = clipRect(this, x, y, w, h)
  var fill = this._fill
  for (var row = rect[1]; row < rect[3]; ++row) {
    for (var col = rect[0]; col < rect[2]; ++col) {
      this._blend(4 * (row * this._width + col), fill[0], fill[1], fill[2], fill[3])
    }
  }
}

proto.clearRect = function (x, y, w, h) {
  var rect = clipRect(this, x, y, w, h)
  for (var row = rect[1]; row < rect[3]; ++row) {
    this._pixels.fill(0, 4 * (row * this._width + rect[0]), 4 * (row * this._width + rect[2]))
  }
}

proto.createImageData = function (widthOrImageData, height) {
  if (typeof widthOrImageData === 'object') {
    return new ImageData(widthOrImageData.width, widthOrImageData.height)
  }
  return new ImageData(Math.abs(widthOrImageData), Math.abs(height))
}

proto.getImageData = function (sx, sy, sw, sh) {
  sx = Math.round(sx)
  sy = Math.round(sy)
  var image = new ImageData(sw, sh)
  for (var row = 0; row < sh; ++row) {
    var y = sy + row
    if (y < 0 || y >= this._height) {
      continue
    }
    for (var col = 0; col < sw; ++col) {
      var x = sx + col
      if (x < 0 || x >= this._width) {
        continue
      }
      var from = 4 * (y * this._width + x)
      var to = 4 * (row * sw + col)
      image.data[to] = this._pixels[from]
      image.data[to + 1] = this._pixels[from + 1]
      image.data[to + 2] = this._pixels[from + 2]
      image.data[to + 3] = this._pixels[from + 3]
    }
  }
  return image
}

proto.putImageData = function (image, dx, dy, dirtyX, dirtyY, dirtyWidth, dirtyHeight) {
  dirtyX = dirtyX || 0
  dirtyY = dirtyY || 0
  dirtyWidth = dirtyWidth === undefined ? image.width : dirtyWidth
  dirtyHeight = dirtyHeight === undefined ? image.height : dirtyHeight
  for (var row = Math.max(0, dirtyY); row < Math.min(image.height, dirtyY + dirtyHeight); ++row) {
    var y = Math.round(dy) + row
    if (y < 0 || y >= this._height) {
      continue
    }
    for (var col = Math.max(0, dirtyX); col < Math.min(image.width, dirtyX + dirtyWidth); ++col) {
      var x = Math.round(dx) + col
      if (x < 0 || x >= this._width) {
        continue
      }
      var from = 4 * (row * image.width + col)
      var to = 4 * (y * this._width + x)
      this._pixels[to] = image.data[from]
      this._pixels[to + 1] = image.data[from + 1]
      this._pixels[to + 2] = image.data[from + 2]
      this._pixels[to + 3] = image.data[from + 3]
    }
  }
}

// Takes drawImage(image, dx, dy), drawImage(image, dx, dy, dw, dh), or drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh), and scales with the nearest pixel.
proto.drawImage = function (image) {
  var source = readPixels(image)
  // As in a browser, an image or video without pixels draws nothing while it loads, and a broken image throws.
  if (!source && image && image.localName === 'img') {
    if (image.complete) {
      throw new DOMException("Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The HTMLImageElement provided is in the 'broken' state.", 'InvalidStateError')
    }
    return
  }
  if (!source && image && image.localName === 'video') {
    return
  }
  if (!source) {
    throw new TypeError("Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The image argument isn't a source this 2D context can draw.")
  }
  var sx = 0
  var sy = 0
  var sw = source.width
  var sh = source.height
  var dx, dy, dw, dh
  if (arguments.length >= 9) {
    sx = arguments[1]
    sy = arguments[2]
    sw = arguments[3]
    sh = arguments[4]
    dx = arguments[5]
    dy = arguments[6]
    dw = arguments[7]
    dh = arguments[8]
  } else {
    dx = arguments[1]
    dy = arguments[2]
    dw = arguments.length >= 5 ? arguments[3] : sw
    dh = arguments.length >= 5 ? arguments[4] : sh
  }
  if (!dw || !dh || !sw || !sh) {
    return
  }
  var rect = clipRect(this, dx, dy, dw, dh)
  for (var y = rect[1]; y < rect[3]; ++y) {
    var srcY = Math.floor(sy + (y + 0.5 - dy) * sh / dh)
    if (srcY < 0 || srcY >= source.height) {
      continue
    }
    for (var x = rect[0]; x < rect[2]; ++x) {
      var srcX = Math.floor(sx + (x + 0.5 - dx) * sw / dw)
      if (srcX < 0 || srcX >= source.width) {
        continue
      }
      var from = 4 * (srcY * source.width + srcX)
      this._blend(4 * (y * this._width + x), source.data[from], source.data[from + 1], source.data[from + 2], source.data[from + 3])
    }
  }
}

;[
  'beginPath', 'closePath', 'moveTo', 'lineTo', 'rect', 'arc', 'arcTo', 'ellipse', 'bezierCurveTo', 'quadraticCurveTo',
  'fill', 'stroke', 'clip', 'strokeRect', 'fillText', 'strokeText',
  'translate', 'scale', 'rotate', 'transform', 'setTransform', 'resetTransform', 'setLineDash'
].forEach(function (name) {
  proto[name] = function () {}
})

proto.measureText = function (text) {
  return { width: String(text).length * 5 }
}

proto.createLinearGradient = proto.createRadialGradient = proto.createPattern = function () {
  return { addColorStop: function () {} }
}
