import type { Readable } from "node:stream";

export type LogLevel = "trace" | "debug" | "info" | "warn" | "error" | "fatal" | "silent";

export interface AntiSpamOptions {
  enabled?: boolean;
  windowMs?: number;
  maxMessages?: number;
  message?: string | ((ctx: Context) => string);
}

export interface PermissionMessages {
  owner?: string | ((ctx: Context) => string);
  admin?: string | ((ctx: Context) => string);
}

export interface LoggerOptions {
  enabled?: boolean;
  showPn?: boolean;
  logFn?: (line: string) => void;
  format?: (ctx: Context) => string | Promise<string>;
}

export interface RateLimitOptions {
  enabled?: boolean;
  globalPerMinute?: number;
  burst?: number;
  perChatMinDelayMs?: number;
  jitterMs?: number;
  maxQueueSize?: number;
}

export interface CLIOptions {
  /** Default: `true` (Gemini-style CLI enabled by default). */
  enabled?: boolean;
  /** Default: `Boolean(process.stdin.isTTY)`. */
  interactive?: boolean;
  clearOnStart?: boolean;
}

export interface DashboardOptions {
  enabled?: boolean;
  port?: number;
  host?: string;
  /** Optional auth token. When set, allows non-loopback hosts and requires login/Bearer auth. */
  token?: string;
}

export interface BotOptions {
  sessionPath?: string;
  prefix?: string;
  logLevel?: LogLevel;
  printQR?: boolean;
  socketConfig?: Record<string, any>;
  owners?: string[];
  defaultCooldown?: number;
  cooldownMessage?: string | ((ctx: Context, remainingMs: number) => string);
  antiSpam?: AntiSpamOptions;
  permissionMessages?: PermissionMessages;
  logger?: LoggerOptions;
  reconnectBaseDelay?: number;
  reconnectMaxDelay?: number;
  maxReconnectAttempts?: number;
  concurrency?: number;
  ignoreOldMessages?: boolean;
  maxMessageAgeSec?: number;
  ignoreFromMe?: boolean;
  rateLimit?: RateLimitOptions;
  cli?: CLIOptions;
  dashboard?: DashboardOptions;
  configDir?: string;
}

export interface CommandOptions {
  aliases?: string[];
  description?: string;
  category?: string;
  cooldown?: number;
  owner?: boolean;
  admin?: boolean;
}

export type CommandHandler = (ctx: Context) => any | Promise<any>;
export type Middleware = (ctx: Context) => boolean | void | Promise<boolean | void>;

export interface CommandBuilder {
  sub(name: string, handler: CommandHandler, options?: CommandOptions): CommandBuilder;
}

export interface DisconnectInfo {
  statusCode?: number;
  willReconnect: boolean;
  reconnectDelayMs?: number;
  attempt: number;
  reason?: string;
}

export interface BotStatusSnapshot {
  status: string;
  connectedAt?: number;
  uptimeMs: number;
  commandCount: number;
  qr?: string | null;
  stats: {
    messagesReceived: number;
    commandsExecuted: number;
    errors: number;
  };
  [key: string]: any;
}

export interface LogEntry {
  time: string;
  level: string;
  message: string;
}

export declare class Bot {
  options: Required<Omit<BotOptions, "configDir" | "cooldownMessage">>;
  plugins: PluginManager;
  sock: any;
  cli: BotifyCLI | null;
  dashboard: WebDashboard | null;
  constructor(options?: BotOptions);
  command(name: string, handler: CommandHandler, options?: CommandOptions): CommandBuilder;
  use(fn: Middleware): this;
  on(event: "ready", listener: (sock: any) => void): this;
  on(event: "qr", listener: (qr: string) => void): this;
  on(event: "message", listener: (ctx: Context) => void): this;
  on(event: "unknownCommand", listener: (ctx: Context) => void): this;
  on(event: "cooldown", listener: (ctx: Context, remainingMs: number) => void): this;
  on(event: "noPermission", listener: (ctx: Context, required: "owner" | "admin") => void): this;
  on(event: "disconnect", listener: (info: DisconnectInfo) => void): this;
  on(event: string, listener: (...args: any[]) => void): this;
  onError(handler: (error: unknown, ctx: Context | null) => any | Promise<any>): this;
  getStatusSnapshot(): BotStatusSnapshot;
  getRecentLogs(limit?: number): LogEntry[];
  start(): Promise<void>;
  stop(): Promise<void>;
}

