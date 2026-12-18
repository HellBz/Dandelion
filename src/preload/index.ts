import { contextBridge, ipcRenderer } from 'electron';
import type { MultiFileApi, PublishRun, RecorderEvent } from '@shared/types';

/**
 * Typisierte Bridge: Renderer ruft api.* auf, IPC geht an Main.
 * Alle Methoden liefern { ok, data } bzw. { ok: false, error }.
 */

async function invoke<T>(method: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(`api:${method}`, ...args)) as
    | { ok: true; data: T }
    | { ok: false; error: string };
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

const api: MultiFileApi = {
  listSites: () => invoke('listSites'),
  createSite: (input) => invoke('createSite', input),
  updateSite: (site) => invoke('updateSite', site),
  deleteSite: (siteId) => invoke('deleteSite', siteId),

  saveFlow: (siteId, flow) => invoke('saveFlow', siteId, flow),
  deleteFlow: (siteId, flowId) => invoke('deleteFlow', siteId, flowId),

  listForms: () => invoke('listForms'),
  createForm: (input) => invoke('createForm', input),
  updateForm: (form) => invoke('updateForm', form),
  deleteForm: (formId) => invoke('deleteForm', formId),

  listDatasets: () => invoke('listDatasets'),
  createDataset: (input) => invoke('createDataset', input),
  updateDataset: (dataset) => invoke('updateDataset', dataset),
  deleteDataset: (datasetId) => invoke('deleteDataset', datasetId),
  importFiles: (datasetId, kind) => invoke('importFiles', datasetId, kind),
  getFileDataUrl: (datasetId, file) => invoke('getFileDataUrl', datasetId, file),
  removeFile: (datasetId, file) => invoke('removeFile', datasetId, file),
  openDatasetFolder: (datasetId) => invoke('openDatasetFolder', datasetId),

  listLogins: (siteId) => invoke('listLogins', siteId),
  createLogin: (siteId, input) => invoke('createLogin', siteId, input),
  renameLogin: (loginId, name) => invoke('renameLogin', loginId, name),
  deleteLogin: (loginId) => invoke('deleteLogin', loginId),

  openLogin: (siteId, loginId) => invoke('openLogin', siteId, loginId),
  closeBrowser: (siteId, loginId) => invoke('closeBrowser', siteId, loginId),
  sessionStatus: (siteId, loginId) => invoke('sessionStatus', siteId, loginId),
  readSessionData: (siteId, loginId) => invoke('readSessionData', siteId, loginId),
  previewSessionKeys: (siteId, loginId) => invoke('previewSessionKeys', siteId, loginId),

  startRecording: (siteId, startUrl, loginId) => invoke('startRecording', siteId, startUrl, loginId),
  stopRecording: (siteId, loginId) => invoke('stopRecording', siteId, loginId),

  pickElement: (siteId, url, loginId) => invoke('pickElement', siteId, url, loginId),

  runFlow: (datasetId, siteId, flowId, opts) => invoke('runFlow', datasetId, siteId, flowId, opts),
  abortRun: (runId) => invoke('abortRun', runId),

  listRuns: () => invoke('listRuns'),
  deleteRun: (runId) => invoke('deleteRun', runId),

  getSettings: () => invoke('getSettings'),
  updateSettings: (patch) => invoke('updateSettings', patch),
  regenerateApiKey: () => invoke('regenerateApiKey'),
  getServerStatus: () => invoke('getServerStatus'),
  sendTestNotification: (service) => invoke('sendTestNotification', service),

  listSecrets: () => invoke('listSecrets'),
  setSecret: (name, value) => invoke('setSecret', name, value),
  deleteSecret: (name) => invoke('deleteSecret', name),

  getAutostartStatus: () => invoke('getAutostartStatus'),
  setAutostartEnabled: (enabled) => invoke('setAutostartEnabled', enabled),

  listSchedulerJobs: () => invoke('listSchedulerJobs'),
  createSchedulerJob: (input) => invoke('createSchedulerJob', input),
  updateSchedulerJob: (job) => invoke('updateSchedulerJob', job),
  deleteSchedulerJob: (jobId) => invoke('deleteSchedulerJob', jobId),
  runSchedulerJobNow: (jobId) => invoke('runSchedulerJobNow', jobId),

  listCustomLanguages: () => invoke('listCustomLanguages'),
  saveCustomLanguage: (language) => invoke('saveCustomLanguage', language),
  deleteCustomLanguage: (code) => invoke('deleteCustomLanguage', code),
  exportLanguagePackage: (input) => invoke('exportLanguagePackage', input),
  pickLanguagePackageFile: (title) => invoke('pickLanguagePackageFile', title),

  exportSite: (siteId) => invoke('exportSite', siteId),
  exportForm: (formId) => invoke('exportForm', formId),
  importCreation: () => invoke('importCreation'),

  openExternal: (url) => invoke('openExternal', url),

  onRunUpdate: (cb) => {
    const handler = (_e: unknown, run: PublishRun) => cb(run);
    ipcRenderer.on('run:update', handler);
    return () => ipcRenderer.removeListener('run:update', handler);
  },
  onRecorderEvent: (cb) => {
    const handler = (_e: unknown, siteId: string, loginId: string, ev: RecorderEvent) => cb(siteId, loginId, ev);
    ipcRenderer.on('recorder:event', handler);
    return () => ipcRenderer.removeListener('recorder:event', handler);
  },
};

const interactions = {
  provideInput: (runId: string, value: string) =>
    ipcRenderer.invoke('run:provideInput', runId, value),
  confirm: (runId: string, mode?: 'click' | 'skip') => ipcRenderer.invoke('run:confirm', runId, mode),
  onInputRequest: (cb: (data: { runId: string; promptLabel: string }) => void) => {
    const handler = (_e: unknown, data: { runId: string; promptLabel: string }) => cb(data);
    ipcRenderer.on('run:inputRequest', handler);
    return () => ipcRenderer.removeListener('run:inputRequest', handler);
  },
  onConfirmRequest: (cb: (data: { runId: string; message: string }) => void) => {
    const handler = (_e: unknown, data: { runId: string; message: string }) => cb(data);
    ipcRenderer.on('run:confirmRequest', handler);
    return () => ipcRenderer.removeListener('run:confirmRequest', handler);
  },
};

contextBridge.exposeInMainWorld('multifile', api);
contextBridge.exposeInMainWorld('mfInteractions', interactions);

export type { MultiFileApi };
