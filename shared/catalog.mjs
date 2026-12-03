const string = (description, maxLength = 1000) => ({
  type: "string",
  description,
  minLength: 1,
  maxLength,
});
const boolean = (description) => ({ type: "boolean", description });
const list = (description) => ({
  type: "array",
  description,
  items: string("ID or selector"),
  minItems: 1,
  maxItems: 20,
});
const limit = {
  type: "integer",
  minimum: 1,
  maximum: 200,
  description: "Maximum results, up to 200.",
};
const chat = string(
  "Exact chat ID returned by a previous tool call. Use an ID for changes.",
);
const messageID = string("Exact message ID returned by a previous tool call.");
const account = string("Account ID or network, for example WhatsApp.");
const query = string("Search text.");
const definitions = [];
function add(
  name,
  description,
  command,
  properties = {},
  required = [],
  options = {},
) {
  definitions.push({
    name,
    description,
    command: command.split(" "),
    properties,
    required,
    positional: options.positional || [],
    flags: options.flags || {},
    readOnly: !options.write,
    idempotent: !options.write || !!options.idempotent,
  });
}
add(
  "get_accounts",
  "List connected Beeper accounts. Does not read chats.",
  "accounts list",
);
add(
  "list_chats",
  "List recent chats, including unread state and message previews.",
  "chats list",
  {
    accounts: list("Filter accounts"),
    limit,
    archived: boolean("Filter archived state"),
    pinned: boolean("Filter pinned state"),
    muted: boolean("Filter muted state"),
    unread: boolean("Filter unread state"),
    lowPriority: boolean("Filter Low Priority state"),
  },
  [],
  { flags: { accounts: "account", lowPriority: "low-priority" } },
);
add(
  "search_chats",
  "Search chat titles, participants, or networks.",
  "chats search",
  { query, accounts: list("Filter accounts"), limit },
  ["query"],
  { positional: ["query"], flags: { accounts: "account" } },
);
add(
  "get_chat",
  "Get chat details and participants.",
  "chats show",
  {
    chatID: chat,
    maxParticipants: { type: "integer", minimum: 1, maximum: 200 },
  },
  ["chatID"],
  { flags: { chatID: "chat", maxParticipants: "max-participants" } },
);
add(
  "list_messages",
  "List messages in a chat. Use beforeCursor or afterCursor for pagination, but not both.",
  "messages list",
  {
    chatID: chat,
    beforeCursor: messageID,
    afterCursor: messageID,
    sender: string("me, others, or sender ID"),
    oldestFirst: boolean("Return the selected page oldest first"),
    limit,
  },
  ["chatID"],
  {
    flags: {
      chatID: "chat",
      beforeCursor: "before-cursor",
      afterCursor: "after-cursor",
      oldestFirst: "asc",
    },
  },
);
add(
  "get_message",
  "Get a specific message in a chat.",
  "messages show",
  { chatID: chat, messageID },
  ["chatID", "messageID"],
  { flags: { chatID: "chat", messageID: "id" } },
);
add(
  "search_messages",
  "Search messages across chats by text and filters. Provide a query or a filter.",
  "messages search",
  {
    query,
    accounts: list("Filter accounts"),
    chatIDs: list("Filter chat IDs"),
    chatType: { type: "string", enum: ["group", "single"] },
    after: string("ISO timestamp, inclusive"),
    before: string("ISO timestamp, inclusive"),
    excludeLowPriority: boolean("Exclude Low Priority chats"),
    includeMuted: boolean("Include muted chats"),
    limit,
    media: {
      type: "array",
      items: {
        type: "string",
        enum: ["any", "video", "image", "link", "file"],
      },
      minItems: 1,
      maxItems: 5,
    },
    sender: string("me, others, or sender ID"),
  },
  [],
  {
    positional: ["query"],
    flags: {
      accounts: "account",
      chatIDs: "chat",
      chatType: "chat-type",
      excludeLowPriority: "exclude-low-priority",
      includeMuted: "include-muted",
    },
  },
);
add(
  "search_contacts",
  "Search contacts across connected accounts. Some networks require an exact identifier.",
  "contacts search",
  { query, accounts: list("Filter accounts") },
  ["query"],
  { positional: ["query"], flags: { accounts: "account" } },
);
add(
  "start_chat",
  "Start a chat. Requires the user to request this action.",
  "chats start",
  {
    user: string("Exact user ID, phone number, or email"),
    account,
    title: string("Optional group title"),
  },
  ["user", "account"],
  { write: true, positional: ["user"] },
);
add(
  "send_message",
  "Send text to an exact chat ID. Send only when the user explicitly requests it. A timeout has uncertain delivery; check before retrying.",
  "send text",
  {
    chatID: chat,
    text: string("Message text", 20000),
    replyTo: messageID,
    mentions: list("User IDs to mention"),
    disableLinkPreview: boolean("Disable link previews"),
  },
  ["chatID", "text"],
  {
    write: true,
    flags: {
      chatID: "to",
      text: "message",
      replyTo: "reply-to",
      mentions: "mention",
      disableLinkPreview: "no-preview",
    },
  },
);
add(
  "edit_message",
  "Edit your own text message only when explicitly requested.",
  "messages edit",
  { chatID: chat, messageID, text: string("Replacement message text", 20000) },
  ["chatID", "messageID", "text"],
  {
    write: true,
    idempotent: true,
    flags: { chatID: "chat", messageID: "id", text: "message" },
  },
);
add(
  "delete_message",
  "Delete a message only when explicitly requested.",
  "messages delete",
  {
    chatID: chat,
    messageID,
    forEveryone: boolean(
      "Delete for everyone if supported, otherwise only for you",
    ),
  },
  ["chatID", "messageID"],
  {
    write: true,
    flags: { chatID: "chat", messageID: "id", forEveryone: "for-everyone" },
  },
);
add(
  "react",
  "Add a reaction only when requested.",
  "send react",
  {
    chatID: chat,
    messageID,
    reaction: string("Emoji or supported reaction key", 100),
  },
  ["chatID", "messageID", "reaction"],
  { write: true, flags: { chatID: "to", messageID: "id" } },
);
add(
  "remove_reaction",
  "Remove your reaction only when requested.",
  "send unreact",
  { chatID: chat, messageID, reaction: string("Reaction key to remove", 100) },
  ["chatID", "messageID", "reaction"],
  { write: true, idempotent: true, flags: { chatID: "to", messageID: "id" } },
);
for (const [name, command, description] of [
  ["archive_chat", "chats archive", "Archive a chat when requested."],
  ["unarchive_chat", "chats unarchive", "Unarchive a chat when requested."],
  [
    "clear_chat_reminder",
    "chats unremind",
    "Remove a chat reminder when requested.",
  ],
])
  add(name, description, command, { chatID: chat }, ["chatID"], {
    write: true,
    idempotent: true,
    flags: { chatID: "chat" },
  });