export declare class Quoted {
  id: string;
  sender: string;
  fromMe: boolean;
  type: string;
  text: string;
  isMedia: boolean;
  mimetype: string | null;
  caption: string;
  fileName: string | null;
  raw: any;
  download(opts?: { asStream?: boolean }): Promise<Buffer | Readable>;
  saveMedia(filePath: string): Promise<string>;
}

export declare class Context {
  from: string;
  sender: string;
  senderPn: string | null;
  senderLid: string | null;
  senderNumber: string | null;
  pushName: string;
  chatType: string;
  isGroup: boolean;
  isOwner: boolean;
  fromMe: boolean;
  botJid: string | null;
  botLid: string | null;
  id: string;
  timestamp: number;
  type: string;
  text: string;
  command: string | null;
  subcommand: string | null;
  args: string[];
  mentions: string[];
  quoted: Quoted | null;
  repliedToBot: boolean;
  isForwarded: boolean;
  forwardingScore: number;
  expiration: number | null;
  isMedia: boolean;
  mimetype: string | null;
  caption: string;
  fileName: string | null;
  isPtt: boolean;
  isViewOnce: boolean;
  isAnimatedSticker: boolean;
  location: any;
  contact: any;
  contacts: any[];
  poll: any;
  buttonReply: any;
  listReply: any;
  groupInvite: any;
  protocol: any;
  sock: any;
  raw: any;
  reply(text: string, opts?: Record<string, any>): Promise<any>;
  send(content: Record<string, any>, opts?: Record<string, any>): Promise<any>;
  sendCard(opts: Record<string, any>): Promise<any>;
  sendImage(source: string | Buffer | { url: string }, caption?: string, opts?: Record<string, any>): Promise<any>;
  sendVideo(source: string | Buffer | { url: string }, caption?: string, opts?: Record<string, any>): Promise<any>;
  sendAudio(source: string | Buffer | { url: string }, opts?: Record<string, any>): Promise<any>;
  sendDocument(source: string | Buffer | { url: string }, opts?: Record<string, any>): Promise<any>;
  sendSticker(source: string | Buffer | { url: string }, opts?: Record<string, any>): Promise<any>;
  sendStickerPack(opts: Record<string, any>): Promise<any>;
  sendAlbum(items: any[], opts?: Record<string, any>): Promise<any>;
  sendButtons(opts: Record<string, any>): Promise<any>;
  sendListMenu(opts: Record<string, any>): Promise<any>;
  sendButtonLocation(opts: Record<string, any>): Promise<any>;
  sendPoll(name: string, values: string[], opts?: Record<string, any>): Promise<any>;
  sendPollResult(opts: Record<string, any>): Promise<any>;
  sendContact(contact: Record<string, any>, opts?: Record<string, any>): Promise<any>;
  sendLocation(opts: Record<string, any>): Promise<any>;
  sendEvent(opts: Record<string, any>): Promise<any>;
  sendProduct(opts: Record<string, any>): Promise<any>;
  sendPayment(opts: Record<string, any>): Promise<any>;
  sendStatusMention(opts: Record<string, any>): Promise<any>;
  sendTable(title: string, headers: string[], rows: string[][], opts?: Record<string, any>): Promise<any>;
  sendTableV2(title: string, headers: string[], rows: string[][], opts?: Record<string, any>): Promise<any>;
  sendRichList(title: string, items: any[], opts?: Record<string, any>): Promise<any>;
  sendCodeBlock(language: string, code: string, opts?: Record<string, any>): Promise<any>;
  sendCodeBlockV2(language: string, code: string, opts?: Record<string, any>): Promise<any>;
  sendLink(url: string, opts?: Record<string, any>): Promise<any>;
  sendLinkV2(url: string, opts?: Record<string, any>): Promise<any>;
  sendRichMessage(content: Record<string, any>, opts?: Record<string, any>): Promise<any>;
  download(opts?: { asStream?: boolean }): Promise<Buffer | Readable>;
  saveMedia(filePath: string): Promise<string>;
  react(emoji: string): Promise<any>;
  removeReaction(): Promise<any>;
  edit(text: string): Promise<any>;
  editMessage(key: any, text: string): Promise<any>;
  delete(): Promise<any>;
  deleteMessage(key: any): Promise<any>;
  pin(durationSec?: number): Promise<any>;
  unpin(): Promise<any>;
  star(flag?: boolean): Promise<any>;
  forward(toJid: string, opts?: Record<string, any>): Promise<any>;
  isMentioned(jid?: string): boolean;
  isGroupAdmin(jid?: string): Promise<boolean>;
  isBotAdmin(): Promise<boolean>;
  groupAdmins(): Promise<string[]>;
  getGroupName(): Promise<string | null>;
  describeChat(): Promise<string>;
  [key: string]: any;
}

