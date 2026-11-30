/**
 * @file webmcp.test.ts
 * @brief Unit tests for the AveroVerse WebMCP registration helper.
 */

import { describe, expect, it, vi } from 'vitest';
import { createAveroWebMcpTools, registerAveroWebMcpTools } from '../webmcp';

describe('webmcp', () => {
  it('builds schema-valid WebMCP tool definitions and executes valid navigation', async () => {
    const onOpenWorkspaceTab = vi.fn();
    const tools = createAveroWebMcpTools({ onOpenWorkspaceTab });

    expect(tools).toHaveLength(1);
    const navTool = tools[0];
    expect(navTool.name).toBe('averoverse_open_workspace_tab');
    expect(navTool.inputSchema.type).toBe('object');
    expect(navTool.inputSchema.required).toEqual(['pageId']);

    const okResult = await navTool.execute({ pageId: 'garden' });
    expect(okResult).toEqual({ ok: true, activePageId: 'garden' });
    expect(onOpenWorkspaceTab).toHaveBeenCalledWith('garden');

    const badResult = await navTool.execute({ pageId: 'invalid-page' });
    expect(badResult).toEqual({ ok: false, error: 'Unsupported pageId: invalid-page' });
  });

  it('registers and unregisters tools when modelContext is present', () => {
    const registerTool = vi.fn();
    const unregisterTool = vi.fn();

    const cleanup = registerAveroWebMcpTools(
      { onOpenWorkspaceTab: vi.fn() },
      { registerTool, unregisterTool },
    );

    expect(registerTool).toHaveBeenCalledTimes(1);
    cleanup();
    expect(unregisterTool).toHaveBeenCalledWith('averoverse_open_workspace_tab');
  });

  it('is a safe no-op when modelContext is unavailable', () => {
    const cleanup = registerAveroWebMcpTools({ onOpenWorkspaceTab: vi.fn() }, {});
    expect(() => cleanup()).not.toThrow();
  });
});