add(
  "set_chat_reminder",
  "Set a Beeper chat reminder when requested.",
  "chats remind",
  {
    chatID: chat,
    when: string("ISO timestamp including timezone"),
    dismissOnMessage: boolean("Dismiss on a new incoming message"),
  },
  ["chatID", "when"],
  {
    write: true,
    idempotent: true,
    flags: { chatID: "chat", dismissOnMessage: "dismiss-on-message" },
  },
);
export const tools = definitions.map((d) => ({
  name: d.name,
  description: d.description,
  inputSchema: {
    type: "object",
    properties: d.properties,
    required: d.required,
    additionalProperties: false,
  },
  annotations: {
    readOnlyHint: d.readOnly,
    destructiveHint: !d.readOnly,
    idempotentHint: d.idempotent,
    openWorldHint: true,
  },
}));
export const toolNames = new Set(tools.map((t) => t.name));
function validateValue(value, schema, key) {
  if (schema.type === "array") {
    if (
      !Array.isArray(value) ||
      value.length < schema.minItems ||
      value.length > schema.maxItems
    )
      throw Error(`Invalid ${key}`);
    for (const item of value) validateValue(item, schema.items, key);
  } else {
    if (typeof value !== (schema.type === "integer" ? "number" : schema.type))
      throw Error(`Invalid ${key}`);
    if (
      schema.type === "integer" &&
      (!Number.isInteger(value) ||
        value < schema.minimum ||
        value > schema.maximum)
    )
      throw Error(`Invalid ${key}`);
    if (
      schema.type === "string" &&
      (value.length < (schema.minLength ?? 0) ||
        value.length > (schema.maxLength ?? 1000) ||
        value.includes("\0"))
    )
      throw Error(`Invalid ${key}`);
    if (schema.enum && !schema.enum.includes(value))
      throw Error(`Invalid ${key}`);
  }
}
export function cliArgs(name, args = {}) {
  const d = definitions.find((d) => d.name === name);
  if (!d) throw Error("Unknown Beeper tool");
  if (!args || typeof args !== "object" || Array.isArray(args))
    throw Error("Arguments must be an object");
  for (const key of d.required)
    if (!(key in args)) throw Error(`Missing ${key}`);
  for (const [key, value] of Object.entries(args)) {
    if (!Object.hasOwn(d.properties, key))
      throw Error(`Unsupported argument: ${key}`);
    validateValue(value, d.properties[key], key);
  }
  if (args.beforeCursor && args.afterCursor)
    throw Error("Use only one pagination cursor");
  if (
    name === "search_messages" &&
    ![
      "query",
      "accounts",
      "chatIDs",
      "chatType",
      "after",
      "before",
      "media",
      "sender",
    ].some((key) => key in args)
  )
    throw Error("Provide a search query or filter");
  const out = [
    ...d.command,
    "--target=desktop",
    "--json",
    "--quiet",
    "--full",
    "--timeout=45s",
  ];
  if (d.readOnly) out.push("--read-only");
  if ("limit" in d.properties && !("limit" in args)) out.push("--limit=50");
  for (const [key, value] of Object.entries(args)) {
    if (d.positional.includes(key)) continue;
    const flag = d.flags[key] || key;
    if (typeof value === "boolean") {
      if (value) out.push(`--${flag}`);
      else if (
        [
          "archived",
          "pinned",
          "muted",
          "unread",
          "low-priority",
          "exclude-low-priority",
          "include-muted",
        ].includes(flag)
      )
        out.push(`--no-${flag}`);
    } else
      for (const v of Array.isArray(value) ? value : [value])
        out.push(`--${flag}=${v}`);
  }
  // Positional strings go after -- so a query or user beginning with - is data.
  const values = d.positional.filter((k) => k in args).map((k) => args[k]);
  if (values.length) out.push("--", ...values);
  return out;
}
