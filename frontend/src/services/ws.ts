type EventHandler = (data: any) => void;

// Web Worker based un-throttled background heartbeat ticker
// Browsers throttle setInterval in background tabs to >60s (causing Cloudflare 100s timeout),
// but Web Worker timers run continuously without background suspension.
function createBackgroundHeartbeatWorker(onTick: () => void, intervalMs: number = 15000): { stop: () => void } {
  try {
    const code = `
      var timer = null;
      self.onmessage = function(e) {
        if (e.data === 'start') {
          if (timer) clearInterval(timer);
          timer = setInterval(function() { self.postMessage('tick'); }, ${intervalMs});
        } else if (e.data === 'stop') {
          if (timer) clearInterval(timer);
          timer = null;
        }
      };
    `;
    const blob = new Blob([code], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    worker.onmessage = () => onTick();
    worker.postMessage('start');
    return {
      stop: () => {
        try {
          worker.postMessage('stop');
          worker.terminate();
        } catch (_) {}
      }
    };
  } catch (_) {
    const fallbackTimer = setInterval(onTick, intervalMs);
    return {
      stop: () => clearInterval(fallbackTimer)
    };
  }
}

class WebSocketService {
  private socket: WebSocket | null = null;
  private heartbeatInterval: any = null;
  private workerHeartbeat: { stop: () => void } | null = null;
  private reconnectTimeout: any = null;
  private listeners: Map<string, Set<EventHandler>> = new Map();
  private messageQueue: any[] = [];
  private isExplicitlyClosed = false;
  private token: string | null = null;
  private role: 'student' | 'admin' = 'student';
  private tabListenerCleanup: (() => void) | null = null;
  private lastPingSentTime: number = 0;
  public lastPingLatency: number = 0;
  public isConnected = false;

  connect(token: string, role: 'student' | 'admin' = 'student') {
    // If already connected with the same token and role, keep current connection alive
    if (this.socket && this.socket.readyState === WebSocket.OPEN && this.token === token && this.role === role) {
      this.isConnected = true;
      return;
    }

    this.token = token;
    this.role = role;
    this.isExplicitlyClosed = false;

    if (this.socket) {
      try {
        this.socket.onclose = null;
        this.socket.onerror = null;
        this.socket.close();
      } catch (_) {}
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/ws?token=${encodeURIComponent(token)}&role=${role}`;

    try {
      this.socket = new WebSocket(wsUrl);

      this.socket.onopen = async () => {
        this.isConnected = true;
        this.emit('connection_change', { connected: true });
        this.startHeartbeat();
        this.startTabStatusMonitor();

        if (this.role === 'student') {
          try {
            const { collectDeviceEnvironment } = await import('../utils/deviceInfo');
            const env = await collectDeviceEnvironment();
            this.send({ type: 'device_diagnostics', device_info: env });
          } catch (_) {}
        }

        // Flush any queued messages
        while (this.messageQueue.length > 0) {
          const msg = this.messageQueue.shift();
          try {
            if (this.socket && this.socket.readyState === WebSocket.OPEN) {
              this.socket.send(JSON.stringify(msg));
            }
          } catch (e) {
            console.error('Failed to flush queued WS message:', e);
          }
        }
      };

      this.socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'pong' && this.lastPingSentTime > 0) {
            this.lastPingLatency = Math.max(1, Math.round(performance.now() - this.lastPingSentTime));
            // Immediately report fresh latency to server so admins have it ready before any 10s auto-refresh cycle
            if (this.role === 'student' && this.socket && this.socket.readyState === WebSocket.OPEN) {
              try {
                this.socket.send(JSON.stringify({
                  type: 'ping_report',
                  ping_ms: this.lastPingLatency
                }));
              } catch (_) {}
            }
          }
          if (data.type) {
            this.emit(data.type, data);
            this.emit('*', data);
          }
        } catch (e) {
          console.error('WS Parse Error:', e);
        }
      };

      this.socket.onclose = () => {
        this.isConnected = false;
        this.stopHeartbeat();
        this.stopTabStatusMonitor();
        this.emit('connection_change', { connected: false });
        if (!this.isExplicitlyClosed) {
          this.scheduleReconnect();
        }
      };

      this.socket.onerror = (err) => {
        console.warn('WS error:', err);
      };
    } catch (e) {
      console.error('Failed to create WebSocket:', e);
      this.scheduleReconnect();
    }
  }

  send(data: any) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify(data));
      } catch (err) {
        console.error('Error sending WS message:', err);
        this.messageQueue.push(data);
      }
    } else {
      this.messageQueue.push(data);
    }
  }

  on(eventType: string, handler: EventHandler) {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType)!.add(handler);
    return () => this.off(eventType, handler);
  }

  off(eventType: string, handler: EventHandler) {
    if (this.listeners.has(eventType)) {
      this.listeners.get(eventType)!.delete(handler);
    }
  }

  private emit(eventType: string, data: any) {
    if (this.listeners.has(eventType)) {
      this.listeners.get(eventType)!.forEach((handler) => {
        try {
          handler(data);
        } catch (err) {
          console.error(`Error in WS event handler for ${eventType}:`, err);
        }
      });
    }
  }

  private startTabStatusMonitor() {
    this.stopTabStatusMonitor();
    if (this.role !== 'student') return;

    let lastStatus: 'focused' | 'blurred' = document.hidden ? 'blurred' : 'focused';
    let blurTimer: any = null;

    const sendStatus = (status: 'focused' | 'blurred') => {
      if (status !== lastStatus) {
        lastStatus = status;
        this.send({ type: 'tab_status', status });
      }
    };

    const onVisibilityChange = () => {
      // 1. If tab is completely hidden (switched tabs, minimized window): IMMEDIATE BLUR
      if (document.hidden || document.visibilityState === 'hidden') {
        if (blurTimer) {
          clearTimeout(blurTimer);
          blurTimer = null;
        }
        sendStatus('blurred');
      } else {
        // Tab is visible: IMMEDIATE FOCUS & FORCE SEND
        if (blurTimer) {
          clearTimeout(blurTimer);
          blurTimer = null;
        }
        lastStatus = 'focused';
        this.send({ type: 'tab_status', status: 'focused' });
      }
    };

    const onBlur = () => {
      // If the tab is actually hidden, visibilitychange handles it immediately.
      if (document.hidden || document.visibilityState === 'hidden') {
        sendStatus('blurred');
        return;
      }

      // If activeElement is an IFRAME (e.g. student clicking inside the Turtle Canvas sandbox),
      // they are actively interacting inside the application, NOT leaving the tab.
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'IFRAME' || activeEl.closest?.('iframe'))) {
        return;
      }

      // If tab is still visible on screen, window blur might be an internal action or transient focus change.
      // Debounce for 2500ms to confirm the student genuinely switched away to another application.
      if (!blurTimer) {
        blurTimer = setTimeout(() => {
          blurTimer = null;
          if (document.hidden || document.visibilityState === 'hidden') {
            sendStatus('blurred');
            return;
          }
          const currActive = document.activeElement;
          if (currActive && (currActive.tagName === 'IFRAME' || currActive.closest?.('iframe'))) {
            return;
          }
          if (!document.hasFocus()) {
            sendStatus('blurred');
          }
        }, 2500);
      }
    };

    const onFocus = () => {
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (!document.hidden) {
        sendStatus('focused');
      }
    };

    const onUserInteraction = () => {
      // Any click, tap, scroll, or keystroke proves the student is actively interacting INSIDE this tab
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      if (!document.hidden && lastStatus !== 'focused') {
        sendStatus('focused');
      }
    };

    const onWindowMessage = (e: MessageEvent) => {
      // Receive interaction events from runner-sandbox iframe
      if (e.data && (e.data.type === 'sandbox_interaction' || e.data.type === 'sandbox_security_action')) {
        onUserInteraction();
      }
    };

    // 2-Second Proactive Real-Time Health Check (guarantees recovery even if event was missed)
    const checkRealTabStatus = () => {
      const isHidden = document.hidden || document.visibilityState === 'hidden';
      const hasFocus = document.hasFocus();
      const activeEl = document.activeElement;
      const isIframe = !!(activeEl && (activeEl.tagName === 'IFRAME' || activeEl.closest?.('iframe')));

      if (isHidden) {
        sendStatus('blurred');
      } else if (hasFocus || isIframe) {
        sendStatus('focused');
      }
    };
    const periodicTimer = setInterval(checkRealTabStatus, 2000);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pointerdown', onUserInteraction, { capture: true, passive: true });
    window.addEventListener('keydown', onUserInteraction, { capture: true, passive: true });
    window.addEventListener('wheel', onUserInteraction, { capture: true, passive: true });
    window.addEventListener('message', onWindowMessage);

    // Initial report immediately
    this.send({ type: 'tab_status', status: lastStatus });

    this.tabListenerCleanup = () => {
      clearInterval(periodicTimer);
      if (blurTimer) {
        clearTimeout(blurTimer);
        blurTimer = null;
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pointerdown', onUserInteraction, { capture: true } as any);
      window.removeEventListener('keydown', onUserInteraction, { capture: true } as any);
      window.removeEventListener('wheel', onUserInteraction, { capture: true } as any);
      window.removeEventListener('message', onWindowMessage);
      this.tabListenerCleanup = null;
    };
  }

  private stopTabStatusMonitor() {
    if (this.tabListenerCleanup) {
      this.tabListenerCleanup();
    }
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    
    const doPing = () => {
      if (this.socket && this.socket.readyState === WebSocket.OPEN) {
        this.lastPingSentTime = performance.now();
        const isHidden = document.hidden || document.visibilityState === 'hidden';
        const activeEl = document.activeElement;
        const isIframe = !!(activeEl && (activeEl.tagName === 'IFRAME' || activeEl.closest?.('iframe')));
        const currentTabStatus = isHidden ? 'blurred' : ((document.hasFocus() || isIframe) ? 'focused' : undefined);

        this.socket.send(JSON.stringify({
          type: 'ping',
          tab_status: this.role === 'student' ? currentTabStatus : undefined,
          ping_ms: this.lastPingLatency > 0 ? this.lastPingLatency : undefined
        }));
      }
    };

    // Send immediate ping on connection start
    doPing();

    // 1. Regular 3s ping for active foreground tab
    this.heartbeatInterval = setInterval(doPing, 3000);

    // 2. Un-throttled Web Worker timer (15s) so background tabs NEVER drop Cloudflare connection (100s timeout)
    this.workerHeartbeat = createBackgroundHeartbeatWorker(doPing, 15000);

    // Periodic device environment sync (every 30s & on resize) for student session
    let diagInterval: any = null;
    let resizeCleanup: any = null;
    if (this.role === 'student') {
      const syncEnv = async () => {
        try {
          const { collectDeviceEnvironment } = await import('../utils/deviceInfo');
          const env = await collectDeviceEnvironment();
          this.send({ type: 'device_diagnostics', device_info: env });
        } catch (_) {}
      };

      diagInterval = setInterval(syncEnv, 30000);
      window.addEventListener('resize', syncEnv);
      resizeCleanup = () => {
        window.removeEventListener('resize', syncEnv);
        if (diagInterval) clearInterval(diagInterval);
      };
    }

    // When tab becomes active after backgrounding, immediately ping & verify connection health
    const onVisibilityOrFocus = () => {
      const isVisible = document.visibilityState === 'visible' || document.hasFocus();
      if (isVisible) {
        if (!this.socket || this.socket.readyState === WebSocket.CLOSED || this.socket.readyState === WebSocket.CLOSING) {
          console.warn('[WS] Tab regained focus/visibility with closed socket. Immediate auto-reconnect...');
          this.reconnect();
        } else if (this.socket.readyState === WebSocket.OPEN) {
          doPing();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    const prevStop = this.stopHeartbeat.bind(this);
    this.stopHeartbeat = () => {
      if (resizeCleanup) resizeCleanup();
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      if (this.workerHeartbeat) {
        this.workerHeartbeat.stop();
        this.workerHeartbeat = null;
      }
      if (this.heartbeatInterval) {
        clearInterval(this.heartbeatInterval);
        this.heartbeatInterval = null;
      }
      this.stopHeartbeat = prevStop;
    };
  }

  private stopHeartbeat() {
    if (this.workerHeartbeat) {
      this.workerHeartbeat.stop();
      this.workerHeartbeat = null;
    }
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.reconnectTimeout = setTimeout(() => {
      if (!this.isExplicitlyClosed) {
        this.reconnect();
      }
    }, 2000);
  }

  disconnect() {
    this.isExplicitlyClosed = true;
    this.stopHeartbeat();
    this.stopTabStatusMonitor();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    if (this.socket) {
      try {
        this.socket.close();
      } catch (_) {}
      this.socket = null;
    }
    this.isConnected = false;
  }

  reconnect() {
    let token = this.token;
    let role = this.role;
    if (!token) {
      const adminToken = sessionStorage.getItem('turtle_admin_token');
      if (adminToken) {
        token = adminToken;
        role = 'admin';
      } else {
        const studentToken = sessionStorage.getItem('turtle_student_session');
        if (studentToken) {
          token = studentToken;
          role = 'student';
        }
      }
    }
    if (token) {
      this.isExplicitlyClosed = false;
      this.connect(token, role);
    }
  }
}

export const wsService = new WebSocketService();
