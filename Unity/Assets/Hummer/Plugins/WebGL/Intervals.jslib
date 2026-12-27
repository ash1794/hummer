// Unity 6000.7 links its timer hooks even in synchronous WebGL 2 players.
// In that configuration use the toolchain's standard callback scheduler.
// Leave the engine's asynchronous implementation in place for JSPI builds.
#if !JSPI
mergeInto(LibraryManager.library, {
  JS_SetInterval__deps: ['emscripten_set_interval'],
  JS_SetInterval: function(callback, milliseconds, context) {
    return _emscripten_set_interval(callback, milliseconds, context);
  },
  JS_ClearInterval__deps: ['emscripten_clear_interval'],
  JS_ClearInterval: function(handle) {
    _emscripten_clear_interval(handle);
  }
});
#endif

// The 6000.7 player links one WebGPU entry even with USE_WEBGPU=false.
// Mapping a WebGPU buffer is impossible on this explicitly WebGL-only build.
// A renderer change must put the engine's async implementation back.
#if !ASYNCIFY
mergeInto(LibraryManager.library, {
  wgpu_buffer_map_sync__sig: 'iiidd',
  wgpu_buffer_map_sync: function(buffer, mode, offset, size) {
    throw new Error('The synchronous Hummer player requires WebGL 2.');
  }
});
#endif
