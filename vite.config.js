import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

// Writes version.json (the APP_VERSION of src/version.js) next to the build. The
// "new version" prompt (utils/checkLatestVersion.js) reads it from the live site,
// so it only fires once a deploy has really swapped the new build in: not on the
// merge to production, and not while the upload gate is still holding the swap.
const versionFile = () => ({
  name: "3speak-version-file",
  apply: "build",
  generateBundle() {
    const src = readFileSync(new URL("./src/version.js", import.meta.url), "utf8");
    const version = src.match(/APP_VERSION\s*=\s*['"]([\d.]+)['"]/)?.[1];
    if (!version) throw new Error("APP_VERSION not found in src/version.js");
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version }) + "\n" });
  },
});

// Preload the icon font (src/styles/material-symbols.css). Without it the
// browser only finds the font after the CSS is parsed and the first icon is
// laid out, and `font-display: block` keeps every icon blank until then.
const preloadIconFont = () => ({
  name: "3speak-preload-icon-font",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(html, ctx) {
      const font = Object.keys(ctx.bundle || {}).find((f) => /material-symbols-rounded-subset-[^/]*\.woff2$/.test(f));
      if (!font) throw new Error("preloadIconFont: subset icon font missing from the bundle");
      return [{ tag: "link", attrs: { rel: "preload", href: `/${font}`, as: "font", type: "font/woff2", crossorigin: "" }, injectTo: "head-prepend" }];
    },
  },
});

// Landing straight on a video (a shared /@author/permlink link) or on /shorts:
// start downloading that page's code, the player and hls.js included, together
// with the app itself. Without this the browser only learns it needs them once
// the app has booted and the route asks, one wait after the other. (The player
// used to sit in the first download of EVERY page; it is code-split now so the
// home page is lighter, and this keeps these two pages as quick as before.)
const ROUTE_PRELOADS = [
  { path: "^/@[^/]+/[^/]+/?$", module: "src/page/Watch.jsx" },
  { path: "^/shorts/?$", module: "src/page/Short.jsx" },
];
const preloadRouteChunks = () => ({
  name: "3speak-preload-route-chunks",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(html, ctx) {
      const bundle = ctx.bundle || {};
      const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
      // Already preloaded by Vite for every page: the entry and its static imports.
      const boot = new Set();
      const walk = (file, into) => {
        if (into.has(file)) return;
        into.add(file);
        for (const dep of bundle[file]?.imports || []) walk(dep, into);
      };
      for (const c of chunks) if (c.isEntry) walk(c.fileName, boot);
      const map = ROUTE_PRELOADS.map(({ path, module }) => {
        const chunk = chunks.find((c) => c.facadeModuleId?.replaceAll("\\", "/").endsWith(module));
        if (!chunk) throw new Error(`preloadRouteChunks: no chunk for ${module}`);
        const files = new Set();
        walk(chunk.fileName, files);
        const js = [...files].filter((f) => !boot.has(f));
        const css = [...new Set(js.flatMap((f) => [...(bundle[f].viteMetadata?.importedCss || [])]))];
        return [path, js, css];
      });
      const script = `(function(){try{var m=${JSON.stringify(map)},p=location.pathname;for(var i=0;i<m.length;i++){if(!new RegExp(m[i][0]).test(p))continue;`
        + `m[i][1].forEach(function(f){var l=document.createElement('link');l.rel='modulepreload';l.href='/'+f;document.head.appendChild(l);});`
        + `m[i][2].forEach(function(f){var l=document.createElement('link');l.rel='preload';l.as='style';l.href='/'+f;document.head.appendChild(l);});break;}}catch(e){}})();`;
      return [{ tag: "script", children: script, injectTo: "head" }];
    },
  },
});

// Small text (10 to 14px) can be raised as a whole: every such font-size becomes
// max(13px, var(--min-text, 0px)). --min-text is only set by the simple layout
// (src/styles/simple-layout.scss); without it the size is what it always was.
const minTextSize = () => ({
  postcssPlugin: "3speak-min-text",
  Declaration: {
    "font-size": (decl) => {
      const px = decl.value.match(/^(\d+(?:\.\d+)?)px$/)?.[1];
      if (px && Number(px) >= 10 && Number(px) <= 14) decl.value = `max(${px}px, var(--min-text, 0px))`;
    },
  },
});
minTextSize.postcss = true;

