// Client-side WebSocket transport for RO Web Client (B1)
// Handles JSON control messages (mock / gateway events) + binary frames (raw RO packets in bridge mode).
class ROGateway {
  constructor(opts = {}) {
    this.url = opts.url || ('ws://' + ((typeof location !== 'undefined' && location.hostname) || '127.0.0.1') + ':8096/?server=mock');
    this.autoReconnect = opts.autoReconnect !== false;
    this.reconnectDelay = opts.reconnectDelay || 3000;
    this.pingIntervalMs = opts.pingIntervalMs || 5000;

    this.ws = null;
    this.state = 'disconnected';
    this.rtt = null;
    this.listeners = new Map();
    this._pingTimer = null;
    this._reconnectTimer = null;
    this._manualClose = false;
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(fn);
    return this;
  }

  emit(event, ...args) {
    const list = this.listeners.get(event);
    if (!list) return;
    for (const fn of list) {
      try { fn(...args); } catch (e) { console.error('[gateway listener]', e); }
    }
  }

  _setState(s) {
    if (this.state === s) return;
    this.state = s;
    this.emit('state', s);
  }

  connect() {
    clearTimeout(this._reconnectTimer);
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this._manualClose = false;
    this._setState('connecting');

    const ws = new WebSocket(this.url);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    ws.onopen = () => {
      if (ws !== this.ws) return;
      this._setState('open');
      this.emit('open');
      this._startPing();
    };

    ws.onmessage = (ev) => {
      if (ws !== this.ws) return;
      if (typeof ev.data === 'string') {
        let msg;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        if (msg && msg.type === 'pong' && typeof msg.t === 'number') {
          this.rtt = Math.max(0, Date.now() - msg.t);
          this.emit('rtt', this.rtt, msg);
        }
        this.emit('message', msg);
      } else {
        this.emit('binary', new Uint8Array(ev.data));
      }
    };

    ws.onclose = (ev) => {
      if (ws !== this.ws) return;
      this.ws = null;
      this._stopPing();
      this._setState('closed');
      this.emit('close', ev);
      if (this.autoReconnect && !this._manualClose) {
        this._reconnectTimer = setTimeout(() => this.connect(), this.reconnectDelay);
      }
    };

    ws.onerror = () => {
      if (ws !== this.ws) return;
      this.emit('error');
    };
  }

  _startPing() {
    this._stopPing();
    const sendPing = () => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendJSON({ type: 'ping', t: Date.now() });
      }
    };
    sendPing();
    this._pingTimer = setInterval(sendPing, this.pingIntervalMs);
  }

  _stopPing() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }

  sendJSON(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  sendBinary(bytes) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(bytes);
      return true;
    }
    return false;
  }

  ping() {
    return this.sendJSON({ type: 'ping', t: Date.now() });
  }

  close() {
    this._manualClose = true;
    this._stopPing();
    clearTimeout(this._reconnectTimer);
    if (this.ws) {
      try { this.ws.close(1000, 'client close'); } catch (_) {}
      this.ws = null;
    }
    this._setState('closed');
  }
}
