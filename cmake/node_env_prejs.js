// Make the host process environment visible to getenv() when running under node.
Module['preRun'] = [].concat(Module['preRun'] || [], [function () {
  if (typeof process === 'object' && process.env) {
    for (var k in process.env) ENV[k] = process.env[k];
  }
}]);
