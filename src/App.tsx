import { useCallback, useEffect, useState } from 'react';
import type { AuthUser, DiagnosticItem, ServerLogItem, SolutionNode, WorkerHealthResponse } from '../shared/types';
import {
  fetchAuthMe,
  fetchServerLogs,
  fetchSolution,
  fetchWorkerHealth,
  logoutAccount,
  runConsoleCommand,
  triggerBuild,
} from './services/workerApi';
import { TopTitleAndMenuBar, type VsTheme } from './components/TopTitleAndMenuBar';
import { StandardToolbar } from './components/StandardToolbar';
import { LeftToolDock, type LeftTab } from './components/LeftToolDock';
import { EditorWell, type OpenDocumentTab } from './components/EditorWell';
import { SolutionExplorer } from './components/SolutionExplorer';
import { PropertiesWindow } from './components/PropertiesWindow';
import { BottomToolDock, type BottomTab } from './components/BottomToolDock';
import { StatusBar } from './components/StatusBar';
import { AuthModal } from './components/AuthModal';
import { NotificationCenter, type IdeNotification } from './components/NotificationCenter';
import { QuickOpenModal } from './components/QuickOpenModal';
import { getQueryParam, setQueryParams } from './utils/urlState';
import { registerAveroWebMcpTools } from './utils/webmcp';
import { useUiMode } from './utils/uiMode';
import { formatTextForUiMode } from './utils/stealthText';

const OPEN_TABS_STORAGE_KEY = 'averoverse_open_tabs_v1';

/**
 * @file src/App.tsx
 * @brief Main Visual Studio 2026 Fluent Shell orchestrating all tool windows, auto-hide strips, and Worker APIs.
 */

/**
 * @brief Recursively searches a SolutionNode tree for the first node matching a predicate.
 * @param node Root node to search from.
 * @param predicate Predicate function to test each node.
 * @return Matching SolutionNode or null.
 */
export function findNode(
  node: SolutionNode | null,
  predicate: (item: SolutionNode) => boolean,
): SolutionNode | null {
  if (!node) return null;
  if (predicate(node)) return node;
  for (const child of node.children ?? []) {
    const found = findNode(child, predicate);
    if (found) return found;
  }
  return null;
}

/**
 * @brief Root React component rendering the Visual Studio 2026 IDE shell.
 * @return Full-viewport IDE layout.
 */