export default defineConfig({
  plugins: [
    react(),
    versionFile(),
    preloadIconFont(),
    preloadRouteChunks(),
    nodePolyfills({
      // Include all modules needed by keychain-sdk and hive crypto libraries
      include: [
        "buffer",
        "stream",
        "crypto",
        "util",
        "process",
        "querystring",
        "events",
        "string_decoder",
        // Add common node modules used by renderers/libs that need browser polyfills
        "os",
        "path",
        "url",
        "source-map-js",
      ],
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
      // Use polyfills even in dev mode
      protocolImports: true,
      // Override to ensure proper Buffer implementation
      overrides: {
        fs: "memfs",
      },
    }),
    VitePWA({
      registerType: "autoUpdate",
      strategies: "injectManifest",
      srcDir: "src",
      filename: "sw.js",
      // OFF on purpose. Push does not need it: utils/webPush.js falls back to
      // public/push-sw.js (classic, notifications only) at its own scope, which
      // registers in dev in every browser — including Firefox, which cannot
      // evaluate the ES-module dev worker this option would serve. Leaving it
      // off keeps Workbox precaching out of dev, where it only causes stale
      // modules and confusing HMR.
      devOptions: { enabled: false },
      manifest: {
        name: "3Speak",
        short_name: "3Speak",
        description: "3Speak - Decentralized Video Platform",
        theme_color: "#1a1a2e",
        background_color: "#1a1a2e",
        display: "standalone",
        orientation: "portrait-primary",
        start_url: "/",
        categories: ["video", "social", "entertainment"],
        shortcuts: [
          {
            name: "Shorts",
            short_name: "Shorts",
            url: "/shorts",
            icons: [{ src: "/pwa-192x192.png", sizes: "192x192" }],
          },
          {
            name: "Discover",
            short_name: "Discover",
            url: "/discover",
            icons: [{ src: "/pwa-192x192.png", sizes: "192x192" }],
          },
          {
            name: "Upload Video",
            short_name: "Upload",
            url: "/embed-studio",
            icons: [{ src: "/pwa-192x192.png", sizes: "192x192" }],
          },
          {
            name: "Upload Short",
            short_name: "Short",
            url: "/embed-studio?from=shorts",
            icons: [{ src: "/pwa-192x192.png", sizes: "192x192" }],
          },
          {
            name: "Audio",
            short_name: "Audio",
            url: "/audio",
            icons: [{ src: "/pwa-192x192.png", sizes: "192x192" }],
          },
        ],
        file_handlers: [
          {
            action: "/studio",
            accept: {
              "video/mp4": [".mp4"],
              "video/webm": [".webm"],
              "video/quicktime": [".mov"],
              "video/x-matroska": [".mkv"],
              "video/avi": [".avi"],
            },
          },
          {
            action: "/embed-studio",
            accept: {
              "video/mp4": [".mp4"],
              "video/webm": [".webm"],
              "video/quicktime": [".mov"],
            },
          },
        ],
        share_target: {
          action: "/share-target",
          method: "POST",
          enctype: "multipart/form-data",
          params: {
            title: "title",
            text: "text",
            url: "url",
            files: [
              {
                name: "video",
                accept: ["video/mp4", "video/webm", "video/quicktime", "video/*"],
              },
            ],
          },
        },
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
      injectManifest: {
        globPatterns: ["**/*.{html,js,css,svg}"],
        // Interface translations are NOT precached: that would make every visitor
        // download all 20 non-English languages in the background. The one a
        // visitor uses is fetched on demand and kept by the runtime JS cache (sw.js).
        // Nor is the engine of eye control: only who switches it on loads it.
        globIgnores: ["**/assets/locales/**", "**/assets/litert_wasm*"],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],

  define: {
    "process.env": {},
    global: "globalThis",
  },

  resolve: {
    alias: {
      // Ensure browser-compatible versions of Node.js modules
      crypto: "crypto-browserify",
      stream: "stream-browserify",
      util: "util/",
      querystring: "querystring-es3",
      // Force readable-stream to use the polyfilled buffer
      buffer: "buffer",
      // Browser polyfills for node core modules
      path: "path-browserify",
      os: "os-browserify/browser",
      url: "url",
      'source-map-js': 'source-map-js',
    },
    // Enforce a single React instance across the whole graph. Without this,
    // dynamic imports + lazy chunks can resolve through a different React
    // instance than the renderer, causing "Invalid hook call: dispatcher is
    // null" errors when a lazy-loaded component first mounts.
    dedupe: ['react', 'react-dom', '@livekit/components-react', 'livekit-client'],
  },

  optimizeDeps: {
    // Vite 8 pre-bundles with Rolldown, which ignores `esbuildOptions` entirely
    // and warns on startup. The only thing that block set was
    // `define: { global: "globalThis" }`, already covered by the root-level
    // `define` above, so it was dropped rather than ported to rolldownOptions.
    include: [
      "buffer",
      "qrcode.react",
      "hive-auth-wrapper",
      "keychain-sdk",
      "readable-stream",
      // ensure these deps are pre-bundled
      "path-browserify",
      "os-browserify",
      "source-map-js",
      "url",
    ],
    exclude: ["@metamask/providers", "web3"],
  },

  build: {
    commonjsOptions: {
      transformMixedEsModules: true,
    },
    rollupOptions: {
      output: {
        // Translation chunks (src/locales/<lang>/*.json, lazy-loaded per language)
        // get their own folder so the PWA precache can skip them (globIgnores above).
        chunkFileNames: (chunk) => (
          chunk.facadeModuleId && /[\\/]src[\\/]locales[\\/]/.test(chunk.facadeModuleId)
            ? "assets/locales/[name]-[hash].js"
            : "assets/[name]-[hash].js"
        ),
        // Split the Hive crypto/wallet stack out of the app chunk. It was one
        // undivided ~8.6 MiB bundle, which had grown past the service worker's
        // precache ceiling, so the app bundle silently stopped being precached
        // and `vite build` started exiting 1.
        //
        // These deps are large, stable, and change far less often than app
        // code, so isolating them also stops every app deploy from
        // invalidating a multi-megabyte download for returning users.
        //
        // React is deliberately NOT split: `resolve.dedupe` above exists
        // because this graph is sensitive to React resolving through more than
        // one path, so it stays where it is.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;

          // Hive chain + the elliptic-curve/crypto primitives it pulls in,
          // plus the node polyfills that only exist to satisfy them.
          if (
            /[\\/]node_modules[\\/](@hiveio[\\/]dhive|dhive|hive-tx|elliptic|secp256k1|bn\.js|hash\.js|asn1\.js|bs58|browserify-[^\\/]+|crypto-browserify|stream-browserify|readable-stream|create-hash|create-hmac|cipher-base|sha\.js|ripemd160|md5\.js|pbkdf2|randombytes|buffer)[\\/]/.test(id)
          ) {
            return "hive-crypto";
          }

          // Wallet adapters: only needed once a user actually authenticates.
          // Not the Ledger app (+ its tx digest): aioha imports those on demand,
          // and forcing them in here put ~125 KB into every first page load.
          if (/[\\/]node_modules[\\/]@aioha[\\/](ledger-app-hive|tx-digest)[\\/]/.test(id)) return;
          if (
            /[\\/]node_modules[\\/](@aioha|aioha|keychain-sdk|hive-auth-wrapper|@metamask)[\\/]/.test(id)
          ) {
            return "wallet";
          }
        },
      },
    },
  },

  css: {
    postcss: { plugins: [minTextSize()] },
    devSourcemap: true,
  },

  server: {
    allowedHosts: ["3speak.okinoko.io", "preview.3speak.tv", "facelift-3speak.okinoko.io"],
    // preview.3speak.tv is a PUBLIC dev server, so scanners probe it for secrets
    // (.env, .git/config, .htaccess …). Vite's own deny list already covers most
    // of those, but `.htaccess` sits inside the project root with no extension it
    // recognises, so Vite tried to parse it as a module and threw. Transform
    // errors are broadcast over HMR to EVERY connected client, so a bot's probe
    // put a full-screen error overlay in front of whoever was using the site.
    // Deny it (403) instead.
    fs: {
      // Leading **/ matters: these are matched against ABSOLUTE paths, so a bare
      // ".git/**" never matched and Vite happily tried to parse .git/index as a
      // module.
      deny: [".env", ".env.*", "*.{crt,pem}", ".htaccess", "**/.git/**"],
    },
    watch: {
      // Don't watch .git at all. Every commit rewrites .git/index, which woke
      // the watcher, which asked Vite to transform a binary file — and transform
      // errors are broadcast over HMR to EVERY connected client, so committing
      // put a full-screen syntax-error overlay in front of anyone using the site.
      ignored: ["**/.git/**"],
    },
    proxy: {
      // Proxy upload API calls to video.3speak.tv to avoid CORS issues in dev.
      // In production, VITE_UPLOAD_URL should point directly to video.3speak.tv.
      '/upload-api': {
        target: 'https://video.3speak.tv',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/upload-api/, ''),
        configure: (proxy) => {
          // Strip Origin header so video.3speak.tv doesn't reject the request
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.removeHeader('origin');
          });
          // Rewrite Location headers (TUS protocol returns absolute URLs)
          // so the TUS client continues through the proxy
          proxy.on('proxyRes', (proxyRes) => {
            const location = proxyRes.headers['location'];
            if (location && location.includes('video.3speak.tv')) {
              proxyRes.headers['location'] = location.replace(
                /https?:\/\/video\.3speak\.tv/,
                '/upload-api'
              );
            }
          });
        },
      },
      // Proxy image upload to images.3speak.tv to avoid CORS in dev.
      '/image-api': {
        target: 'https://images.3speak.tv',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/image-api/, ''),
      },
      // Snapie chat API (@snapie/chat-client). Same-origin proxy:
      // /snapie-chat/api/chat/* -> https://snapie.io/api/chat/*.
      // snapie.io carries the delegated-verify patch (verified 2026-06-15), so
      // background @threespeak chat signing works against the public service.
      '/snapie-chat': {
        target: 'https://snapie.io',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/snapie-chat/, ''),
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.removeHeader('origin');
          });
        },
      },
    },
  },
});