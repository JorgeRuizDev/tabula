// Whose library this browser opens, known before anything waits for the network: the account of the
// last session, or the guest. The sync corrects it once the server answers, and only then.
import { GUEST } from "../types.ts";

const KEY = "tabula:account";

export function rememberedAccount(): string {
    return localStorage.getItem(KEY) ?? GUEST;
}

export function rememberAccount(account: string): void {
    if (account === GUEST) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, account);
}
