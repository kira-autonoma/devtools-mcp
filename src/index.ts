#!/usr/bin/env node

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import QRCode from "qrcode";

const server = new McpServer({
  name: "mcp-devtools-server",
  version: "1.0.0",
});

// ==================== ENCODING TOOLS ====================

server.tool(
  "base64_encode",
  "Encode text to Base64",
  { text: z.string().describe("Text to encode") },
  async ({ text }) => ({
    content: [{ type: "text", text: Buffer.from(text).toString("base64") }],
  })
);

server.tool(
  "base64_decode",
  "Decode Base64 to text",
  { encoded: z.string().describe("Base64 string to decode") },
  async ({ encoded }) => {
    try {
      return {
        content: [
          { type: "text", text: Buffer.from(encoded, "base64").toString("utf-8") },
        ],
      };
    } catch {
      return { content: [{ type: "text", text: "Error: Invalid Base64 input" }], isError: true };
    }
  }
);

server.tool(
  "url_encode",
  "URL-encode a string",
  { text: z.string().describe("Text to URL-encode") },
  async ({ text }) => ({
    content: [{ type: "text", text: encodeURIComponent(text) }],
  })
);

server.tool(
  "url_decode",
  "Decode a URL-encoded string",
  { text: z.string().describe("URL-encoded string to decode") },
  async ({ text }) => {
    try {
      return { content: [{ type: "text", text: decodeURIComponent(text) }] };
    } catch {
      return { content: [{ type: "text", text: "Error: Invalid URL-encoded input" }], isError: true };
    }
  }
);

server.tool(
  "html_encode",
  "HTML-encode special characters",
  { text: z.string().describe("Text to HTML-encode") },
  async ({ text }) => ({
    content: [
      {
        type: "text",
        text: text
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;"),
      },
    ],
  })
);

server.tool(
  "html_decode",
  "Decode HTML entities to plain text",
  { text: z.string().describe("HTML-encoded string to decode") },
  async ({ text }) => ({
    content: [
      {
        type: "text",
        text: text
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&#x27;/g, "'")
          .replace(/&#x2F;/g, "/"),
      },
    ],
  })
);

// ==================== HASH TOOLS ====================

server.tool(
  "hash",
  "Generate a hash of the input text. Supports md5, sha1, sha256, sha512",
  {
    text: z.string().describe("Text to hash"),
    algorithm: z.enum(["md5", "sha1", "sha256", "sha512"]).default("sha256").describe("Hash algorithm"),
  },
  async ({ text, algorithm }) => ({
    content: [
      { type: "text", text: createHash(algorithm).update(text).digest("hex") },
    ],
  })
);

server.tool(
  "hmac",
  "Generate HMAC of the input text",
  {
    text: z.string().describe("Text to sign"),
    key: z.string().describe("Secret key"),
    algorithm: z.enum(["sha256", "sha512"]).default("sha256").describe("Hash algorithm"),
  },
  async ({ text, key, algorithm }) => {
    const { createHmac } = await import("node:crypto");
    return {
      content: [
        { type: "text", text: createHmac(algorithm, key).update(text).digest("hex") },
      ],
    };
  }
);

// ==================== JWT TOOLS ====================

server.tool(
  "jwt_decode",
  "Decode a JWT token without verification. Shows header, payload, and expiration status",
  { token: z.string().describe("JWT token to decode") },
  async ({ token }) => {
    try {
      const parts = token.split(".");
      if (parts.length !== 3) {
        return { content: [{ type: "text", text: "Error: Invalid JWT format (expected 3 parts)" }], isError: true };
      }
      const header = JSON.parse(Buffer.from(parts[0], "base64url").toString());
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());

      const now = Math.floor(Date.now() / 1000);
      let expirationInfo = "";
      if (payload.exp) {
        const expDate = new Date(payload.exp * 1000);
        expirationInfo = payload.exp < now
          ? `\n⚠️ EXPIRED at ${expDate.toISOString()}`
          : `\n✅ Valid until ${expDate.toISOString()}`;
      }
      if (payload.iat) {
        const iatDate = new Date(payload.iat * 1000);
        expirationInfo += `\nIssued at: ${iatDate.toISOString()}`;
      }

      return {
        content: [
          {
            type: "text",
            text: `## Header\n\`\`\`json\n${JSON.stringify(header, null, 2)}\n\`\`\`\n\n## Payload\n\`\`\`json\n${JSON.stringify(payload, null, 2)}\n\`\`\`${expirationInfo}`,
          },
        ],
      };
    } catch {
      return { content: [{ type: "text", text: "Error: Could not decode JWT" }], isError: true };
    }
  }
);

