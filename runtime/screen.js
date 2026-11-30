// Generated into tw/ by `sciterwind build --split`. Loads a module together with its style set.
//
//   import { Screen } from "./tw/screen.js";
//   <Screen src={__DIR__ + "pages/dashboard.js"} />      // renders the module's default export
//
// <body> needs: styleset="tw/app.css#app"
const TW = __DIR__, ROOT = TW.replace(/tw\/$/, "");

const styleFor = (url) => {
  // collapse "./" and "dir/../" so the name matches the one the build derived from the file path
  let path = url.replace(/\/\.\//g, "/");
  for (let last; last !== path;) { last = path; path = path.replace(/\/(?!\.\.\/)[^/]+\/\.\.\//, "/"); }
  const name = path.slice(ROOT.length).replace(/\.(m?js|jsx)$/, "").replace(/[^\w-]+/g, "-");
  return `${TW}${name}.css#${name}`;
};
const isDark = () => document.documentElement.classList.contains("dark");

/** Selectors inside a set cannot see `.dark` on <html>: copy it to every set host. Call after toggling. */
export function syncDark() {
  const on = isDark();
  for (const host of [document.body, ...document.querySelectorAll("[data-sw-screen]")]) host.classList.toggle("dark", on);
}

// Sciter keeps repainting the window for an endless animation even when it is scrolled out of view
// (measured: nine offscreen spinners/skeletons held 40-80% CPU). Pause those; resume on the way back.
const ENDLESS = ".animate-spin, .animate-pulse, .animate-bounce, .animate-ping";
function pauseOffscreen() {
  const height = Window.this.box("dimension", "client")[1];
  for (const el of document.querySelectorAll(ENDLESS)) {
    const r = el.getBoundingClientRect(), off = r.bottom < 0 || r.top > height;
    if (off === !!el.swPaused) continue;
    el.swPaused = off;
    el.style["animation-name"] = off ? "none" : "";
  }
}
let watching = false;
function watchAnimations() {
  if (watching) return;
  watching = true;
  document.body.timer(250, () => { pauseOffscreen(); return true; });
}

export async function loadScreen(url) {
  return { module: await import(url), styleset: styleFor(url) };
}

export class Screen extends Element {
  // Reactor calls this() on mount and again on every update from the parent.
  this(props) {
    const changed = this.mounted && props.src !== this.props.src;
    this.props = props;
    if (changed) this.load();
  }
  componentDidMount() { this.mounted = true; watchAnimations(); this.load(); }
  async load() {
    const src = this.props.src;
    try {
      const loaded = await loadScreen(src);
      if (src !== this.props.src) return; // a newer navigation won
      this.componentUpdate({ loaded, shown: src });
      syncDark();
    } catch (e) { console.error(`screen ${src}: ${e.message}`); }
  }
  render() {
    const { loaded } = this;
    if (!loaded) return <div style="width:*; height:*"></div>;
    const Page = loaded.module.default;
    const { src, ...rest } = this.props;
    // The set's reset also styles its host, so the host is a bare element. It does carry `flex-col`: the
    // page's root sat in a column before, and rules such as `.flex-col > .flex-1` look at the parent.
    // Keyed by src: a new element per screen, so one screen's set never styles another.
    return <div style="width:*; height:*">
      <div key={this.shown} data-sw-screen="" class={isDark() ? "flex-col dark" : "flex-col"} styleset={loaded.styleset} style="width:*; height:*; flow:vertical">
        <Page {...rest} />
      </div>
    </div>;
  }
}
