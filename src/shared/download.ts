// Gives the musician a file to keep, as the browser downloads it.

export function saveFile(blob: Blob, filename: string): void {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    // Long enough for the browser to start writing it
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
