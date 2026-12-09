var fs = require('fs')
var path = require('path')

// The manifests the package has, each from one Khronos suite.
// `node build.js` builds them all, and `node build.js webgl2` builds the ones named.
var MANIFESTS = [
  {
    // WebGL 1.0.3's suite, compiled into a module per case, which run-test.js runs with tape.
    name: 'webgl1',
    version: '1.0.3',
    suiteDir: path.join(__dirname, 'conformance-suites', '1.0.3', 'conformance'),
    testDir: path.join(__dirname, 'node-test'),
    build: buildWebGL1
  },
  {
    // Khronos's live tree at version 2.0.1, which webgl2.js runs a case at a time, as pages.
    // deqp/ is left out for now.
    name: 'webgl2',
    version: '2.0.1',
    root: path.join(__dirname, 'sdk', 'tests'),
    list: '00_test_list.txt',
    skip: ['deqp/'],
    // The folders the pages load scripts and files from, copied to testDir/tests.
    copy: ['js', 'resources', 'conformance', 'conformance2'],
    testDir: path.join(__dirname, 'node-test2'),
    build: buildWebGL2
  }
]

function fail (err) {
  console.error('crashing', err)
  process.exit(-1)
}

function clearDir (dir) {
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
}

function buildWebGL1 (config) {
  var BLACKLIST = require('./lib/blacklist.json')
  var VERSION = config.version
  var TEST_DIR = config.testDir
  var SUITE_DIR = config.suiteDir
  clearDir(TEST_DIR)

  // We build shims ASAP because some scripts scan in shims immediately.
  var buildShims = require('./lib/build-shims')
  buildShims(SUITE_DIR)

  // Build conformance test suite
  var scanFiles = require('./lib/scan-files')
  var parseCase = require('./lib/parse-case')
  var genCase = require('./lib/compile-case')
  var getResources = require('./lib/load-resources')

  function basePath (file) {
    return path.relative(SUITE_DIR, file).replace(/\\/g, '/')
  }

  function writeManifest (fileList) {
    console.log('writing manifest...')
    fileList.sort()
    var code = [ 'module.exports=[' ]
    for (var i = 0; i < fileList.length; ++i) {
      if (i > 0) {
        code.push(',')
      }
      code.push('["', fileList[i], '",require("./', fileList[i], '")]')
    }
    code.push(']')
    var codeStr = code.join('')
    fs.writeFileSync(path.join(TEST_DIR, 'index.js'), codeStr)
    console.log('done!')
  }

  scanFiles(VERSION, function (err, files) {
    if (err) {
      fail(err)
    }
    var count = files.length
    var fileList = []
    function decCount () {
      if (--count === 0) {
        writeManifest(fileList)
      }
    }
    files.forEach(function (file) {
      if (BLACKLIST.indexOf(basePath(file)) >= 0) {
        console.log('skip ', file, 'blacklisted')
        decCount()
        return
      }
      parseCase(VERSION, file, function (err, result) {
        if (err) {
          fail(err)
        } else {
          var str = genCase(SUITE_DIR, result)
          if (str) {
            var fileName = result.caseName
            fileList.push(fileName)
            fs.writeFileSync(path.join(TEST_DIR, fileName) + '.js', str)
          }
          decCount()
        }
      })
    })
  })

  getResources(SUITE_DIR, function (err, resources) {
    if (err) {
      fail(err)
    }
    fs.writeFile(path.join(TEST_DIR, 'resources.json'), JSON.stringify(resources), function (err) {
      if (err) {
        fail(err)
      }
    })
  })
}

// The WebGL 2 manifest is built in a folder beside its own, which replaces it once the build succeeds.
// A failed build leaves the last manifest as it was, and it doesn't stop the WebGL 1 build, which is still writing, though the process exits with an error once that's done.
function buildWebGL2 (config) {
  var buildPages = require('./lib/webgl2/build')
  var buildDir = config.testDir + '.tmp'
  clearDir(buildDir)
  var built
  try {
    built = buildPages(Object.assign({}, config, { testDir: buildDir }))
  } catch (err) {
    fs.rmSync(buildDir, { recursive: true, force: true })
    console.error('The WebGL 2 build failed, so', config.testDir, 'is as it was:', err)
    process.exitCode = 1
    return
  }
  fs.rmSync(config.testDir, { recursive: true, force: true })
  fs.renameSync(buildDir, config.testDir)
  console.log('wrote', built.cases, 'WebGL 2 cases to', config.testDir + ',', built.needingBrowser, 'of them needing a browser')
}

var names = process.argv.slice(2)
names.forEach(function (name) {
  if (!MANIFESTS.some(function (config) { return config.name === name })) {
    fail(new Error('No manifest is called ' + name + '; the manifests are ' + MANIFESTS.map(function (config) { return config.name }).join(', ')))
  }
})

// Run each manifest's build, which replaces its directory.
MANIFESTS.forEach(function (config) {
  if (names.length && names.indexOf(config.name) < 0) {
    return
  }
  config.build(config)
})
