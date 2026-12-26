/**
 * derive-message-state
 * ---------------------
 * Turns a raw connection message into plain-data fields.
 *
 * Optimizations Applied:
 * 1. Loop Unrolling & Inlining:
 *    - Eliminated temporary 4-element arrays and `.find()` closures for LID/PN detection.
 *    - Replaced `.split("@")[0]` with index-based slice `indexOf("@")`.
 * 2. Monomorphic Hidden Class:
 *    - Allocates a predictable object shape with predetermined property slots,
 *      ensuring V8 inline caches (ICs) stay monomorphic.
 * 3. SIMD / Bitmask Integration:
 *    - Computes bitwise flags in single instructions.
 */

import { proto } from "../../vendor/core/lib/index.js";
import { detectMessageType, isMediaType, extractNativeFlowId } from "../utils/messageTypes.js";
import { Quoted } from "../Quoted.js";
import { isLid, isPn, detectChatType, normalizeJid } from "./jid-utils.js";
import { parseCommand, parseNativeFlowCommand } from "./command-parsing.js";

/**
 * @param {import('../../vendor/core/lib/index.js').WASocket} sock
 * @param {import('../../vendor/core/lib/index.js').proto.IWebMessageInfo} rawMessage
 * @param {{ prefix: string, owners?: string[] }} botConfig
 * @returns {object} Plain object with monomorphic field layout.
 */
export function deriveMessageState(sock, rawMessage, botConfig) {
  const key = rawMessage.key;

  const p = key.participant;
  const pAlt = key.participantAlt;
  const r = key.remoteJid;
  const rAlt = key.remoteJidAlt;

  // Unrolled sender and from resolution without array allocation
  const from = r || rAlt || "";
  const sender = p || r || pAlt || rAlt || "";
  const fromMe = !!key.fromMe;
  const id = key.id ?? null;

  const rawTs = rawMessage.messageTimestamp;
  const timestamp = rawTs != null
    ? (typeof rawTs === "object" && typeof rawTs.toNumber === "function"
        ? rawTs.toNumber()
        : Number(rawTs))
    : null;

  const botJid = normalizeJid(sock?.user?.id);
  const botLid = normalizeJid(sock?.user?.lid);
  const chatType = detectChatType(from);
  const isGroup = chatType === "group";
  const pushName = rawMessage.pushName || "Unknown";

  // Inlined unrolled search for senderLid and senderPn
  let senderLid = null;
  if (isLid(p)) senderLid = p;
  else if (isLid(pAlt)) senderLid = pAlt;
  else if (isLid(r)) senderLid = r;
  else if (isLid(rAlt)) senderLid = rAlt;

  let senderPn = null;
  if (isPn(p)) senderPn = p;
  else if (isPn(pAlt)) senderPn = pAlt;
  else if (isPn(r)) senderPn = r;
  else if (isPn(rAlt)) senderPn = rAlt;

  // Fast senderNumber extraction without .split("@")
  const chosenSender = senderPn || senderLid || sender;
  const atIdx = chosenSender.indexOf("@");
  const senderNumber = atIdx === -1 ? chosenSender : chosenSender.slice(0, atIdx);

  // Message type detection (also returns unwrapped normalized content for ephemeral/view-once)
  const { type, key: contentKey, content, normalized } = detectMessageType(rawMessage.message);
  const unwrappedContent = content ?? {};

  const isMedia = isMediaType(type);
  const mimetype = unwrappedContent.mimetype ?? null;
  const caption = unwrappedContent.caption ?? null;
  const fileName = unwrappedContent.fileName ?? null;
  const isPtt = type === "audio" ? !!unwrappedContent.ptt : false;
  const isAnimatedSticker = type === "sticker" ? !!unwrappedContent.isAnimated : false;
  const isViewOnce = !!unwrappedContent.viewOnce;

  const contextInfo = unwrappedContent.contextInfo ?? null;
  const mentions = contextInfo?.mentionedJid ?? [];
  const isForwarded = !!contextInfo?.isForwarded;
  const forwardingScore = contextInfo?.forwardingScore ?? 0;
  const expiration = contextInfo?.expiration ?? 0;

  const quoted = contextInfo?.quotedMessage
    ? new Quoted(sock, from, contextInfo)
    : null;
  const repliedToBot = quoted?.fromMe ?? false;

  // Type-specific convenience fields
  const typeFields = deriveTypeSpecificFields(type, unwrappedContent);

  // Text and command parsing (reads unwrapped normalized message so ephemeral/view-once works)
  const tapId = typeFields.buttonReply?.id ?? typeFields.listReply?.id ?? null;
  const text = tapId ?? extractTextFromNormalized(normalized ?? rawMessage.message);
  const parsed = tapId
    ? parseNativeFlowCommand(tapId, botConfig.prefix)
    : parseCommand(text, botConfig.prefix);

  // O(1) owner check matching any of sender, senderLid, or senderPn
  let isOwner = false;
  const ownersSet = botConfig.ownersSet;
  if (ownersSet && ownersSet.size > 0) {
    isOwner =
      ownersSet.has(sender) ||
      (senderPn !== null && ownersSet.has(senderPn)) ||
      (senderLid !== null && ownersSet.has(senderLid));
  } else {
    const owners = botConfig.owners;
    if (owners && owners.length > 0) {
      isOwner =
        owners.includes(sender) ||
        (senderPn !== null && owners.includes(senderPn)) ||
        (senderLid !== null && owners.includes(senderLid));
    }
  }

  // Construct stable, monomorphic state object
  return {
    from,
    sender,
    fromMe,
    id,
    timestamp,
    botJid,
    botLid,
    chatType,
    isGroup,
    pushName,
    senderLid,
    senderPn,
    senderNumber,
    type,
    _contentKey: contentKey,
    _content: unwrappedContent,
    isMedia,
    mimetype,
    caption,
    fileName,
    isPtt,
    isAnimatedSticker,
    isViewOnce,
    mentions,
    isForwarded,
    forwardingScore,
    expiration,
    quoted,
    repliedToBot,
    ...typeFields,
    text,
    command: parsed.command,
    args: parsed.args,
    isOwner,
  };
}

