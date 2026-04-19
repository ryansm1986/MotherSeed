import { promises as fs } from "node:fs";
import path from "node:path";
import { createStarterProfile, normalizeProfileItemIds, SaveProfile } from "@motherseed/shared";

export class ProfileRepository {
  private readonly dataDir: string;

  public constructor(baseDir: string) {
    this.dataDir = baseDir;
  }

  public async ensureReady(): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
  }

  public async loadOrCreate(profileId: string): Promise<SaveProfile> {
    const filePath = this.resolvePath(profileId);
    try {
      const raw = await fs.readFile(filePath, "utf8");
      const profile = JSON.parse(raw) as SaveProfile;
      if (normalizeProfileItemIds(profile)) {
        await this.save(profile);
      }
      return profile;
    } catch {
      const profile = createStarterProfile(profileId);
      profile.id = profileId;
      await this.save(profile);
      return profile;
    }
  }

  public async save(profile: SaveProfile): Promise<void> {
    await fs.writeFile(this.resolvePath(profile.id), JSON.stringify(profile, null, 2), "utf8");
  }

  private resolvePath(profileId: string): string {
    const safeId = profileId.replace(/[^a-z0-9-_]/gi, "_");
    return path.join(this.dataDir, `${safeId}.json`);
  }
}
