export { Bot }           from "./Bot.js";
export { Context }       from "./Context.js";
export { Quoted }        from "./Quoted.js";
export { PluginManager } from "./PluginManager.js";
export { loadPlugins }   from "./loader.js";

// Media + message-type utilities (advanced use — Context wraps these already).
export { downloadMedia, saveMedia, resolveMediaSource, resolveThumbnail, resolveHighQualityThumbnail, toVcard } from "./media.js";
export { detectMessageType, isMediaType, extractPlainText } from "./utils/messageTypes.js";

// Built-in middlewares (auto-registered by Bot).
// Exported here for advanced users who need manual composition.
export * as middlewares from "./middlewares/index.js";

// Config utilities.
export { loadConfig, parse as parseConfig } from "./config/parser.js";

// High-performance engine primitives (Flynn's Taxonomy, compiler optimizations, LRU, rate limiter)
export * as engine from "./engine/index.js";
export { FastLRUCache, PartitionQueue, OutboundRateLimiter, WorkerPool } from "./engine/index.js";

// Gemini-style CLI & Web Dashboard GUI
export * as ui from "./ui/index.js";
export { BotifyCLI, WebDashboard, qrToSvg } from "./ui/index.js";

// Low-level core re-exports for dropping down to raw connection API.
export {
  DisconnectReason,
  useMultiFileAuthState,
  Dugong,
} from "../vendor/core/lib/index.js";

// Rich-message re-exports (advanced use — Context's send* methods wrap
// these already; grab these directly if you need to build content by hand,
// e.g. outside of a Context, in a cron job, or for sock.sendMessage()).
export {
  makeStickerPack,
  RichSubMessageType,
  CodeHighlightType,
  tokenizeCode,
  tokenizeCodeV2,
  generateTableContent,
  generateTableContentV2,
  toTableMetadataV2,
  generateListContent,
  generateCodeBlockContent,
  generateCodeBlockContentV2,
  generateLinkContent,
  generateLinkContentV2,
  generateRichMessageContent,
  generateUnifiedResponseContent,
  captureUnifiedResponse,
  // USync username protocol
  USyncUsernameProtocol,
  // Rich WebUI (inline HTML)
  WEBUI_PRIMITIVE_TYPENAME,
  DEFAULT_BOT_JID,
  DEFAULT_FORWARD_ORIGIN,
  WEBUI_MAX_PAYLOAD_BYTES,
  generateWebuiMessageId,
  buildWebuiMessage,
  sendInlineWebUI,
  // A2UI widgets
  A2UI,
  sendA2UIWidget,
  // AnchorGuard (anti force-close)
  ANCHORGUARD_DEFAULTS,
  detectBug,
  createAnchorGuard,
  createAntiBugGuard,
  // Media processor (lazy sharp/fluent-ffmpeg/music-metadata)
  resizeImage,
  convertToWhatsAppVideo,
  convertToOpusAudio,
  getVideoThumbnail,
  probeMedia,
  getMp4Duration,
} from "../vendor/core/lib/index.js";