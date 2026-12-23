// Deployment config (loaded before js/main.js).
//
// gatewayUrl:
//   ''  = auto-detect from the page URL
//         http  page -> ws://<same hostname>:8096
//         https page -> wss://<same host>/ws   (reverse proxy -> gateway 127.0.0.1:8096)
//   'wss://ro.example.com/ws'  or  'ws://1.2.3.4:8096'  or  '192.168.1.20:8096'
//
// The URL query parameter ?gw=... (e.g. ?gw=8097 or ?gw=wss://host/ws) overrides this value.
window.RO_CONFIG = window.RO_CONFIG || { gatewayUrl: '' };
