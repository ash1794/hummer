// Both Forward tiers use the directional shadow map. On WebGL, macOS
// and Windows URP 17.7 selects the filter quality per light.
#pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
#pragma multi_compile_fragment _ _SHADOWS_SOFT