export declare class PluginManager {
  command(name: string, handler: CommandHandler, options?: CommandOptions): CommandBuilder;
  use(fn: Middleware): this;
  find(name: string): any;
  list(): any[];
  listByCategory(): Map<string, any[]>;
}

export interface LoadPluginsOptions {
  recursive?: boolean;
  watch?: boolean;
  onReload?: (info: { file: string; error?: unknown }) => void;
}

export interface LoadPluginsResult {
  loaded: string[];
  failed: Array<{ file: string; error: unknown }>;
  stop?: () => void;
}

export declare function loadPlugins(
  bot: Bot,
  pluginsDir?: string,
  opts?: LoadPluginsOptions
): Promise<LoadPluginsResult>;

export declare class BotifyCLI {
  bot: Bot;
  interactive: boolean;
  clearOnStart: boolean;
  version: string;
  constructor(bot: Bot, opts?: CLIOptions);
  renderSplash(): void;
  start(): void;
  stop(): void;
}

export declare class WebDashboard {
  bot: Bot;
  port: number;
  host: string;
  token: string | null;
  url: string | null;
  constructor(bot: Bot, opts?: DashboardOptions);
  start(): Promise<string>;
  stop(): Promise<void>;
  broadcastStatus(): void;
  broadcastLog(entry: LogEntry): void;
}

export declare function qrToSvg(qr: string, opts?: Record<string, any>): string;

export declare const ui: {
  BotifyCLI: typeof BotifyCLI;
  WebDashboard: typeof WebDashboard;
  qrToSvg: typeof qrToSvg;
  [key: string]: any;
};

export declare class FastLRUCache<K = string, V = any> {
  size: number;
  constructor(opts?: { maxSize?: number; defaultTtlMs?: number });
  get(key: K): V | undefined;
  set(key: K, value: V, ttlMs?: number): void;
  has(key: K): boolean;
  delete(key: K): boolean;
  clear(): void;
  getOrFetch(key: K, fetcher: () => Promise<V>, ttlMs?: number): Promise<V>;
}

export declare class PartitionQueue {
  constructor(opts?: { maxConcurrency?: number; maxQueuePerPartition?: number; taskTimeoutMs?: number });
  enqueue<T>(partitionKey: string, task: () => Promise<T>): Promise<T>;
}

export declare class OutboundRateLimiter {
  constructor(opts?: RateLimitOptions);
  schedule<T>(jid: string, fn: () => Promise<T>): Promise<T>;
  dispose(): void;
}

export declare class WorkerPool {
  constructor(opts?: Record<string, any>);
  run<T>(task: () => T | Promise<T>): Promise<T>;
}

