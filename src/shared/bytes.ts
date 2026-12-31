/** 1.2 MB, 48 KB: sizes as the musician reads them, in powers of 1000 */
export function formatBytes(bytes: number): string {
    const units = ["B", "KB", "MB", "GB"];
    let unit = 0;
    while (bytes >= 1000 && unit < units.length - 1) {
        bytes /= 1000;
        unit++;
    }
    return `${bytes.toFixed(unit < 2 || bytes >= 100 ? 0 : 1)} ${units[unit]}`;
}
