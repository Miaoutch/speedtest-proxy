# Speedtest Proxy (Firefox)

Teste des proxys SOCKS5 : état (OK/KO), IP de sortie, pays, ping, débit ↓/↑ (via speed.cloudflare.com).

Format, un par ligne : `hôte:port:utilisateur:motdepasse` (ou `hôte:port`).
La forme URL `socks5://utilisateur:motdepasse@hôte:port` est aussi acceptée ; un `:` ou un `@` dans le mot de passe s'y écrit `%3A` ou `%40`.

## Installation
- **Temporaire** : `about:debugging#/runtime/this-firefox` → « Charger un module temporaire » → `manifest.json`.
- **Permanente** (non signée) : Firefox Developer/Nightly, `xpinstall.signatures.required = false` dans `about:config`, puis ouvrir `../speedtest-proxy.xpi`.

Cliquer sur l'icône de l'extension ouvre la page de test. Seules les requêtes de test passent par le proxy ; la navigation normale n'est pas touchée.
