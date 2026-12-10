module.exports = createCanvas

var canvas2d = require('../canvas-2d')

// A canvas gets the first kind of context asked for, a WebGL context from the environment or a 2D context drawn by @napi-rs/canvas, and null for any other kind.
function CanvasShim (environment, width, height, id) {
  this.environment = environment
  this._width = width
  this._height = height
  this.id = id
  this._gl = null
  this._2d = null
}

var proto = CanvasShim.prototype

// Encodes what a 2D context would draw this canvas as, as a browser does.
proto.toDataURL = function (type, quality) {
  if (!this.width || !this.height) {
    return 'data:,'
  }
  return canvas2d.toDataURL(this[canvas2d.IMAGE_SOURCE](), type, quality)
}

proto.addEventListener = function () {}

proto.getContext = function (type, options) {
  if (type === 'webgl' || type === 'experimental-webgl') {
    if (this._2d) {
      return null
    }
    if (!this._gl) {
      var gl = this.environment.createContext(
        Math.max(1, this._width),
        Math.max(1, this._height),
        options)
      if (!gl) {
        return null
      }
      if (!Object.hasOwn(gl, 'canvas')) {
        gl.canvas = this
      }
      this._gl = gl
    }
    return this._gl
  }
  if (type === '2d') {
    if (this._gl) {
      return null
    }
    if (!this._2d) {
      this._2d = canvas2d.createContext(this, this._width, this._height, options)
    }
    return this._2d.context
  }
  return null
}

// What a 2D context draws this canvas as: its 2D pixels, its WebGL drawing buffer, or transparent black without a context.
proto[canvas2d.IMAGE_SOURCE] = function () {
  if (this._2d) {
    return this._2d.canvas
  }
  if (this._gl) {
    return canvas2d.fromPixels(canvas2d.readDrawingBuffer(this._gl))
  }
  return canvas2d.blankCanvas(this._width, this._height)
}

// Setting a canvas's width or height resizes its WebGL drawing buffer or clears its 2D context, as in a browser.
// A WebGL context without resize, such as a browser's, has a canvas of its own, which resizes its drawing buffer.
function resize (canvas) {
  if (canvas._2d) {
    canvas._2d.resize(canvas._width, canvas._height)
  }
}

Object.defineProperties(proto, {
  width: {
    get: function () {
      return ((this._gl && this._gl.drawingBufferWidth) || this._width) | 0
    },
    set: function (w) {
      w = canvas2d.canvasDimension(w, 300)
      if (this._gl) {
        if (this._gl.resize) {
          this._gl.resize(Math.max(1, w), this._gl.drawingBufferHeight)
        } else if (this._gl.canvas && this._gl.canvas !== this) {
          this._gl.canvas.width = w
        }
      } else {
        this._width = w
        resize(this)
      }
    }
  },
  height: {
    get: function () {
      return ((this._gl && this._gl.drawingBufferHeight) || this._height) | 0
    },
    set: function (h) {
      h = canvas2d.canvasDimension(h, 150)
      if (this._gl) {
        if (this._gl.resize) {
          this._gl.resize(this._gl.drawingBufferWidth, Math.max(1, h))
        } else if (this._gl.canvas && this._gl.canvas !== this) {
          this._gl.canvas.height = h
        }
      } else {
        this._height = h
        resize(this)
      }
    }
  }
})

// A page's width and height attributes are strings, and a missing or invalid one gives the default, as in a browser.
function dimension (value, fallback) {
  var number = parseInt(value, 10)
  return number >= 0 ? number : fallback
}

function createCanvas (environment, options) {
  options = options || {}
  return new CanvasShim(
    environment,
    dimension(options.width, 300),
    dimension(options.height, 150),
    options.id || '')
}
