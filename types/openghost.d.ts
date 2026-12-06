export {};

declare global {
  interface McpToolAnnotations {
    title?: string;
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    idempotentHint?: boolean;
    openWorldHint?: boolean;
  }

  interface McpToolInfo {
    fullName: string;
    serverId: string;
    serverName: string;
    name: string;
    title?: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
    annotations?: McpToolAnnotations | null;
  }

  interface McpServerState {
    id: string;
    name: string;
    enabled: boolean;
    transport: 'stdio' | 'http' | 'sse' | 'auto';
    activeTransport?: string;
    command: string;
    args: string[];
    env: Record<string, string>;
    cwd: string;
    url: string;
    headers: Record<string, string>;
    disabledTools: string[];
    status: 'disconnected' | 'connecting' | 'connected' | 'error';
    error?: string;
    serverInfo?: { name?: string; version?: string } | null;
    tools: Array<{ name: string; title?: string; description?: string; inputSchema?: Record<string, unknown>; annotations?: McpToolAnnotations }>;
    resources: Array<{ uri: string; name?: string; mimeType?: string }>;
    resourceTemplates: Array<{ uriTemplate: string; name?: string; mimeType?: string }>;
    prompts: Array<{ name: string; description?: string; arguments?: Array<{ name: string; required?: boolean }> }>;
  }

  interface McpSnapshot {
    servers: McpServerState[];
    tools: McpToolInfo[];
  }

  interface OpenGhostBridge {
    desktop: boolean;
    platform: NodeJS.Platform;
    glass: boolean;
    languages: string[];
    quick: boolean;
    mcp?: {
      list(): Promise<McpSnapshot>;
      add(config: Partial<McpServerState>): Promise<McpServerState | null>;
      update(id: string, changes: Partial<McpServerState>): Promise<McpServerState | null>;
      remove(id: string): Promise<boolean>;
      connect(id: string): Promise<boolean>;
      disconnect(id: string): Promise<boolean>;
      refresh(id: string): Promise<boolean>;
      toggleTool(id: string, name: string, enabled: boolean): Promise<boolean>;
      call(id: string, fullName: string, args: Record<string, unknown>): Promise<unknown>;
      cancel(id: string): Promise<void>;
      readResource(serverId: string, uri: string): Promise<{ contents?: Array<{ uri?: string; text?: string; mimeType?: string; blob?: string }> }>;
      getPrompt(serverId: string, name: string, args?: Record<string, string>): Promise<{ messages?: Array<{ role: string; content: unknown }> }>;
      discover(): Promise<Array<Partial<McpServerState> & { source?: string; alreadyAdded?: boolean }>>;
      parseJson(text: string): Promise<Array<Partial<McpServerState>>>;
      onChange(callback: (snapshot: McpSnapshot) => void): void;
    };
  }

  interface Window {
    openghost?: OpenGhostBridge;
  }
}
