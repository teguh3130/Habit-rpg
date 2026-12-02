import argon2 from "argon2";

// Argon2id, OWASP-recommended minimum profile (19 MiB, t=2, p=1).
const OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (plain: string) => argon2.hash(plain, OPTIONS);

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try { return await argon2.verify(hash, plain); } catch { return false; }
}

// Verified against when the email is unknown so response time does not reveal account existence.
let dummy: Promise<string> | undefined;
export async function burnPasswordCheck(plain: string): Promise<void> {
  dummy ??= hashPassword("habit-rpg-dummy-password-0");
  await verifyPassword(await dummy, plain);
}
