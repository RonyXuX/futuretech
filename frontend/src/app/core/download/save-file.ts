/**
 * Hands a downloaded file to the browser's "save" (Downloads folder). A plain <a href> to the API wouldn't work:
 * the access token lives in memory and is sent as a header, so the file is fetched with HttpClient first.
 */
export function saveFile(blob: Blob, filename: string, doc: Document = document): void {
  const url = URL.createObjectURL(blob);
  const link = doc.createElement('a');
  link.href = url;
  link.download = filename;
  doc.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
