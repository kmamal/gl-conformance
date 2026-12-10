var path = require("path").posix
var canvas = null

// Links a context to the page's canvas element, and returns the context's canvas.
// The element becomes the context's canvas unless the context has one of its own, or has a canvas with only a getter, as a browser's context does. Either way the element gets the context, so its getContext gives that context.
var linkCanvas = (ctx, element) => {
  var settable = !Object.hasOwn(ctx, 'canvas')
  for (var object = Object.getPrototypeOf(ctx); settable && object; object = Object.getPrototypeOf(object)) {
    var descriptor = Object.getOwnPropertyDescriptor(object, 'canvas')
    if (descriptor) {
      settable = !descriptor.get || !!descriptor.set
      break
    }
  }
  if (settable) {
    ctx.canvas = element
  }
  ctx.canvas._gl = ctx
  element._gl = ctx
  return ctx.canvas
}

var getUrlOptions = function() {
  return {}
};

var readFile = function(file) {
  var buf = Buffer.from(ENVIRONMENT.RESOURCES[path.join('resources', file)], 'base64')
  var text = buf.toString()
  return text.replace(/\r/g, "");
};

var getBasePath = function() {
  return ''
};

var create3DContext = function(opt_canvas, opt_attributes, opt_version) {
  var width = 300
  var height = 150
  if (!opt_version) {
    opt_version = parseInt(getUrlOptions().webglVersion, 10) || 1;
  }
  // TODO: WebGL 2 support
  // As in Khronos's create3DContext, a context the environment can't create fails the test, which gets null.
  if(opt_canvas) {
    if(typeof opt_canvas === 'string') {
      var canvasList = ENVIRONMENT.canvasList
      for(var i=0; i<canvasList.length; ++i) {
        if(canvasList[i].id === opt_canvas) {
          width  = canvasList[i].width  || 300
          height = canvasList[i].height || 150
          var ctx = ENVIRONMENT.createContext(width, height, opt_attributes)
          if (!ctx) {
            testFailed("Unable to fetch WebGL rendering context for Canvas");
            return null
          }
          canvas = linkCanvas(ctx, canvasList[i])
          return ctx
        }
      }
    } else {
      width  = opt_canvas.width  || 300
      height = opt_canvas.height || 150
      var ctx = ENVIRONMENT.createContext(width, height, opt_attributes)
      if (!ctx) {
        testFailed("Unable to fetch WebGL rendering context for Canvas");
        return null
      }
      canvas = linkCanvas(ctx, opt_canvas)
      return ctx
    }
  }
  var ctx        = ENVIRONMENT.createContext(width, height, opt_attributes)
  if (!ctx) {
    testFailed("Unable to fetch WebGL rendering context for Canvas");
    return null
  }
  canvas     = document.createElement("canvas")
  linkCanvas(ctx, canvas)
  return ctx
}

var setZeroTimeout = function(fn) {
  setTimeout(fn, 0)
};

var insertImage = function(element, caption, img) {
};

var addShaderSource = function(element, label, source, opt_url) {
};

var glTypeToTypedArrayType = function(gl, type) {
  switch (type) {
      case gl.BYTE:
          return Int8Array;
      case gl.UNSIGNED_BYTE:
          return Uint8Array;
      case gl.SHORT:
          return Int16Array;
      case gl.UNSIGNED_SHORT:
      case gl.UNSIGNED_SHORT_5_6_5:
      case gl.UNSIGNED_SHORT_4_4_4_4:
      case gl.UNSIGNED_SHORT_5_5_5_1:
          return Uint16Array;
      case gl.INT:
          return Int32Array;
      case gl.UNSIGNED_INT:
          return Uint32Array;
      default:
          throw 'unknown gl type ' + glEnumToString(gl, type);
  }
};

var loadTextFileAsync = function(url, callback) {
  setTimeout(function() {
    var file = ENVIRONMENT.RESOURCES[path.join(ENVIRONMENT.BASEPATH, url)]
    if(file) {
      var buf = Buffer.from(file, 'base64')
      callback(true, buf.toString())
    } else {
      throw new Error('error loading file: ' + url)
    }
  }, 1)
};

var requestAnimFrame = function(callback, element) {
  if (!_requestAnimFrame) {
    _requestAnimFrame = function() {
      return function(callback, element) {
           return setTimeout(callback, 1000 / 70);
        };
    }();
  }

  return _requestAnimFrame(callback, element);
};
