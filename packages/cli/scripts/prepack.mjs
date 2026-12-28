// Kept for compatibility; the real work lives in copy-docs.mjs, which also
// runs during `build` and in publish.yml before `npm publish` starts
// (npm reads the README for registry metadata before `prepack` runs).
import "./copy-docs.mjs";
