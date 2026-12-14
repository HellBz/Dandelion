import type { MultiFileApi } from '@shared/types';

declare global {
  interface Window {
    multifile: MultiFileApi;
    mfInteractions: {
      provideInput(runId: string, value: string): Promise<void>;
      confirm(runId: string, mode?: 'click' | 'skip'): Promise<void>;
      onInputRequest(cb: (data: { runId: string; promptLabel: string }) => void): () => void;
      onConfirmRequest(cb: (data: { runId: string; message: string }) => void): () => void;
    };
  }
}

export {};
