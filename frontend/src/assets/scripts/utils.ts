// Loads a legacy global-scope script, optionally preceded by an inline
// "extend" script (e.g. constants the loaded script expects as globals --
// AdvancedSearch.vue's `variables` defines SPAR_QL_ENDPOINT_URL this way
// for lib.js to read at its own top level). `extend` must run before
// `file` starts executing, so it's appended synchronously first: `file`
// loads with `async = true`, so its fetch (and the top-level code that
// reads those globals) only runs after this function returns, while the
// inline `extend` script runs immediately, synchronously, on append.
// Returns a promise that resolves only once `file` has actually finished
// loading, so callers can await a dependency before using what it defines
// instead of assuming a fixed timeout is enough.
export function addPlugin(file: string, extend?: string): Promise<void> {
    return new Promise((resolve, reject) => {
        if (extend) {
            let plug = document.createElement("script");
            plug.type = "text/javascript";
            plug.text = extend;
            document.head.appendChild(plug);
        }
        let plugin = document.createElement("script");
        plugin.src = file;
        plugin.async = true;
        plugin.onload = () => resolve();
        plugin.onerror = () => reject(new Error(`Failed to load script: ${file}`));
        document.head.appendChild(plugin);
    });
}