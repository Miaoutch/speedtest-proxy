// Route uniquement les requêtes marquées "?__spt=<id>" vers le proxy associé.
const routes = new Map();

browser.runtime.onMessage.addListener((msg) => {
  if (msg.type === "set") routes.set(msg.id, msg.proxy);
  else if (msg.type === "del") routes.delete(msg.id);
  return Promise.resolve(true);
});

browser.proxy.onRequest.addListener((req) => {
  const m = /[?&]__spt=([\w-]+)/.exec(req.url);
  const p = m && routes.get(m[1]);
  if (!p) return { type: "direct" };
  return {
    type: "socks", host: p.host, port: p.port,
    username: p.user, password: p.pass, proxyDNS: true,
    failoverTimeout: 10
  };
}, { urls: ["<all_urls>"] });

browser.proxy.onError.addListener((e) => console.warn("proxy error:", e.message));

browser.browserAction.onClicked.addListener(() => {
  browser.tabs.create({ url: browser.runtime.getURL("test.html") });
});