export declare const engine: {
  FastLRUCache: typeof FastLRUCache;
  PartitionQueue: typeof PartitionQueue;
  OutboundRateLimiter: typeof OutboundRateLimiter;
  WorkerPool: typeof WorkerPool;
  [key: string]: any;
};

export declare const middlewares: Record<string, any>;

export declare function loadConfig(configDir?: string): Record<string, any>;
export declare function parseConfig(text: string): Record<string, any>;

export declare function downloadMedia(sock: any, raw: any, opts?: { asStream?: boolean }): Promise<Buffer | Readable>;
export declare function saveMedia(sock: any, raw: any, filePath: string): Promise<string>;
export declare function resolveMediaSource(source: string | Buffer | { url: string }): any;
export declare function resolveThumbnail(source: any, width?: number): Promise<Buffer>;
export declare function resolveHighQualityThumbnail(source: any, width?: number): Promise<Buffer>;
export declare function toVcard(opts: { name: string; number: string; organization?: string }): string;

export declare function detectMessageType(message: any): {
  type: string;
  key: string | null;
  content: any;
  normalized: any;
};
export declare function isMediaType(type: string): boolean;
export declare function extractPlainText(message: any): string;

// Low-level core re-exports
export declare const DisconnectReason: Record<string, number>;
export declare function useMultiFileAuthState(folder: string): Promise<{ state: any; saveCreds: () => Promise<void> }>;
export declare const Dugong: any;

// Rich-message builders
export declare function makeStickerPack(opts: Record<string, any>): any;
export declare const RichSubMessageType: Record<string, any>;
export declare const CodeHighlightType: Record<string, any>;
export declare function tokenizeCode(code: string, language?: string): any;
export declare function tokenizeCodeV2(code: string, language?: string): any;
export declare function generateTableContent(title: string, headers: string[], rows: string[][], opts?: Record<string, any>): any;
export declare function generateTableContentV2(title: string, headers: string[], rows: string[][], opts?: Record<string, any>): any;
export declare function toTableMetadataV2(opts: Record<string, any>): any;
export declare function generateListContent(title: string, items: any[], opts?: Record<string, any>): any;
export declare function generateCodeBlockContent(language: string, code: string, opts?: Record<string, any>): any;
export declare function generateCodeBlockContentV2(language: string, code: string, opts?: Record<string, any>): any;
export declare function generateLinkContent(url: string, opts?: Record<string, any>): any;
export declare function generateLinkContentV2(url: string, opts?: Record<string, any>): any;
export declare function generateRichMessageContent(content: Record<string, any>, opts?: Record<string, any>): any;
export declare function generateUnifiedResponseContent(content: Record<string, any>, opts?: Record<string, any>): any;
export declare function captureUnifiedResponse(response: any): any;

// USync username protocol
export declare class USyncUsernameProtocol {
  name: "username";
  getQueryElement(): { tag: "username"; attrs: Record<string, string> };
  getUserElement(user: any): null;
  parser(node: any): string | null;
}

// Rich WebUI (experimental)
export declare const WEBUI_PRIMITIVE_TYPENAME: string;
export declare const DEFAULT_BOT_JID: string;
export declare const DEFAULT_FORWARD_ORIGIN: string;
export declare const WEBUI_MAX_PAYLOAD_BYTES: number;
export declare function generateWebuiMessageId(): string;
export declare function buildWebuiMessage(options: {
  html: string;
  title?: string;
  botJid?: string;
  forwardOrigin?: string;
  responseId?: string;
}): Record<string, any>;
export declare function sendInlineWebUI(
  sock: any,
  jid: string,
  html: string,
  title?: string,
  options?: { botJid?: string; forwardOrigin?: string; responseId?: string; messageId?: string }
): Promise<{ messageId: string; message: Record<string, any> }>;

