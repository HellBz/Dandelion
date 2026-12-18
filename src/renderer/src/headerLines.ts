/**
 * key=value-Zeileneditor für HTTP-Header — geteilt zwischen dem
 * apiRequest-Schritt-Editor (FlowEditor) und den Einstellungen des
 * custom-Benachrichtigungskanals (SettingsView).
 */

export function headersToLines(headers: Record<string, string> | undefined): string {
  return Object.entries(headers ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

/** key=value-Zeilen in ein Header-Objekt überführen; Zeilen ohne = werden ignoriert */
export function linesToHeaders(text: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    if (key) headers[key] = value;
  }
  return headers;
}
