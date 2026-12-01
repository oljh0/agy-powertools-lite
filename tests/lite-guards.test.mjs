import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  DEFAULT_SETTINGS,
  LITE_LOCKED_SETTINGS,
  createSettingsStore,
  exportSettingsPayload,
  normalizeSettings,
  sanitizeImportedSettings
} from '../lib/settings.mjs';
import { collectPackage } from '../lib/package.mjs';
import { nativeSource, startNativeIntegration, swarmI18nSource } from '../lib/native-host.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

test('mcp_config.json disables external MCP servers in Lite build', () => {
  const cfg = JSON.parse(readFileSync(join(repoRoot, 'mcp_config.json'), 'utf8'));
  assert.deepEqual(cfg, { mcpServers: {} });
});

test('project.json points to oljh0/agy-powertools-lite', () => {
  const proj = JSON.parse(readFileSync(join(repoRoot, 'project.json'), 'utf8'));
  assert.equal(proj.name, 'Agy Powertools Lite');
  assert.equal(proj.githubUrl, 'https://github.com/oljh0/agy-powertools-lite');
});

test('LITE_LOCKED_SETTINGS cannot be enabled via normalizeSettings, store.set, disk edit, or import', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-lite-settings-'));
  try {
    const attemptEnable = {
      multiAccount: true,
      accountSwitcher: true,
      autoSwitchAccount: true,
      stageUpdates: true,
      efficientIO: true,
      contextLimit: 500000,
      autoAllow: true,
      syncEnabled: true,
      syncDir: '/tmp/sync',
      syncSshHosts: 'host1',
      syncPrivacyMode: true,
      autoCheckUpdates: true,
      autoInstallUpdates: true,
      betaThinkingTranslate: true,
      betaActivityTranslate: true,
      betaSidebarTitleTranslate: true,
      betaComposerPredict: true,
      betaAiModel: 'p1::m1',
      betaAiTranslateModel: 'p1::m1',
      betaAiPredictModel: 'p1::m1',
      externalSubagents: true,
      externalWorkerTarget: 'codex::o3',
      externalCodexEffort: 'high'
    };

    const normalized = normalizeSettings(attemptEnable);
    for (const [k, v] of Object.entries(LITE_LOCKED_SETTINGS)) {
      assert.equal(normalized[k], v, `normalizeSettings must lock ${k}=${JSON.stringify(v)}`);
    }

    const store = createSettingsStore(dir);
    const saved = store.set(attemptEnable);
    for (const [k, v] of Object.entries(LITE_LOCKED_SETTINGS)) {
      assert.equal(saved[k], v, `store.set must lock ${k}=${JSON.stringify(v)}`);
    }

    // Even a hand-edited settings.json on disk is forced back to locked values on read.
    writeFileSync(join(dir, 'settings.json'), JSON.stringify(attemptEnable), 'utf8');
    const reloaded = store.get();
    for (const [k, v] of Object.entries(LITE_LOCKED_SETTINGS)) {
      assert.equal(reloaded[k], v, `store.get must lock ${k}=${JSON.stringify(v)}`);
    }

    // Import skips locked keys and preserves reversible low-risk toggles.
    const imported = sanitizeImportedSettings({
      format: 'agy-powertools-settings',
      schemaVersion: 1,
      settings: {
        ...attemptEnable,
        nativeI18n: false,
        customFontEnabled: false,
        composerFileDrop: false,
        compact: false,
        sessionSearch: false,
        responseBranch: false,
        messageEdit: false,
        fileContextMenu: false,
        sidebarFolderDrop: false,
        customCssEnabled: true
      }
    });
    for (const k of Object.keys(LITE_LOCKED_SETTINGS)) {
      assert.equal(Object.hasOwn(imported.patch, k), false, `import must skip locked key ${k}`);
    }
    assert.equal(imported.patch.nativeI18n, false);
    assert.equal(imported.patch.customFontEnabled, false);
    assert.equal(imported.patch.composerFileDrop, false);

    // Export preserves reversible low-risk toggles and excludes locked keys.
    const exported = exportSettingsPayload(store.set({
      nativeI18n: false,
      customFontEnabled: false,
      composerFileDrop: false
    }));
    assert.equal(exported.settings.nativeI18n, false);
    assert.equal(exported.settings.customFontEnabled, false);
    assert.equal(exported.settings.composerFileDrop, false);
    for (const k of Object.keys(LITE_LOCKED_SETTINGS)) {
      assert.equal(Object.hasOwn(exported.settings, k), false, `export must omit locked key ${k}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('reversible low-risk settings default to enabled and toggle cleanly back and forth', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-lite-toggles-'));
  try {
    const store = createSettingsStore(dir);
    assert.equal(DEFAULT_SETTINGS.nativeI18n, true);
    assert.equal(DEFAULT_SETTINGS.customFontEnabled, true);
    assert.equal(DEFAULT_SETTINGS.composerFileDrop, true);

    store.set({
      nativeI18n: false,
      customFontEnabled: false,
      customFont: 'Microsoft YaHei',
      customFontWeight: 500,
      composerFileDrop: false,
      compact: false,
      sessionSearch: false,
      responseBranch: false,
      messageEdit: false,
      fileContextMenu: false,
      sidebarFolderDrop: false
    });
    const disabled = store.get();
    assert.equal(disabled.nativeI18n, false);
    assert.equal(disabled.customFontEnabled, false);
    assert.equal(disabled.customFont, 'Microsoft YaHei');
    assert.equal(disabled.customFontWeight, 500);
    assert.equal(disabled.composerFileDrop, false);

    store.set({
      nativeI18n: true,
      customFontEnabled: true,
      composerFileDrop: true,
      compact: true,
      sessionSearch: true,
      responseBranch: true,
      messageEdit: true,
      fileContextMenu: true,
      sidebarFolderDrop: true
    });
    const restored = store.get();
    assert.equal(restored.nativeI18n, true);
    assert.equal(restored.customFontEnabled, true);
    assert.equal(restored.customFont, 'Microsoft YaHei');
    assert.equal(restored.customFontWeight, 500);
    assert.equal(restored.composerFileDrop, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('native-client never hooks resolve or mutates cascadeConfig and restores sendUserCascadeMessage when messageEdit is disabled', async () => {
  const code = readFileSync(join(repoRoot, 'lib', 'native-client.js'), 'utf8');
  const sentPayloads = [];
  const originalSend = async function (payload) {
    sentPayloads.push(payload);
    return { ok: true };
  };
  const mockService = {
    sendUserCascadeMessage: originalSend,
    forkConversation: async () => ({})
  };
  const originalResolve = x => ({ ...x, untouched: true });
  const providerEl = {
    __reactFiber$test: {
      tag: 10,
      memoizedProps: { value: mockService },
      return: null
    }
  };
  const sandbox = {
    location: { origin: 'https://127.0.0.1:443', pathname: '/c/conv-1' },
    document: {
      body: providerEl,
      querySelector: () => providerEl,
      querySelectorAll: () => []
    },
    __resolveFn: originalResolve,
    __agyNativeBindings: { names: { resolve: '__resolveFn', segment: '__segFn', menu: '__menuFn', sidebarItems: '__sbFn' } },
    __agyPowertools: null,
    __agyBundleHash: 'test-hash',
    console
  };
  sandbox.globalThis = sandbox;
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(`(function({I,tc,Wb,VD,HU,YF,IJ,LN,MUa,Gy,Shd,createProjectMsg}){\n${code}\n})({I:{},tc:x=>x,Wb:(_,x)=>x});`, sandbox);

  const adapter = sandbox.__agyNativeAdapter;
  assert.ok(adapter, 'adapter should initialize');
  // Attempting to enable request overrides does nothing and never replaces resolve.
  adapter.setContextLimit(500000);
  adapter.setStageUpdates(true);
  adapter.setEfficientIO(true);
  assert.equal(sandbox.__resolveFn, originalResolve, 'resolve must never be hooked');
  assert.equal(adapter.stageUpdates, false, 'stageUpdates must remain permanently false');

  // Sending a normal message passes payload completely untouched (no cascadeConfig injection).
  const rawPayload = { cascadeId: 'conv-1', items: [{ text: 'hello' }] };
  await mockService.sendUserCascadeMessage(rawPayload);
  assert.equal(sentPayloads.length, 1);
  assert.equal(sentPayloads[0], rawPayload, 'payload must pass through unmodified');

  // Disabling messageEdit restores the original native sendUserCascadeMessage reference.
  adapter.setMessageEdit(false);
  assert.equal(mockService.sendUserCascadeMessage, originalSend, 'disabling messageEdit must restore originalSend');

  // Re-enabling messageEdit restores the wrapper cleanly.
  adapter.setMessageEdit(true);
  assert.notEqual(mockService.sendUserCascadeMessage, originalSend, 're-enabling messageEdit must re-attach wrapper');
  adapter.dispose();
  assert.equal(mockService.sendUserCascadeMessage, originalSend);
});

test('swarmI18nSource respects nativeI18n=false by keeping Swarm UI in native English', () => {
  const disabledSrc = swarmI18nSource({ enabled: true, nativeI18n: false, language: 'zh-CN' });
  assert.match(disabledSrc, /"language":"en"/);
  const enabledSrc = swarmI18nSource({ enabled: true, nativeI18n: true, language: 'zh-CN' });
  assert.match(enabledSrc, /"language":"zh-CN"/);
});

test('native-ui never auto-polls quota and only calls retrieveUserQuotaSummary on explicit manual refresh', () => {
  const uiCode = readFileSync(join(repoRoot, 'lib', 'native-ui.js'), 'utf8');
  assert.match(uiCode, /if\s*\(\s*!manual\s*\)\s*return Promise\.resolve\(\{\s*ok:\s*false,\s*skipped:\s*true,\s*manualOnly:\s*true/);
  assert.doesNotMatch(uiCode, /turnJustFinished[\s\S]{0,120}refreshAccount\(/);
  assert.doesNotMatch(uiCode, /ACCOUNT_POLL_MS[\s\S]{0,160}refreshAccount\(/);
  assert.match(uiCode, /autoAllowController\s*=\s*null;/);
  assert.match(uiCode, /data-manual-empty['"]?\s*:\s*['"]true['"]/);
});

test('collectPackage succeeds on Lite fork repository without missing required files', () => {
  const bundle = collectPackage(repoRoot);
  assert.equal(bundle.id, 'agy-powertools');
  assert.ok(bundle.files.length > 20);
  const mcp = bundle.files.find(f => f.path === 'mcp_config.json');
  assert.ok(mcp);
  assert.deepEqual(JSON.parse(Buffer.from(mcp.data, 'base64').toString('utf8')), { mcpServers: {} });
  // Ensure nativeSource compiles cleanly as valid JS syntax.
  const src = nativeSource('https://127.0.0.1:443', [], { settingsObj: normalizeSettings({}) });
  assert.ok(src.length > 10000);
});

test('startNativeIntegration blocks all B1-locked RPC families while preserving core settings & proxy', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agy-lite-host-'));
  const portFile = join(dir, 'DevToolsActivePort');
  writeFileSync(portFile, '9222\n/devtools/browser/test\n', 'utf8');
  const origin = 'https://127.0.0.1:5000';
  const listeners = new Set();
  const replies = [];
  const mockClient = {
    onEvent(fn) { listeners.add(fn); },
    emit(ev) { return Promise.all([...listeners].map(fn => fn(ev))); },
    socket: { addEventListener() {}, close() {} },
    async send(method, params = {}) {
      if (method === 'Page.getFrameTree') return { frameTree: { frame: { id: 'f1' } } };
      if (method === 'Page.addScriptToEvaluateOnNewDocument') return { identifier: 's1' };
      if (method === 'Runtime.evaluate') {
        const expr = String(params.expression || '');
        if (expr.includes('navigator.userAgent')) {
          return { result: { value: { ua: 'Mozilla/5.0 Antigravity/2.35.0', isHub: true, sshKind: '', sshHost: '', title: 'Antigravity' } } };
        }
        if (expr.includes('globalThis.__agyPowertoolsReceive')) {
          const m = expr.match(/globalThis\.__agyPowertoolsReceive\?\.\((\d+),([\s\S]+)\)$/);
          if (m) replies.push({ id: Number(m[1]), payload: JSON.parse(m[2]) });
          return { result: { value: true } };
        }
        return { result: { value: false } };
      }
      return {};
    }
  };
  const origFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url).includes('/json/list')) {
      return {
        ok: true,
        json: async () => [{ id: 't1', type: 'page', title: 'Antigravity', url: `${origin}/c/conv-1`, webSocketDebuggerUrl: 'ws://127.0.0.1:9222/page/t1' }]
      };
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
  let stop;
  try {
    stop = startNativeIntegration({
      parseSessionData: () => ({ conversationId: 'conv-1', turns: [], requests: [], telemetry: {}, contextWindow: {} }),
      portFile,
      dataDir: dir,
      home: dir,
      onStatus() {},
      connect: async () => mockClient,
      discover: async () => []
    });
    const deadline = Date.now() + 4000;
    while (listeners.size === 0 && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 20));
    }
    assert.ok(listeners.size > 0, 'host should attach to mock CDP client');
    await mockClient.emit({
      method: 'Runtime.executionContextCreated',
      params: { context: { id: 10, origin, auxData: { isDefault: true, frameId: 'f1' } } }
    });
    const rpc = async (id, body) => {
      await mockClient.emit({
        method: 'Runtime.bindingCalled',
        params: { name: '__agyPowertoolsHost', executionContextId: 10, payload: JSON.stringify({ id, ...body }) }
      });
      return replies.find(r => r.id === id)?.payload;
    };

    const acctRes = await rpc(1, { method: 'accounts.list' });
    assert.match(String(acctRes?.error || ''), /禁用/);

    const betaRes = await rpc(2, { method: 'beta.providersList' });
    assert.equal(betaRes?.ok, false);
    assert.equal(betaRes?.code, 'disabled');

    const extRes = await rpc(3, { method: 'external.workers.list' });
    assert.equal(extRes?.ok, false);
    assert.equal(extRes?.code, 'disabled');

    const syncRes = await rpc(4, { method: 'sync.status' });
    assert.equal(syncRes?.ok, false);
    assert.equal(syncRes?.code, 'disabled');

    const allowRes = await rpc(5, { method: 'autoAllow.log', entry: { event: 'approved' } });
    assert.equal(allowRes?.ok, false);
    assert.equal(allowRes?.code, 'disabled');

    const updCheck = await rpc(6, { method: 'update.check' });
    assert.equal(updCheck?.ok, false);
    assert.equal(updCheck?.status, 'disabled');

    const updInstall = await rpc(7, { method: 'update.install', version: '9.9.9' });
    assert.equal(updInstall?.ok, false);
    assert.equal(updInstall?.status, 'disabled');

    // Allowed settings & reversible switches work cleanly while locked keys remain false.
    const setRes = await rpc(8, {
      method: 'settings.set',
      settings: {
        nativeI18n: false,
        customFontEnabled: false,
        composerFileDrop: false,
        composerQuota: true,
        overviewQuota: true,
        multiAccount: true,
        stageUpdates: true,
        autoAllow: true
      }
    });
    assert.equal(setRes.nativeI18n, false);
    assert.equal(setRes.customFontEnabled, false);
    assert.equal(setRes.composerFileDrop, false);
    assert.equal(setRes.composerQuota, true);
    assert.equal(setRes.overviewQuota, true);
    assert.equal(setRes.multiAccount, false);
    assert.equal(setRes.stageUpdates, false);
    assert.equal(setRes.autoAllow, false);
  } finally {
    globalThis.fetch = origFetch;
    await stop?.();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('native-panels hides locked sections/controls, exposes reversible toggles, and wires manual quota refresh', async () => {
  let options = normalizeSettings({ overviewQuota: true, composerQuota: true, customFont: 'Microsoft YaHei', customFontWeight: 500 });
  const changes = [];
  let manualQuotaCalls = 0;
  let states = [], idx = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    Fragment: 'fragment',
    useState(init) {
      const n = idx++;
      if (!(n in states)) states[n] = typeof init === 'function' ? init() : init;
      return [states[n], v => { states[n] = typeof v === 'function' ? v(states[n]) : v; }];
    },
    useEffect() {},
    useLayoutEffect() {},
    useRef: v => ({ current: v }),
    useId: () => 'lite-id',
    useSyncExternalStore: (_, snap) => snap()
  };
  const ctx = vm.createContext({
    React,
    window: {},
    document: { createElement: () => ({ dataset: {} }), head: { append() {} } },
    HC: 'popover', IC: 'trigger', JC: 'content', kT: 'select', lT: 'select-trigger', mT: 'select-menu', nT: 'select-item',
    Uy: 'button', UP: 'row', TP: 'card', VP: 'section', XP: 'switch', dq: 'icon', k0: 'collapsible', Sy: 'tooltip'
  });
  vm.runInContext(readFileSync(join(repoRoot, 'lib', 'native-panels.js'), 'utf8'), ctx);
  const panels = ctx.__agyPanels({
    version: '2.19.4',
    project: { name: 'Agy Powertools Lite', githubUrl: 'https://github.com/oljh0/agy-powertools-lite' },
    options: () => options,
    defaults: DEFAULT_SETTINGS,
    t: v => v,
    settingsError: () => '',
    state: () => null,
    account: () => null,
    accounts: () => null,
    estimates: () => [],
    capabilities: () => ({ plan: 'Pro' }),
    proxyStatus: () => ({ configured: false, active: false, reason: 'disabled' }),
    fontInfo: () => ({ cn: '微软雅黑', weights: [400, 500, 700] }),
    loadLocalFonts: async () => ['Microsoft YaHei'],
    refreshQuota: async () => { manualQuotaCalls++; return { ok: true }; },
    change: async patch => { changes.push(patch); options = normalizeSettings({ ...options, ...patch }); }
  });

  const all = (node, pred) => {
    if (!node || typeof node !== 'object') return [];
    if (Array.isArray(node)) return node.flatMap(n => all(n, pred));
    const extras = [node.props?.rightElement, node.props?.extraContent].filter(Boolean);
    return [...(pred(node) ? [node] : []), ...all(node.children, pred), ...all(extras, pred)];
  };
  const expand = node => {
    if (!node || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map(expand);
    if (typeof node.type === 'function') return expand(node.type({ ...(node.props || {}), children: node.children }));
    return {
      ...node,
      props: {
        ...(node.props || {}),
        ...(node.props?.rightElement ? { rightElement: expand(node.props.rightElement) } : {}),
        ...(node.props?.extraContent ? { extraContent: expand(node.props.extraContent) } : {})
      },
      children: Array.isArray(node.children) ? node.children.map(expand) : node.children
    };
  };
  const byId = (tree, id) => all(tree, n => n.props?.['data-testid'] === id);

  // 1. Settings hides Beta tab & locked rows while exposing nativeI18n and customFontEnabled
  states = []; idx = 0;
  const settingsTree = expand(panels.Settings());
  assert.equal(byId(settingsTree, 'agy-settings-cat-beta').length, 0, 'Beta tab must be hidden');
  assert.equal(byId(settingsTree, 'agy-setting-row-nativeI18n').length, 1, 'nativeI18n toggle must exist');
  assert.equal(byId(settingsTree, 'agy-setting-customFontEnabled').length, 1, 'customFontEnabled toggle must exist');
  assert.equal(byId(settingsTree, 'agy-lite-badge').length, 1, 'About should show Lite B1 badge');
  assert.equal(byId(settingsTree, 'agy-check-update').length, 0, 'In-app update button must be hidden');
  assert.equal(byId(settingsTree, 'agy-setting-multiAccount').length, 0);
  assert.equal(byId(settingsTree, 'agy-setting-stageUpdates').length, 0);
  assert.equal(byId(settingsTree, 'agy-setting-autoAllow').length, 0);

  // Toggle customFontEnabled off -> keeps customFont='Microsoft YaHei'
  byId(settingsTree, 'agy-setting-customFontEnabled')[0].props.onCheckedChange(false);
  assert.equal(options.customFontEnabled, false);
  assert.equal(options.customFont, 'Microsoft YaHei');
  assert.equal(options.customFontWeight, 500);

  // 2. OverviewQuota renders manual refresh trigger even before any quota is fetched
  states = []; idx = 0;
  const ovTree = expand(panels.OverviewQuota());
  const ovRefresh = byId(ovTree, 'agy-overview-quota-refresh');
  assert.equal(ovRefresh.length, 1, 'OverviewQuota should show manual refresh button when empty');
  ovRefresh[0].props.onClick({ stopPropagation() {} });
  assert.equal(manualQuotaCalls, 1, 'clicking OverviewQuota refresh triggers manual quota fetch');
});

