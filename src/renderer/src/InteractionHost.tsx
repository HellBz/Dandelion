import React, { useEffect, useState } from 'react';
import { Modal, Field } from './components';

/**
 * App-weite Dialoge für laufende Automationen:
 *  - Eingabeaufforderungen (prompt-Schritte)
 *  - Bestätigungen (manueller Submit)
 * Diese tauchen auf, egal in welcher Ansicht der Nutzer gerade ist.
 */
export function InteractionHost() {
  const [inputReq, setInputReq] = useState<{ runId: string; promptLabel: string } | null>(null);
  const [confirmReq, setConfirmReq] = useState<{ runId: string; message: string } | null>(null);
  const [inputValue, setInputValue] = useState('');

  useEffect(() => {
    const offInput = window.mfInteractions.onInputRequest((data) => {
      setInputValue('');
      setInputReq(data);
    });
    const offConfirm = window.mfInteractions.onConfirmRequest((data) => {
      setConfirmReq(data);
    });
    return () => {
      offInput();
      offConfirm();
    };
  }, []);

  return (
    <>
      {inputReq && (
        <Modal
          title="Eingabe benötigt"
          onClose={() => {
            window.mfInteractions.provideInput(inputReq.runId, '');
            setInputReq(null);
          }}
          footer={
            <button
              className="btn primary"
              onClick={() => {
                window.mfInteractions.provideInput(inputReq.runId, inputValue);
                setInputReq(null);
              }}
            >
              Übernehmen
            </button>
          }
        >
          <Field label={inputReq.promptLabel}>
            <input
              className="input"
              autoFocus
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  window.mfInteractions.provideInput(inputReq.runId, inputValue);
                  setInputReq(null);
                }
              }}
            />
          </Field>
        </Modal>
      )}
      {confirmReq && (
        <Modal
          title="Bestätigung benötigt"
          onClose={() => {
            window.mfInteractions.confirm(confirmReq.runId);
            setConfirmReq(null);
          }}
          footer={
            <button
              className="btn primary"
              onClick={() => {
                window.mfInteractions.confirm(confirmReq.runId);
                setConfirmReq(null);
              }}
            >
              Jetzt klicken / Fortfahren
            </button>
          }
        >
          <p>{confirmReq.message}</p>
          <p className="muted mt-8" style={{ fontSize: 13 }}>
            Das Browser-Fenster bleibt offen – du kannst dort auch selbst weiterarbeiten.
          </p>
        </Modal>
      )}
    </>
  );
}
