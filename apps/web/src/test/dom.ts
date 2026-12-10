// Preloaded before every web test (bunfig.toml): a browser-like document
// for component tests, emptied after each test.
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register();

const { afterEach } = await import("bun:test");
const { cleanup, configure } = await import("@testing-library/react");
afterEach(cleanup);
// findBy and waitFor give up after this long. Forms wait for real debounced
// checks (400 ms) and a fake server; a busy machine needs the headroom.
configure({ asyncUtilTimeout: 4000 });

// The app starts in Arabic; tests read English unless they switch, and each
// test starts back in English.
const { setLanguage } = await import("../i18n");
await setLanguage("en");
afterEach(() => setLanguage("en"));
