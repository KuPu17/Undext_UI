export interface OrchestratorConfig {
  orchestrator_url: string;
  target_app?: string;
}

export interface SuggestionItem {
  id: string;
  text: string;
}

export type OrchestratorEvent =
  | { type: 'transcript.partial'; text: string }
  | { type: 'transcript.commit'; text: string }
  | { type: 'suggestion.show'; items: SuggestionItem[] }
  | { type: 'session.final_prompt'; text: string; format?: string }
  | { type: 'error'; message: string }
  | { type: 'session.closed'; reason?: string };

const DEFAULT_URL = 'ws://127.0.0.1:8000/ws/session';

export class OrchestratorClient {
  private ws: WebSocket | null = null;
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private onEvent: ((ev: OrchestratorEvent) => void) | null = null;

  constructor(private url: string = DEFAULT_URL) {}

  connect(sessionId: string, onEvent: (ev: OrchestratorEvent) => void, targetApp = 'chatgpt') {
    this.onEvent = onEvent;
    this.ws = new WebSocket(this.url);
    this.ws.binaryType = 'arraybuffer';

    this.ws.onopen = () => {
      this.ws?.send(JSON.stringify({
        type: 'session.start',
        session_id: sessionId,
        target_app: targetApp,
        locale: 'en',
      }));
      this.startMic().catch((err) => {
        console.error('[orchestrator] mic failed:', err);
        onEvent({ type: 'error', message: String(err) });
      });
    };

    this.ws.onmessage = (msg) => {
      if (typeof msg.data !== 'string') return;
      try {
        const parsed = JSON.parse(msg.data) as OrchestratorEvent;
        onEvent(parsed);
      } catch {
        console.warn('[orchestrator] bad JSON:', msg.data);
      }
    };

    this.ws.onerror = () => {
      onEvent({ type: 'error', message: 'WebSocket error' });
    };

    this.ws.onclose = () => {
      this.stopMic();
    };
  }

  private async startMic() {
    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
      video: false,
    });

    this.audioCtx = new AudioContext({ sampleRate: 16000 });
    const source = this.audioCtx.createMediaStreamSource(this.mediaStream);
    this.processor = this.audioCtx.createScriptProcessor(4096, 1, 1);

    this.processor.onaudioprocess = (e) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const input = e.inputBuffer.getChannelData(0);
      const pcm = float32ToInt16(input);
      this.ws.send(pcm.buffer);
    };

    source.connect(this.processor);
    this.processor.connect(this.audioCtx.destination);
  }

  private stopMic() {
    this.processor?.disconnect();
    this.processor = null;
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.mediaStream = null;
  }

  endSession() {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'session.end' }));
    }
  }

  abandonSession() {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'session.abandon' }));
    }
    this.disconnect();
  }

  disconnect() {
    this.stopMic();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.onEvent = null;
  }
}

function float32ToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

let client: OrchestratorClient | null = null;

export function getOrchestratorClient(url?: string): OrchestratorClient {
  if (!client) {
    client = new OrchestratorClient(url ?? DEFAULT_URL);
  }
  return client;
}

export function resetOrchestratorClient() {
  client?.disconnect();
  client = null;
}
