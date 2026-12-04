/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />
/// <reference types="vite-plugin-pwa/info" />

/** URL (relative to the base) of the core wheel, built by scripts/prepare-python.mjs. */
declare const __CORE_WHEEL__: string
/** Pyodide packages the core needs (pandas and its dependencies). */
declare const __PY_PACKAGES__: string[]
/** Directory (relative to the base) of the self-hosted Pyodide runtime. */
declare const __PYODIDE_DIR__: string
