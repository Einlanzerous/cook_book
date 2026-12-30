/**
 * Heitan holds back a tool that does not say whether it reads or writes
 * (SERV-548): every listed tool needs readOnlyHint true or an explicit
 * destructiveHint. This walks what tools/list answers over the HTTP listener,
 * not TOOL_NAMES, and needs no database.
 */
import { describe, it, expect } from 'vitest';
import { createMcpKit, untouchablePrisma } from './helpers/mcp.js';

describe('MCP tool labels', () => {
  it('every tool in tools/list says whether it reads or writes', async () => {
    const kit = await createMcpKit({ prisma: untouchablePrisma().prisma });
    try {
      const client = await kit.connect(await kit.assertion());
      const tools = [];
      let cursor;
      do {
        const page = await client.listTools({ cursor });
        tools.push(...page.tools);
        cursor = page.nextCursor;
      } while (cursor);
      await client.close();

      expect(tools.length, 'tools/list is empty: nothing was checked').toBeGreaterThan(0);
      const unlabelled = tools
        .filter((t) => t.annotations?.readOnlyHint !== true && typeof t.annotations?.destructiveHint !== 'boolean')
        .map((t) => t.name);
      expect(unlabelled, 'tools with neither readOnlyHint: true nor an explicit destructiveHint').toEqual([]);
    } finally {
      await kit.close();
    }
  });
});
