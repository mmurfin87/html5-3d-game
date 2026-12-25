import {driveUrl} from "./driveUrl.ts";

// Resolve old bookmarks before terrain and route modules choose a grid.
const url=driveUrl(location.href,undefined,!!import.meta.env.VITE_SERVER_PATH);
if(url.href!==location.href) history.replaceState(history.state,"",url);
try {
  await import("./main.ts");
} catch(error) {
  // Without its map files, the Florida drive cannot start. The highway needs none.
  if(!(error instanceof Error) || error.message!=="Map directory unavailable") throw error;
  console.warn("Florida map unavailable, so starting on the highway",error);
  location.replace(driveUrl(location.href,"highway",!!import.meta.env.VITE_SERVER_PATH));
}
