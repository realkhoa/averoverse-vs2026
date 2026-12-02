/**
 * @file webmcp.ts
 * @brief Web Model Context Protocol (WebMCP) registration helper for AveroVerse.
 * @details Safely registers declarative/imperative browser agent tools via
 * `navigator.modelContext.registerTool` when supported by the host browser,
 * while remaining a zero-overhead no-op in browsers without WebMCP support.
 */

export interface WebMcpToolDefinition {
  /** Unique machine-readable tool identifier. */
  name: string;
  /** Human- and agent-readable description of what the tool does. */
  description: string;
  /** Strict JSON Schema describing tool input parameters. */
  inputSchema: {
    type: 'object';
    properties: Record<string, { type: string; description: string; enum?: readonly string[] }>;
    required?: string[];
    additionalProperties?: boolean;
  };
  /** Execution handler invoked by the browser agent runtime. */
  execute: (input: Record<string, unknown>) => Promise<Record<string, unknown>> | Record<string, unknown>;
}

interface NavigatorModelContext {
  registerTool?: (tool: WebMcpToolDefinition) => void;
  unregisterTool?: (name: string) => void;
}

export interface WebMcpCallbacks {
  /** Opens or focuses a workspace tab by its page slug (e.g. 'stock', 'garden'). */
  onOpenWorkspaceTab: (pageId: string) => void;
}

const WORKSPACE_PAGES = [
  'stock',
  'garden',
  'flower-backyard',
  'mutant',
  'restaurant',
  'market',
  'wiki',
  'converter',
  'dropbox',
  'chat',
  'pokedex',
  'pokemon',
  'bida-pool',
  'bida-libre',
] as const;

/**
 * @brief Builds the canonical list of WebMCP tools exposed by AveroVerse.
 * @param callbacks Host callbacks invoked when an agent executes a tool.
 * @return Array of schema-valid WebMCP tool definitions.
 */
export function createAveroWebMcpTools(callbacks: WebMcpCallbacks): WebMcpToolDefinition[] {
  return [
    {
      name: 'averoverse_open_workspace_tab',
      description: 'Open or switch to a primary AveroVerse workspace tab such as stock, garden, flower-backyard, mutant, restaurant, market, wiki, converter, dropbox, or chat.',
      inputSchema: {
        type: 'object',
        properties: {
          pageId: {
            type: 'string',
            description: 'Target workspace page identifier.',
            enum: WORKSPACE_PAGES,
          },
        },
        required: ['pageId'],
        additionalProperties: false,
      },
      execute: (input) => {
        const rawPageId = typeof input.pageId === 'string' ? input.pageId : '';
        if (!WORKSPACE_PAGES.includes(rawPageId as (typeof WORKSPACE_PAGES)[number])) {
          return { ok: false, error: `Unsupported pageId: ${rawPageId}` };
        }
        callbacks.onOpenWorkspaceTab(rawPageId);
        return { ok: true, activePageId: rawPageId };
      },
    },
  ];
}

/**
 * @brief Registers AveroVerse WebMCP tools with `navigator.modelContext` when available.
 * @details Uses feature detection so older browsers or headless runners without
 * `navigator.modelContext` safely skip registration without throwing errors.
 * @param callbacks Host callbacks used by registered tools.
 * @param modelContextOverride Optional modelContext object for unit testing.
 * @return Cleanup function that unregisters registered tools if supported.
 */
export function registerAveroWebMcpTools(
  callbacks: WebMcpCallbacks,
  modelContextOverride?: NavigatorModelContext,
): () => void {
  const ctx =
    modelContextOverride ??
    (typeof navigator !== 'undefined'
      ? (navigator as Navigator & { modelContext?: NavigatorModelContext }).modelContext
      : undefined);

  if (!ctx || typeof ctx.registerTool !== 'function') {
    return () => {};
  }

  const tools = createAveroWebMcpTools(callbacks);
  const registeredNames: string[] = [];

  for (const tool of tools) {
    try {
      ctx.registerTool(tool);
      registeredNames.push(tool.name);
    } catch {
      // Ignore registration failures in experimental browser builds.
    }
  }

  return () => {
    if (typeof ctx.unregisterTool !== 'function') {
      return;
    }
    for (const name of registeredNames) {
      try {
        ctx.unregisterTool(name);
      } catch {
        // Ignore cleanup errors.
      }
    }
  };
}