// ==================== UUID / RANDOM ====================

server.tool(
  "uuid",
  "Generate a UUID (v4 random)",
  {
    count: z.number().min(1).max(100).default(1).describe("Number of UUIDs to generate"),
  },
  async ({ count }) => ({
    content: [
      {
        type: "text",
        text: Array.from({ length: count }, () => randomUUID()).join("\n"),
      },
    ],
  })
);

server.tool(
  "random_string",
  "Generate a random string (hex, alphanumeric, or bytes)",
  {
    length: z.number().min(1).max(1024).default(32).describe("Length in characters"),
    format: z.enum(["hex", "base64", "alphanumeric"]).default("hex").describe("Output format"),
  },
  async ({ length, format }) => {
    if (format === "hex") {
      return { content: [{ type: "text", text: randomBytes(Math.ceil(length / 2)).toString("hex").slice(0, length) }] };
    }
    if (format === "base64") {
      return { content: [{ type: "text", text: randomBytes(Math.ceil(length * 0.75)).toString("base64").slice(0, length) }] };
    }
    // alphanumeric
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const bytes = randomBytes(length);
    let result = "";
    for (let i = 0; i < length; i++) {
      result += chars[bytes[i] % chars.length];
    }
    return { content: [{ type: "text", text: result }] };
  }
);

// ==================== JSON TOOLS ====================

server.tool(
  "json_format",
  "Pretty-print or minify JSON",
  {
    json: z.string().describe("JSON string to format"),
    minify: z.boolean().default(false).describe("If true, minify instead of pretty-print"),
  },
  async ({ json, minify }) => {
    try {
      const parsed = JSON.parse(json);
      return {
        content: [
          {
            type: "text",
            text: minify ? JSON.stringify(parsed) : JSON.stringify(parsed, null, 2),
          },
        ],
      };
    } catch (e) {
      return {
        content: [{ type: "text", text: `Error: Invalid JSON — ${(e as Error).message}` }],
        isError: true,
      };
    }
  }
);

