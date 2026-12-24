import {driveUrl} from "./driveUrl.ts";

// Resolve old bookmarks before terrain and route modules choose a grid.
const url=driveUrl(location.href,undefined,!!import.meta.env.VITE_SERVER_PATH);
if(url.href!==location.href) history.replaceState(history.state,"",url);
await import("./main.ts");
