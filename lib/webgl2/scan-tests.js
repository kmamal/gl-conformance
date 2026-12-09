'use strict'

module.exports = scanTests

var fs = require('fs')
var path = require('path')

// Lists a Khronos tree's tests for one version, as getFileList in js/webgl-test-harness.js does.
// A list's --min-version, --max-version, and --slow become the defaults for the lines it lists.
// options.skip leaves out the lists and tests whose paths start with one of its prefixes, such as 'deqp/'.
function scanTests (root, listFile, version, options) {
  var skip = (options && options.skip) || []
  var tests = []

  function skipped (file) {
    return skip.some(function (prefix) {
      return file.indexOf(prefix) === 0
    })
  }

  function scanList (file, defaults) {
    var dir = path.posix.dirname(file)
    var lines = fs.readFileSync(path.join(root, file), 'utf8').split('\n')
    lines.forEach(function (rawLine, index) {
      var line = rawLine.trim()
      if (line.length <= 4 || line[0] === '#' || line[0] === ';' || line.substr(0, 2) === '//') {
        return
      }
      var args = line.split(/\s+/)
      var names = []
      var flags = {}
      for (var i = 0; i < args.length; ++i) {
        var arg = args[i]
        if (arg[0] !== '-') {
          names.push(arg)
        } else if (arg === '--slow') {
          flags.slow = true
        } else if (arg === '--min-version') {
          flags.minVersion = args[++i]
        } else if (arg === '--max-version') {
          flags.maxVersion = args[++i]
        } else {
          throw new Error('Unknown option ' + arg + ' in ' + file + ':' + (index + 1))
        }
      }
      var entry = path.posix.join(dir, names.join(' '))
      if (skipped(entry)) {
        return
      }
      if (path.posix.extname(entry) === '.txt') {
        scanList(entry, {
          minVersion: flags.minVersion || defaults.minVersion,
          maxVersion: flags.maxVersion || defaults.maxVersion,
          slow: flags.slow || defaults.slow
        })
        return
      }
      var minVersion = flags.minVersion || defaults.minVersion
      var maxVersion = flags.maxVersion || defaults.maxVersion
      if (!atLeast(version, minVersion) || (maxVersion && !atLeast(maxVersion, version))) {
        return
      }
      var test = { path: entry, slow: !!(flags.slow || defaults.slow), minVersion: minVersion }
      if (maxVersion) {
        test.maxVersion = maxVersion
      }
      tests.push(test)
    })
  }

  scanList(listFile, { minVersion: '1.0', maxVersion: null, slow: false })
  return tests
}

// Whether version have is at least version want, comparing each number in turn, as greaterThanOrEqualToVersion does.
function atLeast (have, want) {
  have = have.split(' ')[0].split('.')
  want = want.split(' ')[0].split('.')
  for (var i = 0; i < want.length; ++i) {
    var wantNum = parseInt(want[i], 10)
    var haveNum = have[i] ? parseInt(have[i], 10) : 0
    if (haveNum !== wantNum) {
      return haveNum > wantNum
    }
  }
  return true
}
