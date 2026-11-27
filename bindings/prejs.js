// Point the resource locator at the preloaded support files
Module['preRun'] = [].concat(Module['preRun'] || [], [function () {
  if (!ENV['TESSERACT_RESOURCE_PATH']) ENV['TESSERACT_RESOURCE_PATH'] = '/share';
}]);