export default function App() {
  const { uiMode, isStealth, toggleUiMode } = useUiMode();
  const fmtUi = useCallback((text: string) => formatTextForUiMode(text, uiMode), [uiMode]);
  const [theme, setTheme] = useState<VsTheme>(() => {
    const val = getQueryParam('theme');
    return val === 'vs2026-dark' || val === 'vs2026-tinted' || val === 'vs2026-light'
      ? val
      : 'vs2026-dark';
  });
  const [solutionName, setSolutionName] = useState('AveroVerse');
  const [solutionRoot, setSolutionRoot] = useState<SolutionNode | null>(null);
  const [selectedNode, setSelectedNode] = useState<SolutionNode | null>(null);
  const [configurations, setConfigurations] = useState<string[]>(['Debug', 'Release']);
  const [platforms, setPlatforms] = useState<string[]>(['Any CPU', 'x64', 'ARM64']);
  const [selectedConfig, setSelectedConfig] = useState('Debug');
  const [selectedPlatform, setSelectedPlatform] = useState('Any CPU');

  const [tabs, setTabs] = useState<OpenDocumentTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);

  const [leftTab, setLeftTab] = useState<LeftTab>(() => {
    const val = getQueryParam('left');
    return val === 'toolbox' || val === 'server' || val === 'git' ? val : 'server';
  });
  const [leftDockOpen, setLeftDockOpen] = useState(true);
  const [rightDockOpen, setRightDockOpen] = useState(true);
  const [bottomTab, setBottomTab] = useState<BottomTab>(() => {
    const val = getQueryParam('bottom');
    return val === 'errors' || val === 'output' || val === 'console' ? val : 'output';
  });
  const [bottomDockOpen, setBottomDockOpen] = useState<boolean>(
    () => getQueryParam('bottomOpen') === '1',
  );
  const [diagnostics, setDiagnostics] = useState<DiagnosticItem[]>([]);
  const [outputLines, setOutputLines] = useState<string[]>([
    'Visual Studio 2026 (18.0) Fluent Shell initialized.',
    'Connected to Cloudflare Worker backend (/api/*).',
  ]);
  const [consoleLines, setConsoleLines] = useState<string[]>([
    'Package Manager Console Host Version 18.0.0',
    "Type 'Help' to list available Worker & Solution commands.",
  ]);

  const [workerHealth, setWorkerHealth] = useState<WorkerHealthResponse | null>(null);
  const [statusText, setStatusText] = useState('Ready');
  const [isBuilding, setIsBuilding] = useState(false);
  const [isDebugging, setIsDebugging] = useState(false);
  const [cursorPos, setCursorPos] = useState<[number, number]>([1, 1]);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [toasts, setToasts] = useState<IdeNotification[]>([]);
  const [notifications, setNotifications] = useState<IdeNotification[]>([]);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [quickOpenOpen, setQuickOpenOpen] = useState(false);
  const [serverLogs, setServerLogs] = useState<ServerLogItem[]>([]);

  /**
   * @brief Applies the selected DaisyUI theme to the document root.
   */
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  /**
   * @brief Persists open editor tab IDs to localStorage so workspace tabs survive page reloads.
   */
  useEffect(() => {
    if (tabs.length === 0) return;
    try {
      localStorage.setItem(OPEN_TABS_STORAGE_KEY, JSON.stringify(tabs.map((t) => t.id)));
    } catch {
      // Ignore storage quota errors
    }
  }, [tabs]);

  /**
   * @brief Opens a file node in the Editor Well or focuses it if already open.
   * @param node File node to open.
   */
  const openFileNode = useCallback((node: SolutionNode) => {
    if (node.kind !== 'file') return;
    setTabs((prev) => {
      if (prev.some((t) => t.id === node.id)) {
        return prev;
      }
      return [
        ...prev,
        {
          id: node.id,
          name: node.name,
          path: node.path,
          language: node.language,
          content: node.content ?? '',
          dirty: false,
        },
      ];
    });
    setActiveTabId(node.id);
    setCursorPos([1, 1]);
  }, []);

  /**
   * @brief Loads solution tree and worker health from the Cloudflare Worker API, restoring persisted tabs.
   */
  const loadWorkspaceData = useCallback(async () => {
    try {
      const [sol, health, auth] = await Promise.all([
        fetchSolution(),
        fetchWorkerHealth(),
        fetchAuthMe(),
      ]);
      setSolutionName(sol.solutionName);
      setSolutionRoot(sol.root);
      setSelectedNode(sol.root);
      setConfigurations(sol.configurations);
      setPlatforms(sol.platforms);
      setDiagnostics(sol.diagnostics);
      setWorkerHealth(health);
      setCurrentUser(auth.user);

      let restoredAny = false;
      try {
        const rawIds = localStorage.getItem(OPEN_TABS_STORAGE_KEY);
        const parsedIds = rawIds ? (JSON.parse(rawIds) as unknown) : null;
        if (Array.isArray(parsedIds) && parsedIds.length > 0) {
          for (const id of parsedIds) {
            if (typeof id !== 'string') continue;
            const node = findNode(sol.root, (n) => n.id === id && n.kind === 'file');
            if (node) {
              openFileNode(node);
              restoredAny = true;
            }
          }
        }
      } catch {
        // Ignore malformed localStorage cache
      }

      if (!restoredAny) {
        const defaultFile = findNode(sol.root, (n) => n.id === 'file-worker-index');
        if (defaultFile) openFileNode(defaultFile);
        const chatFile = findNode(sol.root, (n) => n.id === 'file-page-chat');
        if (chatFile) openFileNode(chatFile);
      }

      const requestedTabId = getQueryParam('tab');
      if (requestedTabId) {
        const requestedNode = findNode(
          sol.root,
          (n) => n.id === requestedTabId && n.kind === 'file',
        );
        if (requestedNode) {
          openFileNode(requestedNode);
          setSelectedNode(requestedNode);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error';
      setOutputLines((prev) => [...prev, `[Error] Failed to connect to Worker API: ${msg}`]);
      setStatusText('Worker API offline');
    }
  }, [openFileNode]);

  /**
   * @brief Fetches the latest global server-wide activity logs from /api/logs.
   */
  const refreshServerLogs = useCallback(async () => {
    try {
      const logs = await fetchServerLogs();
      setServerLogs(logs);
    } catch {
      // Ignore transient log polling failures
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData();
    void refreshServerLogs();
    const timer = window.setInterval(() => {
      void refreshServerLogs();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadWorkspaceData, refreshServerLogs]);

  /**
   * @brief Syncs active tab, theme, left tool tab, bottom tool tab, and bottom dock visibility to URL query parameters.
   */
  useEffect(() => {
    if (!activeTabId) return;
    setQueryParams({
      tab: activeTabId,
      theme,
      bottom: bottomTab,
      bottomOpen: bottomDockOpen ? '1' : null,
      left: leftTab,
    });
  }, [activeTabId, theme, bottomTab, bottomDockOpen, leftTab]);

  /**
   * @brief Binds IDE keyboard shortcuts: Ctrl+Alt+O (Output panel) and Ctrl+P / Ctrl+K (Quick Open).
   */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const lower = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (lower === 'p' || lower === 'k')) {
        e.preventDefault();
        setQuickOpenOpen((open) => !open);
        return;
      }
      if (e.ctrlKey && e.altKey && lower === 'o') {
        e.preventDefault();
        setBottomDockOpen((open) => {
          if (open && bottomTab === 'output') return false;
          setBottomTab('output');
          return true;
        });
        return;
      }
      if (e.ctrlKey && e.altKey && lower === 'm') {
        e.preventDefault();
        toggleUiMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bottomTab, toggleUiMode]);

  /**
   * @brief Pings /api/health and updates the Server Explorer & Status Bar.
   */
  const handlePingWorker = async () => {
    setStatusText('Pinging Cloudflare Worker...');
    try {
      const health = await fetchWorkerHealth();
      setWorkerHealth(health);
      setOutputLines((prev) => [
        ...prev,
        `[Health] ${health.service} OK @ Edge ${health.colo} (${health.timestamp})`,
      ]);
      setStatusText('Ready');
    } catch {
      setStatusText('Health check failed');
    }
  };

  /**
   * @brief Executes a Build, Rebuild, or Clean via POST /api/build.
   * @param action Build pipeline action.
   */
  const handleBuildAction = async (action: 'Build' | 'Rebuild' | 'Clean') => {
    setIsBuilding(true);
    setBottomTab('output');
    setStatusText(`${action} started...`);
    try {
      const result = await triggerBuild({
        configuration: selectedConfig,
        platform: selectedPlatform,
        action,
      });
      setOutputLines((prev) => [...prev, ...result.outputLines]);
      setDiagnostics(result.diagnostics);
      setStatusText(result.succeeded ? `${action} succeeded (${result.elapsedMs} ms)` : `${action} failed`);
    } catch {
      setStatusText(`${action} failed`);
    } finally {
      setIsBuilding(false);
    }
  };

  /**
   * @brief Toggles simulated debugging state in the IDE shell.
   */
  const handleToggleDebug = () => {
    setIsDebugging((prev) => {
      const next = !prev;
      setStatusText(next ? 'Debugging AveroVerse.Worker (Edge V8)...' : 'Ready');
      setOutputLines((lineBuf) => [
        ...lineBuf,
        next
          ? `[Debug] Attached to AveroVerse.Worker (${selectedConfig}|${selectedPlatform}).`
          : '[Debug] Detached from AveroVerse.Worker.',
      ]);
      return next;
    });
  };

  /**
   * @brief Closes an open document tab and activates an adjacent tab if available.
   * @param id Tab ID to close.
   */
  const handleCloseTab = (id: string) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      const next = prev.filter((t) => t.id !== id);
      if (activeTabId === id) {
        const fallback = next[Math.max(0, idx - 1)] ?? null;
        setActiveTabId(fallback ? fallback.id : null);
      }
      return next;
    });
  };

  /**
   * @brief Updates the in-memory content of an open editor tab and marks it dirty.
   * @param id Tab ID.
   * @param nextContent Updated file text.
   */
  const handleChangeContent = (id: string, nextContent: string) => {
    setTabs((prev) =>
      prev.map((tab) => (tab.id === id ? { ...tab, content: nextContent, dirty: true } : tab)),
    );
  };

  /**
   * @brief Clears the dirty flag on the active document tab.
   */
  const handleSaveActive = () => {
    if (!activeTabId) return;
    setTabs((prev) =>
      prev.map((tab) => (tab.id === activeTabId ? { ...tab, dirty: false } : tab)),
    );
    setStatusText('Item(s) saved');
  };

  /**
   * @brief Runs a Package Manager Console command against POST /api/console.
   * @param command Raw command string.
   */
  const handleRunConsoleCommand = async (command: string) => {
    const res = await runConsoleCommand(command);
    if (res.clear) {
      setConsoleLines([]);
      return;
    }
    setConsoleLines((prev) => [...prev, `PM> ${command}`, ...res.lines]);
  };

  /**
   * @brief Handles Global Search (Ctrl+Q) by opening matching files when found.
   * @param query Search query string.
   */
  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    const q = query.trim().toLowerCase();
    if (!q || !solutionRoot) return;
    const match = findNode(
      solutionRoot,
      (n) => n.kind === 'file' && n.name.toLowerCase().includes(q),
    );
    if (match) {
      setSelectedNode(match);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutAccount();
      setCurrentUser(null);
      setOutputLines((prev) => [...prev, '[Auth] Signed out of AveroVerse account.']);
      setStatusText('Signed out');
    } catch {
      setStatusText('Sign out failed');
    }
  };

  /**
   * @brief Pushes a new IDE notification into history and displays a transient bottom-right toast.
   * @param item Notification payload without ID or read flag.
   */
  const pushNotification = useCallback((item: Omit<IdeNotification, 'id' | 'read'>) => {
    const id = `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry: IdeNotification = { ...item, id, read: false };
    setNotifications((prev) => [entry, ...prev].slice(0, 30));
    setToasts((prev) => [...prev.slice(-2), entry]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const cleanup = registerAveroWebMcpTools({
      onOpenWorkspaceTab: (pageId) => {
        const pageMap: Record<string, { name: string; path: string }> = {
          stock: { name: 'Stock.tsx', path: 'src/pages/Stock.tsx' },
          garden: { name: 'Garden.tsx', path: 'src/pages/Garden.tsx' },
          'flower-backyard': { name: 'FlowerBackyard.tsx', path: 'src/pages/FlowerBackyard.tsx' },
          mutant: { name: 'MutantGarden.tsx', path: 'src/pages/MutantGarden.tsx' },
          restaurant: { name: 'Restaurant.tsx', path: 'src/pages/Restaurant.tsx' },
          market: { name: 'Market.tsx', path: 'src/pages/Market.tsx' },
          wiki: { name: 'Wiki.tsx', path: 'src/pages/Wiki.tsx' },
          converter: { name: 'Converter.tsx', path: 'src/pages/Converter.tsx' },
          dropbox: { name: 'Dropbox.tsx', path: 'src/pages/Dropbox.tsx' },
          chat: { name: 'Chat.tsx', path: 'src/pages/Chat.tsx' },
          pokedex: { name: 'Pokedex.tsx', path: 'src/pokemon/Pokedex.tsx' },
          pokemon: { name: 'pokemon.ts', path: 'src/pokemon/pokemon.ts' },
          'bida-pool': { name: 'BidaPool.tsx', path: 'src/bida/BidaPool.tsx' },
          'bida-libre': { name: 'BidaLibre.tsx', path: 'src/bida/BidaLibre.tsx' },
        };
        const target = pageMap[pageId];
        if (!target) return;
        const tabId = `nav-${pageId}`;
        setTabs((prev) => {
          const existing = prev.find(
            (t) => t.id === tabId || t.name.toLowerCase() === target.name.toLowerCase(),
          );
          if (existing) {
            setActiveTabId(existing.id);
            return prev;
          }
          setActiveTabId(tabId);
          return [
            ...prev,
            {
              id: tabId,
              name: target.name,
              path: target.path,
              language: 'typescript',
              content: '',
              dirty: false,
            },
          ];
        });
      },
    });
    return cleanup;
  }, []);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-base-100 text-base-content">
      <TopTitleAndMenuBar
        solutionName={solutionName}
        theme={theme}
        onChangeTheme={setTheme}
        onBuildAction={(action) => void handleBuildAction(action)}
        onFocusToolWindow={(target) => {
          if (target === 'quick-open') setQuickOpenOpen(true);
          if (target === 'toolbox') {
            setLeftDockOpen(true);
            setLeftTab('toolbox');
          }
          if (target === 'solution') setRightDockOpen(true);
          if (target === 'toggle-bottom') {
            setBottomDockOpen((open) => !open);
          }
          if (target === 'errors' || target === 'output' || target === 'console') {
            if (bottomDockOpen && bottomTab === target) {
              setBottomDockOpen(false);
            } else {
              setBottomTab(target);
              setBottomDockOpen(true);
            }
          }
        }}
        bottomDockOpen={bottomDockOpen}
        activeBottomTab={bottomTab}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        isDebugging={isDebugging}
        currentUser={currentUser}
        onOpenAuthModal={() => setAuthModalOpen(true)}
        onLogout={() => void handleLogout()}
      />

      <StandardToolbar
        configurations={configurations}
        selectedConfig={selectedConfig}
        onChangeConfig={setSelectedConfig}
        platforms={platforms}
        selectedPlatform={selectedPlatform}
        onChangePlatform={setSelectedPlatform}
        isBuilding={isBuilding}
        isDebugging={isDebugging}
        onToggleDebug={handleToggleDebug}
        onBuildAction={(action) => void handleBuildAction(action)}
        onSaveActive={handleSaveActive}
        hasDirtyFile={Boolean(activeTab?.dirty)}
      />

      {/* Main Workspace Area */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Far-Left Vertical Auto-Hide Tool Window Strip (Signature Visual Studio UI) */}
        <div className="hidden lg:flex w-6 shrink-0 flex-col items-center gap-3 border-r border-base-300 bg-base-200 py-2 text-[11px]">
          <button
            type="button"
            aria-pressed={leftDockOpen && leftTab === 'toolbox'}
            onClick={() => {
              if (leftDockOpen && leftTab === 'toolbox') setLeftDockOpen(false);
              else {
                setLeftTab('toolbox');
                setLeftDockOpen(true);
              }
            }}
            className={`vs-vertical-tab px-0.5 py-2 rounded-sm transition-colors ${
              leftDockOpen && leftTab === 'toolbox'
                ? 'text-primary font-semibold'
                : 'text-base-content/70 hover:text-base-content'
            }`}
          >
            Toolbox
          </button>
          <button
            type="button"
            aria-pressed={leftDockOpen && leftTab === 'server'}
            onClick={() => {
              if (leftDockOpen && leftTab === 'server') setLeftDockOpen(false);
              else {
                setLeftTab('server');
                setLeftDockOpen(true);
              }
            }}
            className={`vs-vertical-tab px-0.5 py-2 rounded-sm transition-colors ${
              leftDockOpen && leftTab === 'server'
                ? 'text-primary font-semibold'
                : 'text-base-content/70 hover:text-base-content'
            }`}
          >
            Server Explorer
          </button>
          <button
            type="button"
            aria-pressed={leftDockOpen && leftTab === 'git'}
            onClick={() => {
              if (leftDockOpen && leftTab === 'git') setLeftDockOpen(false);
              else {
                setLeftTab('git');
                setLeftDockOpen(true);
              }
            }}
            className={`vs-vertical-tab px-0.5 py-2 rounded-sm transition-colors ${
              leftDockOpen && leftTab === 'git'
                ? 'text-primary font-semibold'
                : 'text-base-content/70 hover:text-base-content'
            }`}
          >
            Git Changes
          </button>
        </div>

        {leftDockOpen && (
          <LeftToolDock
            activeTab={leftTab}
            onChangeTab={setLeftTab}
            workerHealth={workerHealth}
            onPingWorker={() => void handlePingWorker()}
            onClose={() => setLeftDockOpen(false)}
          />
        )}

        <main aria-label="Workspace Editor" className="flex flex-1 flex-col min-w-0 min-h-0">
          <EditorWell
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={setActiveTabId}
            onCloseTab={handleCloseTab}
            onChangeContent={handleChangeContent}
            onCursorMove={(ln, col) => setCursorPos([ln, col])}
            currentUser={currentUser}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((v) => !v)}
            onOpenAuthModal={() => setAuthModalOpen(true)}
            onNotify={pushNotification}
          />

          {bottomDockOpen && (
            <div className="hidden md:block">
              <BottomToolDock
                activeTab={bottomTab}
                onChangeTab={setBottomTab}
                diagnostics={diagnostics}
                outputLines={outputLines}
                serverLogs={serverLogs}
                onRefreshServerLogs={() => void refreshServerLogs()}
                consoleLines={consoleLines}
                onRunConsoleCommand={handleRunConsoleCommand}
                onClose={() => setBottomDockOpen(false)}
              />
            </div>
          )}

          {/* Mobile Quick Navigation Bar */}
          <nav
            aria-label="Mobile navigation"
            className="flex md:hidden items-center justify-around border-t border-base-300 bg-base-200 px-1 py-1 shrink-0"
          >
            {/* Grouped Bistro Hub (Garden + Restaurant Bistro + Market + Wiki) */}
            <div className="dropdown dropdown-top">
              <button
                type="button"
                tabIndex={0}
                aria-label="Open Bistro hub menu"
                className={`flex flex-col items-center justify-center rounded-sm px-2 py-0.5 text-[10px] leading-tight transition-colors ${
                  [
                    'nav-garden',
                    'nav-restaurant',
                    'nav-market',
                    'nav-wiki',
                    'file-page-garden',
                    'file-page-flower-backyard',
                    'nav-flower-backyard',
                    'file-page-restaurant',
                    'file-page-market',
                    'file-page-wiki',
                  ].includes(activeTabId ?? '')
                    ? 'bg-primary/20 text-primary font-semibold'
                    : 'text-base-content/75'
                }`}
              >
                <span className={isStealth ? 'font-mono text-[10px]' : 'text-sm'}>
                  {isStealth ? '[BST]' : '🍽️'}
                </span>
                <span>{isStealth ? 'Bistro' : 'Bistro ▾'}</span>
              </button>
              <ul
                tabIndex={0}
                className="dropdown-content menu menu-xs bg-base-200 border border-base-300 rounded-sm shadow-lg w-36 p-1 mb-1 z-50"
              >
                {(
                  [
                    { id: 'garden', name: 'Garden.tsx', path: 'src/pages/Garden.tsx', label: '🌱 Garden (Farm)' },
                    { id: 'flower-backyard', name: 'FlowerBackyard.tsx', path: 'src/pages/FlowerBackyard.tsx', label: '🌸 Flower Backyard' },
                    { id: 'restaurant', name: 'Restaurant.tsx', path: 'src/pages/Restaurant.tsx', label: '🍽️ Bistro' },
                    { id: 'market', name: 'Market.tsx', path: 'src/pages/Market.tsx', label: '📈 Market' },
                    { id: 'wiki', name: 'Wiki.tsx', path: 'src/pages/Wiki.tsx', label: '📖 Wiki' },
                  ] as const
                ).map((sub) => (
                  <li key={sub.id}>
                    <button
                      type="button"
                      onClick={() => {
                        const tabId = `nav-${sub.id}`;
                        const existing = tabs.find((t) => t.id === tabId || t.name.toLowerCase() === sub.name.toLowerCase());
                        if (existing) {
                          setActiveTabId(existing.id);
                          return;
                        }
                        setTabs((prev) => [
                          ...prev,
                          {
                            id: tabId,
                            name: sub.name,
                            path: sub.path,
                            language: 'typescript',
                            content: '',
                            dirty: false,
                          },
                        ]);
                        setActiveTabId(tabId);
                      }}
                    >
                      {fmtUi(sub.label)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {(
              [
                { id: 'events', name: 'Events.tsx', path: 'src/events/Events.tsx', label: 'Events', emoji: '🎁', ascii: '[EVT]' },
                { id: 'mutant', name: 'MutantGarden.tsx', path: 'src/pages/MutantGarden.tsx', label: 'Garden', emoji: '🧬', ascii: '[DNA]' },
                { id: 'bida-pool', name: 'BidaPool.tsx', path: 'src/bida/BidaPool.tsx', label: 'Bida', emoji: '🎱', ascii: '[BDA]' },
                { id: 'dropbox', name: 'Dropbox.tsx', path: 'src/pages/Dropbox.tsx', label: 'Dropbox', emoji: '📦', ascii: '[BOX]' },
                { id: 'converter', name: 'Converter.tsx', path: 'src/pages/Converter.tsx', label: 'Convert', emoji: '🎞️', ascii: '[CNV]' },
                { id: 'chat', name: 'Chat.tsx', path: 'src/pages/Chat.tsx', label: 'Chat', emoji: '💬', ascii: '[MSG]' },
                { id: 'stock', name: 'Stock.tsx', path: 'src/pages/Stock.tsx', label: 'Stock', emoji: '📊', ascii: '[STK]' },
                { id: 'lingua', name: 'Lingua.tsx', path: 'src/pages/Lingua.tsx', label: 'Lingua', emoji: '🌐', ascii: '[WEB]' },
              ] as const
            ).map((item) => {
              const tabId = `nav-${item.id}`;
              const isActive =
                activeTabId === tabId ||
                tabs.find((t) => t.id === activeTabId)?.name.toLowerCase() === item.name.toLowerCase();
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    const existing = tabs.find(
                      (t) => t.id === tabId || t.name.toLowerCase() === item.name.toLowerCase(),
                    );
                    if (existing) {
                      setActiveTabId(existing.id);
                      return;
                    }
                    setTabs((prev) => [
                      ...prev,
                      {
                        id: tabId,
                        name: item.name,
                        path: item.path,
                        language: 'typescript',
                        content: '',
                        dirty: false,
                      },
                    ]);
                    setActiveTabId(tabId);
                  }}
                  className={`flex flex-col items-center justify-center rounded-sm px-2 py-0.5 text-[10px] leading-tight transition-colors ${
                    isActive ? 'bg-primary/20 text-primary font-semibold' : 'text-base-content/75'
                  }`}
                >
                  <span className={isStealth ? 'font-mono text-[10px]' : 'text-sm'}>
                    {isStealth ? item.ascii : item.emoji}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </main>

        {/* Classic Visual Studio Right Dock: Solution Explorer + Properties */}
        {rightDockOpen && (
          <aside aria-label="Solution Explorer and Properties" className="hidden md:flex w-72 shrink-0 flex-col border-l border-base-300 bg-base-200 min-h-0">
            <SolutionExplorer
              root={solutionRoot}
              selectedNodeId={selectedNode?.id ?? null}
              onSelectNode={setSelectedNode}
              onOpenFile={openFileNode}
              onRefresh={() => void loadWorkspaceData()}
              onToggleCollapse={() => setRightDockOpen(false)}
            />
            <PropertiesWindow selectedNode={selectedNode} />
          </aside>
        )}

        {/* Far-Right Vertical Auto-Hide Tool Window Strip */}
        <div className="hidden md:flex w-6 shrink-0 flex-col items-center gap-3 border-l border-base-300 bg-base-200 py-2 text-[11px]">
          <button
            type="button"
            onClick={() => setRightDockOpen((v) => !v)}
            className={`vs-vertical-tab px-0.5 py-2 rounded-sm transition-colors ${
              rightDockOpen ? 'text-primary font-semibold' : 'text-base-content/70 hover:text-base-content'
            }`}
          >
            Solution Explorer
          </button>
          <button
            type="button"
            onClick={() => setRightDockOpen(true)}
            className="vs-vertical-tab px-0.5 py-2 rounded-sm text-base-content/70 hover:text-base-content"
          >
            Properties
          </button>
        </div>
      </div>

      <StatusBar
        statusText={statusText}
        isDebugging={isDebugging}
        line={cursorPos[0]}
        column={cursorPos[1]}
        workerHealth={workerHealth}
        unreadNotifications={unreadCount}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        onToggleNotifications={() => {
          setNotifDrawerOpen((open) => {
            const next = !open;
            if (next) {
              setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
            }
            return next;
          });
        }}
      />

      <NotificationCenter
        toasts={toasts}
        history={notifications}
        drawerOpen={notifDrawerOpen}
        onDismissToast={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        onCloseDrawer={() => setNotifDrawerOpen(false)}
        onClearAll={() => setNotifications([])}
        onOpenChat={() => {
          const chatNode = findNode(solutionRoot, (n) => n.id === 'file-page-chat');
          if (chatNode) openFileNode(chatNode);
        }}
      />

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setOutputLines((prev) => [
            ...prev,
            `[Auth] Signed in as ${user.displayName} (@${user.username}) via Cloudflare D1.`,
          ]);
          setStatusText(`Signed in as ${user.username}`);
        }}
      />

      <QuickOpenModal
        isOpen={quickOpenOpen}
        onClose={() => setQuickOpenOpen(false)}
        root={solutionRoot}
        onOpenFile={(node) => {
          openFileNode(node);
          setSelectedNode(node);
        }}
        onJumpStock={(symbol) => {
          setQueryParams({ symbol, sview: 'overview' });
          const stockNode = findNode(solutionRoot, (n) => n.id === 'file-stock-workspace');
          if (stockNode) {
            openFileNode(stockNode);
            setSelectedNode(stockNode);
          }
        }}
        commands={[
          {
            id: 'open-lingua',
            label: 'Open: Lingua.com Companion (https://lingua.com/home/)',
            detail: 'Lingua.tsx',
            run: () => {
              const linguaNode = findNode(solutionRoot, (n) => n.id === 'file-page-lingua');
              if (linguaNode) {
                openFileNode(linguaNode);
                setSelectedNode(linguaNode);
              }
            },
          },
          {
            id: 'toggle-output',
            label: bottomDockOpen ? 'View: Hide Output Panel' : 'View: Show Output Panel',
            detail: 'Ctrl+Alt+O',
            run: () => setBottomDockOpen((v) => !v),
          },
          {
            id: 'toggle-stealth-ui',
            label: isStealth ? 'View: Switch to Normal Mode (Rich UI)' : 'View: Switch to Stealth Mode (ASCII -50% Sat)',
            detail: 'Ctrl+Alt+M',
            run: toggleUiMode,
          },
          {
            id: 'theme-dark',
            label: 'Theme: Dark (Fluent)',
            detail: 'vs2026-dark',
            run: () => setTheme('vs2026-dark'),
          },
          {
            id: 'theme-purple',
            label: 'Theme: Cool Breeze Purple',
            detail: 'vs2026-tinted',
            run: () => setTheme('vs2026-tinted'),
          },
          {
            id: 'theme-light',
            label: 'Theme: Light (Fluent)',
            detail: 'vs2026-light',
            run: () => setTheme('vs2026-light'),
          },
        ]}
      />
    </div>
  );
}
