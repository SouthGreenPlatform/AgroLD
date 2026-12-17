// Loads a legacy global-scope script, optionally followed by an inline
// "extend" script (e.g. constants the loaded script expects as globals).
// Returns a promise that resolves only once `file` has actually finished
// loading, so callers can await a dependency before using what it defines
// instead of assuming a fixed timeout is enough.
export function addPlugin(file: string, extend?: string): Promise<void> {
    return new Promise((resolve, reject) => {
        let plugin = document.createElement("script");
        plugin.src = file;
        plugin.async = true;
        plugin.onload = () => {
            if (extend) {
                let plug = document.createElement("script");
                plug.type = "text/javascript";
                plug.text = extend;
                document.head.appendChild(plug);
            }
            resolve();
        };
        plugin.onerror = () => reject(new Error(`Failed to load script: ${file}`));
        document.head.appendChild(plugin);
    });
}