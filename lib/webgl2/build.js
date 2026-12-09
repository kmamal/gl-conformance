'use strict'

// Builds the WebGL 2 manifest: index.json with the cases, and tests/ with the folders of the tree the pages use, which webgl2.js runs a page at a time.
// It also checks that every case has a unique name and that every script a page loads is in tests/.

module.exports = buildWebGL2

var fs = require('fs')
var path = require('path')
var scanTests = require('./scan-tests')
var parseHTML = require('./parse-html')

// A case's name is its path with / as _ and without .html, so a filter can pick a folder, such as conformance2_attribs_.
function caseName (testPath) {
  return testPath.replace(/\.html$/, '').replace(/\//g, '_')
}

function scriptSources (tree) {
  var sources = []
  ;(function walk (node) {
    if (node.type === 'text') {
      return
    }
    if (node.name === 'script') {
      var src = node.attrs.find(function (attr) { return attr[0] === 'src' })
      if (src) {
        sources.push(src[1])
      }
    }
    node.children.forEach(walk)
  })(tree)
  return sources
}

function buildWebGL2 (config) {
  var tests = scanTests(config.root, config.list, config.version, { skip: config.skip })
  var testsDir = path.join(config.testDir, 'tests')

  config.copy.forEach(function (dir) {
    console.log('copying', dir)
    fs.cpSync(path.join(config.root, dir), path.join(testsDir, dir), { recursive: true })
  })

  var names = new Set()
  var cases = tests.map(function (test) {
    var name = caseName(test.path)
    if (names.has(name)) {
      throw new Error('Two cases are called ' + name)
    }
    names.add(name)

    var page = path.join(testsDir, test.path)
    if (!fs.existsSync(page)) {
      throw new Error(test.path + ' is in the lists but not in the folders copied')
    }
    scriptSources(parseHTML(fs.readFileSync(page, 'utf8'))).forEach(function (src) {
      var file = path.join(path.dirname(page), src)
      if (!fs.existsSync(file)) {
        throw new Error(test.path + ' loads ' + src + ', which is not in the folders copied')
      }
    })

    return { name: name, path: test.path, slow: test.slow }
  })

  fs.writeFileSync(path.join(config.testDir, 'index.json'), JSON.stringify(cases, null, 1) + '\n')
  console.log('wrote', cases.length, 'WebGL 2 cases to', config.testDir)
}
