'use strict'

// The 2D context that both manifests give a canvas element: @napi-rs/canvas draws it with Skia, as a browser draws one.
// The context's canvas is the page's element, not @napi-rs/canvas's own canvas, so a page that resizes ctx.canvas resizes the element, and headless-gl reads the element through getContext('2d').getImageData, as it reads a browser's canvas.

var napi = require('@napi-rs/canvas')

// A page's canvas, image, or video implements this method, which says what drawImage and createPattern draw it as: a @napi-rs/canvas canvas or image, or null to draw nothing, as a browser does with a video that has no frame yet.
var IMAGE_SOURCE = Symbol('gl-conformance image source')

var nativeProto = Object.getPrototypeOf(napi.createCanvas(1, 1).getContext('2d'))
var elements = new WeakMap()

// The page's CanvasRenderingContext2D, so that its contexts are instances of it. Its prototype inherits @napi-rs/canvas's methods, which work on any of its contexts whatever their prototype.
function CanvasRenderingContext2D () {
  throw new TypeError('Illegal constructor')
}

CanvasRenderingContext2D.prototype = Object.create(nativeProto, {
  constructor: { value: CanvasRenderingContext2D, writable: true, configurable: true },
  canvas: {
    configurable: true,
    enumerable: true,
    get: function () {
      return elements.get(this)
    }
  },
  drawImage: {
    configurable: true,
    enumerable: true,
    writable: true,
    value: function drawImage (image) {
      var source = nativeSource(image)
      if (source === null) {
        return
      }
      var args = Array.prototype.slice.call(arguments)
      args[0] = source
      return nativeProto.drawImage.apply(this, args)
    }
  },
  createPattern: {
    configurable: true,
    enumerable: true,
    writable: true,
    value: function createPattern (image, repetition) {
      var source = nativeSource(image)
      // A browser gives no pattern for an image that hasn't loaded yet.
      if (source === null) {
        return null
      }
      return nativeProto.createPattern.call(this, source, repetition)
    }
  }
})

// Anything that isn't a page's element goes to @napi-rs/canvas as it is, which draws its own canvases and images and throws a TypeError for anything else.
function nativeSource (image) {
  if (image !== null && typeof image === 'object' && typeof image[IMAGE_SOURCE] === 'function') {
    return image[IMAGE_SOURCE]()
  }
  return image
}

// Makes a 2D context for a page's canvas element, of its width and height.
// It returns the context, the @napi-rs/canvas canvas it draws into, which the element's IMAGE_SOURCE gives, and resize(width, height), which the element calls when its width or height changes, clearing it as in a browser.
function createContext (element, width, height, attributes) {
  var canvas = napi.createCanvas(width, height)
  var context = canvas.getContext('2d', attributes)
  Object.setPrototypeOf(context, CanvasRenderingContext2D.prototype)
  elements.set(context, element)
  return {
    context: context,
    canvas: canvas,
    resize: function (newWidth, newHeight) {
      canvas.width = newWidth
      canvas.height = newHeight
    }
  }
}

// A @napi-rs/canvas canvas with ImageData-like pixels, as RGBA without premultiplied alpha, top row first.
function fromPixels (pixels) {
  var canvas = napi.createCanvas(pixels.width, pixels.height)
  if (pixels.width && pixels.height) {
    var data = new Uint8ClampedArray(pixels.data.buffer, pixels.data.byteOffset, pixels.data.byteLength)
    canvas.getContext('2d').putImageData(new napi.ImageData(data, pixels.width, pixels.height), 0, 0)
  }
  return canvas
}

// A transparent black canvas, which is what a canvas without a context draws as.
function blankCanvas (width, height) {
  return napi.createCanvas(width, height)
}

function brokenImageError () {
  return new DOMException("Failed to execute 'drawImage' on 'CanvasRenderingContext2D': The HTMLImageElement provided is in the 'broken' state.", 'InvalidStateError')
}

// Reads a WebGL context's drawing buffer as ImageData-like pixels, as a browser draws a WebGL canvas into a 2D one, leaving the context's state as it was.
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

module.exports = {
  IMAGE_SOURCE: IMAGE_SOURCE,
  ImageData: napi.ImageData,
  CanvasRenderingContext2D: CanvasRenderingContext2D,
  createContext: createContext,
  fromPixels: fromPixels,
  blankCanvas: blankCanvas,
  readDrawingBuffer: readDrawingBuffer,
  brokenImageError: brokenImageError
}