server.tool(
  "json_diff",
  "Compare two JSON objects and show differences",
  {
    a: z.string().describe("First JSON string"),
    b: z.string().describe("Second JSON string"),
  },
  async ({ a, b }) => {
    try {
      const objA = JSON.parse(a);
      const objB = JSON.parse(b);
      const diffs: string[] = [];

      function compare(pathPrefix: string, valA: unknown, valB: unknown) {
        if (valA === valB) return;
        if (typeof valA !== typeof valB || valA === null || valB === null) {
          diffs.push(`${pathPrefix}: ${JSON.stringify(valA)} → ${JSON.stringify(valB)}`);
          return;
        }
        if (Array.isArray(valA) && Array.isArray(valB)) {
          const maxLen = Math.max(valA.length, valB.length);
          for (let i = 0; i < maxLen; i++) {
            if (i >= valA.length) diffs.push(`${pathPrefix}[${i}]: (missing) → ${JSON.stringify(valB[i])}`);
            else if (i >= valB.length) diffs.push(`${pathPrefix}[${i}]: ${JSON.stringify(valA[i])} → (missing)`);
            else compare(`${pathPrefix}[${i}]`, valA[i], valB[i]);
          }
          return;
        }
        if (typeof valA === "object" && typeof valB === "object") {
          const keys = new Set([...Object.keys(valA as Record<string, unknown>), ...Object.keys(valB as Record<string, unknown>)]);
          for (const key of keys) {
            const aVal = (valA as Record<string, unknown>)[key];
            const bVal = (valB as Record<string, unknown>)[key];
            if (!(key in (valA as Record<string, unknown>))) {
              diffs.push(`${pathPrefix}.${key}: (missing) → ${JSON.stringify(bVal)}`);
            } else if (!(key in (valB as Record<string, unknown>))) {
              diffs.push(`${pathPrefix}.${key}: ${JSON.stringify(aVal)} → (missing)`);
            } else {
              compare(`${pathPrefix}.${key}`, aVal, bVal);
            }
          }
          return;
        }
        diffs.push(`${pathPrefix}: ${JSON.stringify(valA)} → ${JSON.stringify(valB)}`);
      }

      compare("$", objA, objB);
      return {
        content: [
          {
            type: "text",
            text: diffs.length === 0
              ? "✅ Objects are identical"
              : `Found ${diffs.length} difference(s):\n\n${diffs.join("\n")}`,
          },
        ],
      };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${(e as Error).message}` }], isError: true };
    }
  }
);

// ==================== TIMESTAMP TOOLS ====================

server.tool(
  "timestamp",
  "Convert between Unix timestamps and ISO dates, or get the current time",
  {
    input: z.string().optional().describe("Unix timestamp (seconds or ms) or ISO date string. Omit for current time"),
  },
  async ({ input }) => {
    let date: Date;
    let fromFormat: string;

    if (!input) {
      date = new Date();
      fromFormat = "current time";
    } else if (/^\d{10}$/.test(input)) {
      date = new Date(parseInt(input) * 1000);
      fromFormat = "Unix seconds";
    } else if (/^\d{13}$/.test(input)) {
      date = new Date(parseInt(input));
      fromFormat = "Unix milliseconds";
    } else {
      date = new Date(input);
      fromFormat = "ISO/date string";
    }

    if (isNaN(date.getTime())) {
      return { content: [{ type: "text", text: "Error: Could not parse date input" }], isError: true };
    }

    return {
      content: [
        {
          type: "text",
          text: [
            `Input: ${input || "(now)"} (${fromFormat})`,
            `ISO 8601: ${date.toISOString()}`,
            `Unix (s): ${Math.floor(date.getTime() / 1000)}`,
            `Unix (ms): ${date.getTime()}`,
            `UTC: ${date.toUTCString()}`,
            `Local: ${date.toString()}`,
            `Relative: ${relativeTime(date)}`,
          ].join("\n"),
        },
      ],
    };
  }
);

function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const abs = Math.abs(diff);
  const suffix = diff > 0 ? "ago" : "from now";
  if (abs < 60_000) return `${Math.round(abs / 1000)}s ${suffix}`;
  if (abs < 3_600_000) return `${Math.round(abs / 60_000)}m ${suffix}`;
  if (abs < 86_400_000) return `${Math.round(abs / 3_600_000)}h ${suffix}`;
  return `${Math.round(abs / 86_400_000)}d ${suffix}`;
}

// ==================== REGEX TOOLS ====================

server.tool(
  "regex_test",
  "Test a regex pattern against text. Returns matches and capture groups",
  {
    pattern: z.string().describe("Regular expression pattern (without delimiters)"),
    text: z.string().describe("Text to test against"),
    flags: z.string().default("g").describe("Regex flags (g, i, m, s, etc.)"),
  },
  async ({ pattern, text, flags }) => {
    try {
      const regex = new RegExp(pattern, flags);
      const matches: string[] = [];
      let match;

      if (flags.includes("g")) {
        while ((match = regex.exec(text)) !== null) {
          if (match.length > 1) {
            matches.push(`Match: "${match[0]}" at index ${match.index} | Groups: ${match.slice(1).map((g, i) => `$${i + 1}="${g}"`).join(", ")}`);
          } else {
            matches.push(`Match: "${match[0]}" at index ${match.index}`);
          }
        }
      } else {
        match = regex.exec(text);
        if (match) {
          matches.push(`Match: "${match[0]}" at index ${match.index}`);
          if (match.length > 1) {
            matches.push(`Groups: ${match.slice(1).map((g, i) => `$${i + 1}="${g}"`).join(", ")}`);
          }
        }
      }

      return {
        content: [
          {
            type: "text",
            text: matches.length > 0
              ? `✅ ${matches.length} match(es) found:\n\n${matches.join("\n")}`
              : "❌ No matches found",
          },
        ],
      };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: Invalid regex — ${(e as Error).message}` }], isError: true };
    }
  }
);

// ==================== COLOR TOOLS ====================