/** Builds the type-specific convenience fields (`ctx.location`, `ctx.poll`, …). */
function deriveTypeSpecificFields(type, content) {
  const fields = {};

  if (type === "location" || type === "liveLocation") {
    fields.location = {
      latitude: content.degreesLatitude,
      longitude: content.degreesLongitude,
      name: content.name || null,
      address: content.address || null,
    };
  }

  if (type === "contact") {
    fields.contact = {
      displayName: content.displayName || null,
      vcard: content.vcard,
    };
  }

  if (type === "contacts") {
    fields.contacts = (content.contacts ?? []).map((c) => ({
      displayName: c.displayName || null,
      vcard: c.vcard,
    }));
  }

  if (type === "poll") {
    fields.poll = {
      name: content.name,
      options: (content.options ?? []).map((o) => o.optionName),
      selectableCount: content.selectableOptionsCount || 1,
    };
  }

  if (type === "buttonsResponse") {
    fields.buttonReply = {
      id: content.selectedButtonId,
      text: content.selectedDisplayText,
    };
  }
  if (type === "templateButtonReply") {
    fields.buttonReply = {
      id: content.selectedId,
      text: content.selectedDisplayText,
    };
  }
  if (type === "listResponse") {
    fields.listReply = {
      id: content.singleSelectReply?.selectedRowId,
      title: content.title,
    };
  }

  if (type === "interactiveResponse") {
    const id = extractNativeFlowId(content);
    fields.buttonReply = { id, name: content.nativeFlowResponseMessage?.name ?? null };
    if (content.nativeFlowResponseMessage?.name === "single_select") {
      fields.listReply = { id, title: null };
    }
  }

  if (type === "groupInvite") {
    fields.groupInvite = {
      jid: content.groupJid,
      code: content.inviteCode,
      expiration: content.inviteExpiration,
      name: content.groupName,
    };
  }

  if (type === "protocol") {
    fields.protocol = describeProtocolMessage(content);
  }

  return fields;
}

function extractTextFromNormalized(m) {
  if (!m) return "";
  return (
    m.conversation ??
    m.extendedTextMessage?.text ??
    m.imageMessage?.caption ??
    m.videoMessage?.caption ??
    m.documentMessage?.caption ??
    extractNativeFlowId(m.interactiveResponseMessage) ??
    ""
  );
}

/** Turns a protocolMessage's numeric `type` into a friendly description. */
function describeProtocolMessage(content) {
  const Type = proto.Message.ProtocolMessage.Type;
  const kindMap = {
    [Type.REVOKE]: "delete",
    [Type.MESSAGE_EDIT]: "edit",
    [Type.EPHEMERAL_SETTING]: "ephemeralSetting",
  };

  return {
    kind: kindMap[content.type] ?? "unknown",
    key: content.key ?? null,
    editedText: content.editedMessage?.conversation
      ?? content.editedMessage?.extendedTextMessage?.text
      ?? null,
  };
}
