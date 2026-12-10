'use strict'

/* global ImageData */

// What a browser bundle uses in place of @napi-rs/canvas, which is native Node code: package.json's browser field maps one to the other.
// lib/canvas-2d.js only needs createCanvas and ImageData from it, so in a browser the page's 2D contexts are the browser's own, drawn into canvas elements that aren't in the document.

function createCanvas (width, height) {
  var canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

// The page's canvas elements are gl-conformance's own objects, which the browser's WebGL doesn't take, so texImage2D and texSubImage2D upload one as what it draws as: the browser canvas behind its 2D context, or its drawing buffer's pixels.
// The source is the last argument in each of their forms.
// canvas-2d.js requires this module, so it's required when an upload needs it.
if (typeof WebGLRenderingContext === 'function') {
  ['texImage2D', 'texSubImage2D'].forEach(function (name) {
    var upload = WebGLRenderingContext.prototype[name]
    WebGLRenderingContext.prototype[name] = function () {
      var args = Array.prototype.slice.call(arguments)
      var source = args[args.length - 1]
      var IMAGE_SOURCE = require('./canvas-2d').IMAGE_SOURCE
      if (source !== null && typeof source === 'object' && typeof source[IMAGE_SOURCE] === 'function') {
        args[args.length - 1] = source[IMAGE_SOURCE]()
      }
      return upload.apply(this, args)
    }
  })
}

module.exports = {
  createCanvas: createCanvas,
  ImageData: ImageData
}
