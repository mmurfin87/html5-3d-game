// Which map this is, and where its files come from. A page takes both from its own
// address. A server has no address, so it says here before anything else is loaded
// (`server/map.ts`).
export const source: { route?: string; read(path: string, signal?: AbortSignal): Promise<Response> } = {
  read: (path, signal) => fetch(path, { signal }),
};
// What the page's address asks for, or what the server stands in for it.
export const asked = () => new URLSearchParams(source.route === undefined ? globalThis.location?.search : "route=" + source.route);