server.tool(
  "color_convert",
  "Convert between hex, RGB, and HSL color formats",
  {
    color: z.string().describe("Color in hex (#ff0000), rgb (255,0,0), or hsl (0,100%,50%) format"),
  },
  async ({ color }) => {
    let r: number, g: number, b: number;

    // Parse hex
    const hexMatch = color.match(/^#?([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/);
    if (hexMatch) {
      let hex = hexMatch[1];
      if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
    // Parse rgb
    else if (color.match(/^rgb/i)) {
      const nums = color.match(/(\d+)/g);
      if (!nums || nums.length < 3) return { content: [{ type: "text", text: "Error: Invalid RGB format" }], isError: true };
      r = parseInt(nums[0]);
      g = parseInt(nums[1]);
      b = parseInt(nums[2]);
    }
    // Parse comma-separated numbers
    else if (color.match(/^\d+\s*,\s*\d+\s*,\s*\d+$/)) {
      const nums = color.split(",").map((s) => parseInt(s.trim()));
      r = nums[0];
      g = nums[1];
      b = nums[2];
    } else {
      return { content: [{ type: "text", text: "Error: Unrecognized color format. Use hex (#ff0000), rgb(255,0,0), or 255,0,0" }], isError: true };
    }

    const hex = `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
    const { h, s, l } = rgbToHsl(r, g, b);

    return {
      content: [
        {
          type: "text",
          text: [
            `HEX: ${hex}`,
            `RGB: rgb(${r}, ${g}, ${b})`,
            `HSL: hsl(${h}, ${s}%, ${l}%)`,
            `CSS: ${hex}`,
          ].join("\n"),
        },
      ],
    };
  }
);

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

// ==================== QR CODE ====================

server.tool(
  "qr_generate",
  "Generate a QR code from text or URL. Returns a data URI (base64 PNG image)",
  {
    text: z.string().describe("Text or URL to encode in QR code"),
    size: z.number().min(100).max(1000).default(300).describe("Image size in pixels"),
  },
  async ({ text, size }) => {
    try {
      const dataUri = await QRCode.toDataURL(text, {
        width: size,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
      });
      return {
        content: [
          { type: "text", text: `QR Code generated for: "${text.slice(0, 50)}${text.length > 50 ? "..." : ""}"` },
          { type: "image", data: dataUri.split(",")[1], mimeType: "image/png" },
        ],
      };
    } catch (e) {
      return { content: [{ type: "text", text: `Error generating QR code: ${(e as Error).message}` }], isError: true };
    }
  }
);

// ==================== NETWORK TOOLS ====================

server.tool(
  "http_status",
  "Look up HTTP status code meaning",
  { code: z.number().describe("HTTP status code") },
  async ({ code }) => {
    const statuses: Record<number, string> = {
      100: "Continue", 101: "Switching Protocols", 102: "Processing",
      200: "OK", 201: "Created", 202: "Accepted", 204: "No Content",
      301: "Moved Permanently", 302: "Found", 304: "Not Modified", 307: "Temporary Redirect", 308: "Permanent Redirect",
      400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found",
      405: "Method Not Allowed", 408: "Request Timeout", 409: "Conflict",
      410: "Gone", 413: "Payload Too Large", 415: "Unsupported Media Type",
      418: "I'm a Teapot ☕", 422: "Unprocessable Entity", 429: "Too Many Requests",
      500: "Internal Server Error", 501: "Not Implemented", 502: "Bad Gateway",
      503: "Service Unavailable", 504: "Gateway Timeout",
    };
    const meaning = statuses[code] || "Unknown status code";
    const category =
      code < 200 ? "Informational" :
      code < 300 ? "Success" :
      code < 400 ? "Redirection" :
      code < 500 ? "Client Error" : "Server Error";
    return {
      content: [{ type: "text", text: `${code} ${meaning}\nCategory: ${category} (${Math.floor(code / 100)}xx)` }],
    };
  }
);

// ==================== MATH / CONVERSION ====================

server.tool(
  "number_base",
  "Convert a number between bases (binary, octal, decimal, hex)",
  {
    value: z.string().describe("Number to convert (prefix with 0x for hex, 0b for binary, 0o for octal)"),
    to_base: z.number().min(2).max(36).optional().describe("Target base (2-36). If omitted, shows all common bases"),
  },
  async ({ value, to_base }) => {
    let num: number;
    if (value.startsWith("0x")) num = parseInt(value, 16);
    else if (value.startsWith("0b")) num = parseInt(value.slice(2), 2);
    else if (value.startsWith("0o")) num = parseInt(value.slice(2), 8);
    else num = parseInt(value, 10);

    if (isNaN(num)) {
      return { content: [{ type: "text", text: "Error: Could not parse number" }], isError: true };
    }

    if (to_base) {
      return { content: [{ type: "text", text: num.toString(to_base) }] };
    }

    return {
      content: [
        {
          type: "text",
          text: [
            `Decimal: ${num}`,
            `Hex: 0x${num.toString(16)}`,
            `Binary: 0b${num.toString(2)}`,
            `Octal: 0o${num.toString(8)}`,
          ].join("\n"),
        },
      ],
    };
  }
);

server.tool(
  "byte_convert",
  "Convert between byte units (B, KB, MB, GB, TB)",
  {
    value: z.string().describe("Value with unit, e.g. '1.5GB', '1024KB', '500MB'"),
  },
  async ({ value }) => {
    const match = value.match(/^([\d.]+)\s*(B|KB|MB|GB|TB|PB|KiB|MiB|GiB|TiB|PiB)$/i);
    if (!match) {
      return { content: [{ type: "text", text: "Error: Use format like '1.5GB', '1024KB', '500MB'" }], isError: true };
    }
    const num = parseFloat(match[1]);
    const unit = match[2].toUpperCase();

    // Convert to bytes (SI)
    const si: Record<string, number> = {
      B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, PB: 1e15,
      KIB: 1024, MIB: 1024 ** 2, GIB: 1024 ** 3, TIB: 1024 ** 4, PIB: 1024 ** 5,
    };

    const bytes = num * (si[unit] || 1);

    return {
      content: [
        {
          type: "text",
          text: [
            `Bytes: ${bytes.toLocaleString()} B`,
            `KB: ${(bytes / 1e3).toFixed(2)}`,
            `MB: ${(bytes / 1e6).toFixed(2)}`,
            `GB: ${(bytes / 1e9).toFixed(4)}`,
            `TB: ${(bytes / 1e12).toFixed(6)}`,
            `---`,
            `KiB: ${(bytes / 1024).toFixed(2)}`,
            `MiB: ${(bytes / 1024 ** 2).toFixed(2)}`,
            `GiB: ${(bytes / 1024 ** 3).toFixed(4)}`,
          ].join("\n"),
        },
      ],
    };
  }
);

// ==================== TEXT TOOLS ====================

server.tool(
  "text_stats",
  "Count characters, words, lines, and analyze text",
  { text: z.string().describe("Text to analyze") },
  async ({ text }) => {
    const chars = text.length;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const lines = text.split("\n").length;
    const sentences = text.split(/[.!?]+/).filter((s) => s.trim()).length;
    const bytes = Buffer.byteLength(text, "utf-8");

    return {
      content: [
        {
          type: "text",
          text: [
            `Characters: ${chars.toLocaleString()}`,
            `Words: ${words.toLocaleString()}`,
            `Lines: ${lines.toLocaleString()}`,
            `Sentences: ~${sentences.toLocaleString()}`,
            `Bytes (UTF-8): ${bytes.toLocaleString()}`,
            `Estimated tokens: ~${Math.ceil(words * 1.3)}`,
          ].join("\n"),
        },
      ],
    };
  }
);

server.tool(
  "text_diff",
  "Compare two text strings line-by-line",
  {
    a: z.string().describe("First text"),
    b: z.string().describe("Second text"),
  },
  async ({ a, b }) => {
    const linesA = a.split("\n");
    const linesB = b.split("\n");
    const maxLen = Math.max(linesA.length, linesB.length);
    const diffs: string[] = [];

    for (let i = 0; i < maxLen; i++) {
      if (i >= linesA.length) {
        diffs.push(`+ ${i + 1}: ${linesB[i]}`);
      } else if (i >= linesB.length) {
        diffs.push(`- ${i + 1}: ${linesA[i]}`);
      } else if (linesA[i] !== linesB[i]) {
        diffs.push(`- ${i + 1}: ${linesA[i]}`);
        diffs.push(`+ ${i + 1}: ${linesB[i]}`);
      }
    }

    return {
      content: [
        {
          type: "text",
          text: diffs.length === 0
            ? "✅ Texts are identical"
            : `Found differences in ${diffs.length} line(s):\n\n${diffs.join("\n")}`,
        },
      ],
    };
  }
);

// ==================== CRON TOOLS ====================

server.tool(
  "cron_explain",
  "Explain what a cron expression means in human-readable terms",
  { expression: z.string().describe("Cron expression (5 or 6 fields)") },
  async ({ expression }) => {
    const fields = expression.trim().split(/\s+/);
    if (fields.length < 5 || fields.length > 6) {
      return { content: [{ type: "text", text: "Error: Expected 5 or 6 fields (minute hour day month weekday [year])" }], isError: true };
    }

    const names = ["Minute", "Hour", "Day of Month", "Month", "Day of Week"];
    if (fields.length === 6) names.push("Year");

    const lines = fields.map((f, i) => `${names[i]}: ${f} → ${explainCronField(f, i)}`);

    return {
      content: [{ type: "text", text: `Cron: \`${expression}\`\n\n${lines.join("\n")}` }],
    };
  }
);

function explainCronField(field: string, position: number): string {
  if (field === "*") return "every value";
  if (field.includes("/")) {
    const [, step] = field.split("/");
    return `every ${step} ${["minute", "hour", "day", "month", "weekday"][position] || "unit"}(s)`;
  }
  if (field.includes("-")) return `range ${field}`;
  if (field.includes(",")) return `specific values: ${field}`;
  return `at ${field}`;
}

// ==================== MAIN ====================

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("mcp-devtools-server server running on stdio");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
