'use strict'

// The WebGL 2 cases that test a browser feature Node doesn't have, with a short reason for each, which index.json gives as the case's needsBrowser.
// A path that ends with / covers its folder. The build checks that each entry covers a case, so one the tree drops or renames doesn't linger.
// These cases still run when named, but in Node they skip themselves, time out waiting for an image or a video to load, or check something only a browser does.
// The reasons:
// - 'image element': images aren't decoded, so an <img> never loads.
// - 'SVG image', 'video', 'ImageBitmap', 'ImageDecoder', 'OffscreenCanvas', and 'worker': Node doesn't have them.
// - 'page reload': the page reloads itself in an iframe.
// - 'toDataURL': a canvas's toDataURL gives an empty image, and the test compares or decodes it.
// - 'compositing': nothing composites the drawing buffer onto a page, so a buffer without preserveDrawingBuffer is never cleared.

var TEXTURE_FOLDERS = {
  'image/': 'image element',
  'svg_image/': 'SVG image',
  'video/': 'video',
  'image_bitmap_from_blob/': 'ImageBitmap',
  'image_bitmap_from_canvas/': 'ImageBitmap',
  'image_bitmap_from_image/': 'ImageBitmap',
  'image_bitmap_from_image_bitmap/': 'ImageBitmap',
  'image_bitmap_from_image_data/': 'ImageBitmap',
  'image_bitmap_from_video/': 'ImageBitmap'
}

var NEEDS_BROWSER = {
  'conformance/offscreencanvas/': 'OffscreenCanvas',
  'conformance2/offscreencanvas/': 'OffscreenCanvas',

  'conformance/canvas/buffer-offscreen-test.html': 'compositing',
  'conformance/canvas/buffer-preserve-test.html': 'compositing',
  'conformance/canvas/framebuffer-bindings-affected-by-to-data-url.html': 'toDataURL',
  'conformance/canvas/to-data-url-after-composite.html': 'toDataURL',
  'conformance/canvas/to-data-url-test.html': 'toDataURL',
  'conformance/context/context-attribute-preserve-drawing-buffer.html': 'compositing',
  'conformance/context/context-hidden-alpha.html': 'toDataURL',
  'conformance/context/context-release-upon-reload.html': 'page reload',
  'conformance/context/context-release-with-workers.html': 'worker',
  'conformance/context/premultiplyalpha-test.html': 'toDataURL',
  'conformance/more/functions/readPixelsBadArgs.html': 'image element',
  'conformance/more/functions/texImage2DHTML.html': 'image element',
  'conformance/more/functions/texSubImage2DHTML.html': 'image element',
  'conformance/textures/misc/canvas-teximage-after-multiple-drawimages.html': 'image element',
  'conformance/textures/misc/exif-orientation.html': 'ImageBitmap',
  'conformance/textures/misc/gl-teximage.html': 'image element',
  'conformance/textures/misc/image-decoder-to-texture.html': 'ImageDecoder',
  'conformance/textures/misc/origin-clean-conformance.html': 'image element',
  'conformance/textures/misc/origin-clean-conformance-offscreencanvas.html': 'image element',
  'conformance/textures/misc/png-image-types.html': 'image element',
  'conformance/textures/misc/tex-image-canvas-corruption.html': 'image element',
  'conformance/textures/misc/tex-image-svg-image-no-natural-width-and-height.html': 'SVG image',
  'conformance/textures/misc/tex-image-with-format-and-type.html': 'image element',
  'conformance/textures/misc/tex-video-using-tex-unit-non-zero.html': 'video',
  'conformance/textures/misc/texture-corner-case-videos.html': 'video',
  'conformance/textures/misc/texture-srgb-upload.html': 'video',
  'conformance/textures/misc/texture-transparent-pixels-initialized.html': 'image element',
  'conformance/textures/misc/texture-upload-size.html': 'image element',
  'conformance/textures/misc/texture-video-transparent.html': 'video',
  'conformance/textures/misc/upload-from-srcset-with-empty-data.html': 'image element',
  'conformance/textures/misc/video-rotation.html': 'video',
  'conformance/typedarrays/typed-arrays-in-workers.html': 'worker',
  'conformance2/canvas/to-data-url-with-pack-params.html': 'toDataURL',
  'conformance2/rendering/rasterizer-discard-and-implicit-clear.html': 'compositing',
  'conformance2/textures/misc/npot-video-sizing.html': 'video',
  'conformance2/textures/misc/origin-clean-conformance-offscreencanvas.html': 'image element',
  'conformance2/textures/misc/pbo-texture-uploads.html': 'video',
  'conformance2/textures/misc/tex-image-10bpc.html': 'image element',
  'conformance2/textures/misc/tex-image-with-bad-args-from-dom-elements.html': 'image element'
}

Object.keys(TEXTURE_FOLDERS).forEach(function (folder) {
  NEEDS_BROWSER['conformance/textures/' + folder] = TEXTURE_FOLDERS[folder]
  NEEDS_BROWSER['conformance2/textures/' + folder] = TEXTURE_FOLDERS[folder]
})

module.exports = NEEDS_BROWSER
