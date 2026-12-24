export const MAX_LINES = 200; // keep in step with app.py
export const REPO_URL =
  process.env.NEXT_PUBLIC_REPO_URL ?? "https://github.com/xmaxxxx/loglens";

/** One color per error, shared by the 3D stacks and the results list. */
export const GROUP_COLORS = ["#ff6f6b", "#ffb469", "#83d2c4", "#8fb4e8", "#c3a5e6"];

export type Group = {
  title: string;
  count: number;
  lines: number[];
  sample: string;
  ai: { explanation: string; likely_cause: string; suggested_fix: string } | null;
};

export type Report = {
  groups: Group[];
  line_count: number;
  remaining: number | null;
  markdown: string;
};

export function countLines(text: string): number {
  const trimmed = text.replace(/^[\r\n]+|[\r\n]+$/g, "");
  return trimmed ? trimmed.split(/\r\n|\r|\n/).length : 0;
}

export async function readLog(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // PowerShell's > writes UTF-16.
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}

export const EXAMPLE = `2026-12-20 09:14:01,137 ERROR db.pool could not connect to 10.0.3.12:5432 after 3000ms: connection refused
2026-12-20 09:14:02,274 ERROR api.orders Failed to load order 4410
Traceback (most recent call last):
  File "/srv/api/orders.py", line 88, in get_order
    return format_total(order["total"])
  File "/srv/api/format.py", line 21, in format_total
    return f"{value:.2f}"
TypeError: unsupported format string passed to NoneType.__format__
2026-12-20 09:14:07,000 INFO  api.request GET /orders/4413 started
2026-12-20 09:14:08,096 ERROR db.pool could not connect to 10.0.3.13:5432 after 3011ms: connection refused
2026-12-20 09:14:15,055 ERROR db.pool could not connect to 10.0.3.14:5432 after 3022ms: connection refused
2026-12-20 09:14:16,192 ERROR api.orders Failed to load order 4416
Traceback (most recent call last):
  File "/srv/api/orders.py", line 88, in get_order
    return format_total(order["total"])
  File "/srv/api/format.py", line 21, in format_total
    return f"{value:.2f}"
TypeError: unsupported format string passed to NoneType.__format__
2026-12-20 09:15:10,590 CRITICAL disk.monitor No space left on device: '/var/log/api'`;