// A2UI widgets (experimental)
export declare class A2UI {
  constructor(options?: { catalogId?: string; version?: string });
  text(text: string, opts?: { id?: string; variant?: string }): string;
  image(url: string, opts?: { id?: string; variant?: string; fit?: string }): string;
  video(url: string, opts?: { id?: string }): string;
  checkbox(label: string, opts?: { id?: string; value?: boolean }): string;
  textField(label: string, opts?: { id?: string; variant?: string }): string;
  button(childId: string, opts?: { id?: string; variant?: string; action?: any }): string;
  card(childId: string, opts?: { id?: string }): string;
  column(children: string[], opts?: { id?: string; justify?: string; align?: string }): string;
  row(children: string[], opts?: { id?: string }): string;
  divider(opts?: { id?: string }): string;
  choicePicker(
    label: string,
    options: Array<{ label: string; value: string }>,
    opts?: { id?: string; variant?: string; value?: any; displayStyle?: string; filterable?: boolean }
  ): string;
  root(children: string[]): this;
  listCard(opts: {
    title: string;
    items: Array<{ assetId?: string; assetType?: string; title: string; price?: string; trailingLabel?: string; emphasis?: string }>;
    fallbackText?: string;
    uuid?: string;
  }): this;
  build(opts?: { uuid?: string; surfaceId?: string; type?: string; wrapped?: boolean }): {
    uuid: string;
    data: string;
    type: string;
    fallback?: string;
  };
}
export declare function sendA2UIWidget(
  client: any,
  jid: string,
  options: {
    a2ui: A2UI;
    bodyText?: string;
    footer?: string;
    buttons?: Array<{ name?: string; params?: string | Record<string, any> }>;
    contextInfo?: Record<string, any>;
    expiration?: number;
    quoted?: any;
    type?: string;
    wrapped?: boolean;
    singleScreen?: boolean;
  }
): Promise<any>;

// AnchorGuard (anti force-close)
export interface AnchorGuardOptions {
  autoDelete?: boolean;
  deleteMode?: "auto" | "everyone" | "me";
  guardIncoming?: boolean;
  guardOutgoing?: boolean;
  blockOnBug?: boolean;
  selfOnly?: boolean;
  thresholds?: Record<string, number>;
  onDetect?: (event: {
    direction: "incoming" | "outgoing" | "group-add";
    jid: string;
    sender?: string;
    message?: any;
    content?: any;
    reasons: string[];
    burst?: boolean;
  }) => void | Promise<void>;
  proto?: any;
  burstThreshold?: number;
  burstWindowMs?: number;
  kickOnBurst?: boolean;
  guardGroupAdds?: boolean;
  metaAiNumbers?: boolean;
  ownJid?: string;
  logger?: any;
}

export declare const ANCHORGUARD_DEFAULTS: Record<string, number>;
export declare function detectBug(
  message: any,
  options?: Record<string, any>
): { flagged: boolean; reasons: string[] };
export declare function createAnchorGuard(
  sock: any,
  options?: AnchorGuardOptions
): { detect: (message: any) => { flagged: boolean; reasons: string[] }; stop: () => void };
export declare const createAntiBugGuard: typeof createAnchorGuard;

// Media processor
export declare function resizeImage(
  buffer: Buffer,
  opts?: { width?: number; height?: number; fit?: string; format?: "jpeg" | "png" | "webp"; quality?: number }
): Promise<Buffer>;
export declare function convertToWhatsAppVideo(
  buffer: Buffer,
  opts?: { maxWidth?: number; videoBitrate?: string; audioBitrate?: string }
): Promise<Buffer>;
export declare function convertToOpusAudio(
  buffer: Buffer,
  opts?: { bitrate?: string; channels?: number; sampleRate?: number }
): Promise<Buffer>;
export declare function getVideoThumbnail(
  buffer: Buffer,
  timeSec?: number,
  opts?: { width?: number; height?: number }
): Promise<Buffer>;
export declare function probeMedia(
  buffer: Buffer,
  mimeType?: string
): Promise<{ duration?: number; bitrate?: number; container?: string; codec?: string }>;
export declare function getMp4Duration(buffer: Buffer, opts?: { silent?: boolean }): number;
