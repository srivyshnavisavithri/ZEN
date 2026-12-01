const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('zenApi', {
  getState: () => ipcRenderer.invoke('state:get'),
  addTask: (task) => ipcRenderer.invoke('tasks:add', task),
  addTasksBulk: (tasks) => ipcRenderer.invoke('tasks:addBulk', tasks),
  updateTask: (id, patch) => ipcRenderer.invoke('tasks:update', id, patch),
  deleteTask: (id) => ipcRenderer.invoke('tasks:delete', id),
  restoreTask: (task) => ipcRenderer.invoke('tasks:restore', task),
  carryOverYesterday: (targetDate) => ipcRenderer.invoke('tasks:carryOver', targetDate),
  applyOperations: (ops) => ipcRenderer.invoke('tasks:applyOps', ops),
  addCategory: (category) => ipcRenderer.invoke('categories:add', category),
  deleteCategory: (name) => ipcRenderer.invoke('categories:delete', name),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  uploadKeyFile: () => ipcRenderer.invoke('settings:uploadKeyFile'),
  exportPlans: () => ipcRenderer.invoke('plans:export'),
  importPlans: () => ipcRenderer.invoke('plans:import'),

  // Window / Widget controls
  toggleWidget: () => ipcRenderer.invoke('window:toggleWidget'),
  hideWidget: () => ipcRenderer.invoke('window:hideWidget'),
  openMainWindow: () => ipcRenderer.invoke('window:openMain'),

  // AI (executed strictly in main process)
  testAiConnection: (override) => ipcRenderer.invoke('ai:test', override),
  aiAutoSplit: (payload) => ipcRenderer.invoke('ai:autoSplit', payload),
  aiPlanOperations: (payload) => ipcRenderer.invoke('ai:planOps', payload),

  // State sync subscription
  onStateUpdated: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('state:updated', handler);
    return () => ipcRenderer.removeListener('state:updated', handler);
  }
});

