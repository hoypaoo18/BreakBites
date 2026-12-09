// getRandomValues works on plain HTTP LAN addresses; randomUUID does not.
export function secureReference(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte =>
    byte.toString(16).padStart(2, "0"),
  ).join("")
}
