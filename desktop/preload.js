'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld('vpn', {
  getState: call('state:get'),
  login: call('auth:login'),
  register: call('auth:register'),
  logout: call('auth:logout'),
  refreshDevices: call('devices:refresh'),
  bindDevice: call('devices:bind'),
  removeDevice: call('devices:remove'),
  selectDevice: call('devices:select'),
  connect: call('vpn:connect'),
  disconnect: call('vpn:disconnect'),
  copyConfig: call('config:copy'),
  exportConfig: call('config:export'),
  updateSettings: call('settings:update'),
  setLang: call('lang:set'),
  clearLogs: call('logs:clear'),
  openServer: call('shell:open-server'),
  quit: call('app:quit'),
  minimize: call('window:minimize'),
  capture: call('debug:capture'),
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('state:update', listener);
    return () => ipcRenderer.removeListener('state:update', listener);
  },
});
